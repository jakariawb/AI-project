import Conversation from '../models/Conversation.js';
import UploadedFile from '../models/UploadedFile.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { isValidObjectId } from '../utils/validators.js';
import {
  generateAssistantReply,
  streamAssistantReply,
  runCodingAssistant,
  generateProactiveQuestion,
} from '../services/aiService.js';
import { performWebSearch } from '../services/searchService.js';
import { synthesizeSpeechBuffer } from '../services/ttsService.js';
import { transcribeAudioBuffer } from '../services/sttService.js';
import OpenAI from 'openai';
import env from '../config/env.js';

const deriveTitle = (message) => {
  const cleaned = String(message || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New Conversation';
  return cleaned.length > 55 ? `${cleaned.slice(0, 52)}...` : cleaned;
};

const loadOwnedConversation = async (conversationId, userId) => {
  if (!isValidObjectId(conversationId)) {
    throw new ApiError(400, 'Invalid conversation ID.');
  }
  const conversation = await Conversation.findOne({ _id: conversationId, userId });
  if (!conversation) {
    throw new ApiError(404, 'Conversation not found.');
  }
  return conversation;
};

const loadAttachedFile = async (fileId, userId) => {
  if (!fileId) return null;
  if (!isValidObjectId(fileId)) {
    throw new ApiError(400, 'Invalid file ID.');
  }
  const file = await UploadedFile.findOne({ _id: fileId, userId });
  if (!file) {
    throw new ApiError(404, 'Attached file not found.');
  }
  return file;
};

export const chat = asyncHandler(async (req, res) => {
  const { conversationId, message, fileId } = req.body;

  if (!message || !String(message).trim()) {
    throw new ApiError(400, 'Message content cannot be empty.');
  }

  const trimmedMessage = String(message).trim();
  const attachedFile = await loadAttachedFile(fileId, req.user._id);

  let conversation;
  if (conversationId) {
    conversation = await loadOwnedConversation(conversationId, req.user._id);
  } else {
    conversation = await Conversation.create({
      userId: req.user._id,
      title: deriveTitle(trimmedMessage),
      messages: [],
    });
  }

  conversation.messages.push({
    role: 'user',
    content: trimmedMessage,
    metadata: { fileId: attachedFile?._id || null },
  });

  if (conversation.messages.length === 1 && conversation.title === 'New Conversation') {
    conversation.title = deriveTitle(trimmedMessage);
  }

  const reply = await generateAssistantReply({
    user: req.user,
    conversationMessages: conversation.messages,
    userMessage: trimmedMessage,
    attachedFile,
  });

  conversation.messages.push({
    role: 'assistant',
    content: reply.content,
    metadata: reply.metadata,
  });

  await conversation.save();

  const assistantMessage = conversation.messages[conversation.messages.length - 1];
  const userMsg = conversation.messages[conversation.messages.length - 2];

  res.json({
    success: true,
    conversationId: conversation._id,
    title: conversation.title,
    userMessage: userMsg,
    assistantMessage,
  });
});

export const chatStream = async (req, res, next) => {
  const abortController = new AbortController();
  let clientDisconnected = false;

  res.on('close', () => {
    if (!res.writableEnded) {
      clientDisconnected = true;
      abortController.abort();
    }
  });

  let createdNewConversation = false;
  let conversation = null;
  let pushedUserMessage = false;
  let streamedText = '';

  try {
    const { conversationId, message, fileId } = req.body;
    if (!message || !String(message).trim()) {
      throw new ApiError(400, 'Message content cannot be empty.');
    }

    const trimmedMessage = String(message).trim();
    const attachedFile = await loadAttachedFile(fileId, req.user._id);

    if (conversationId) {
      conversation = await loadOwnedConversation(conversationId, req.user._id);
    } else {
      conversation = await Conversation.create({
        userId: req.user._id,
        title: deriveTitle(trimmedMessage),
        messages: [],
      });
      createdNewConversation = true;
    }

    conversation.messages.push({
      role: 'user',
      content: trimmedMessage,
      metadata: { fileId: attachedFile?._id || null },
    });
    pushedUserMessage = true;

    if (conversation.messages.length === 1 && conversation.title === 'New Conversation') {
      conversation.title = deriveTitle(trimmedMessage);
    }
    await conversation.save();

    const savedUserMsg = conversation.messages[conversation.messages.length - 1];

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event, payload) => {
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
      }
    };

    sendEvent('meta', {
      conversationId: conversation._id,
      title: conversation.title,
      userMessage: savedUserMsg,
    });

    const result = await streamAssistantReply({
      user: req.user,
      conversationMessages: conversation.messages,
      userMessage: trimmedMessage,
      attachedFile,
      signal: abortController.signal,
      onDelta: (chunk) => {
        streamedText += chunk;
        sendEvent('token', { content: chunk });
      },
    });

    conversation.messages.push({
      role: 'assistant',
      content: result.content,
      metadata: result.metadata,
    });
    await conversation.save();

    const savedAssistantMsg = conversation.messages[conversation.messages.length - 1];
    sendEvent('done', {
      conversationId: conversation._id,
      title: conversation.title,
      assistantMessage: savedAssistantMsg,
    });

    res.end();
  } catch (err) {
    // Roll back unsent user message if AI call failed before generating any output
    if (!streamedText && conversation && pushedUserMessage) {
      try {
        if (createdNewConversation && conversation.messages.length <= 1) {
          await Conversation.deleteOne({ _id: conversation._id });
        } else {
          conversation.messages.pop();
          await conversation.save();
        }
      } catch {
        // ignore rollback cleanup failure
      }
    }

    if (clientDisconnected || err.name === 'AbortError') {
      if (!res.writableEnded) res.end();
      return;
    }

    if (res.headersSent) {
      res.write(
        `event: error\ndata: ${JSON.stringify({ message: err.message || 'Streaming failed.' })}\n\n`
      );
      res.end();
      return;
    }
    next(err);
  }
};

export const regenerate = asyncHandler(async (req, res) => {
  const { conversationId, assistantMessageId } = req.body;
  const conversation = await loadOwnedConversation(conversationId, req.user._id);

  if (conversation.messages.length === 0) {
    throw new ApiError(400, 'Cannot regenerate an empty conversation.');
  }

  let targetIdx = conversation.messages.length - 1;
  if (assistantMessageId) {
    targetIdx = conversation.messages.findIndex((m) => String(m._id) === String(assistantMessageId));
    if (targetIdx === -1) {
      throw new ApiError(404, 'Target message not found.');
    }
  }

  // Remove target assistant message (and anything after it) so we regenerate cleanly from preceding user message
  if (conversation.messages[targetIdx].role === 'assistant') {
    conversation.messages = conversation.messages.slice(0, targetIdx);
  }

  const lastUserMessage = [...conversation.messages].reverse().find((m) => m.role === 'user');
  if (!lastUserMessage) {
    throw new ApiError(400, 'No user prompt found to regenerate from.');
  }

  const attachedFile = lastUserMessage.metadata?.fileId
    ? await UploadedFile.findOne({ _id: lastUserMessage.metadata.fileId, userId: req.user._id })
    : null;

  const reply = await generateAssistantReply({
    user: req.user,
    conversationMessages: conversation.messages,
    userMessage: lastUserMessage.content,
    attachedFile,
  });

  conversation.messages.push({
    role: 'assistant',
    content: reply.content,
    metadata: { ...reply.metadata, regenerated: true },
  });

  await conversation.save();
  const assistantMessage = conversation.messages[conversation.messages.length - 1];

  res.json({
    success: true,
    conversationId: conversation._id,
    messages: conversation.messages,
    assistantMessage,
  });
});

export const codingAssist = asyncHandler(async (req, res) => {
  const { mode, language, code, prompt } = req.body;
  if (!code && !prompt) {
    throw new ApiError(400, 'Please provide code or a prompt for the coding assistant.');
  }

  const output = await runCodingAssistant({
    user: req.user,
    mode: mode || 'explain',
    language: language || 'javascript',
    code: code || '',
    prompt: prompt || '',
  });

  res.json({
    success: true,
    ...output,
  });
});

export const webSearch = asyncHandler(async (req, res) => {
  const { query, summarize = true } = req.body;
  if (!query || !String(query).trim()) {
    throw new ApiError(400, 'Search query is required.');
  }

  const searchResult = await performWebSearch(query, 6);
  if (!searchResult.configured) {
    return res.status(503).json({
      success: false,
      configured: false,
      provider: searchResult.provider,
      message: searchResult.error,
      results: [],
    });
  }

  let summary = '';
  if (summarize && searchResult.results.length > 0 && env.openaiApiKey) {
    const client = new OpenAI({
    apiKey: env.openaiApiKey,
    ...(env.openaiBaseUrl ? { baseURL: env.openaiBaseUrl } : {}),
  });
    const completion = await client.chat.completions.create({
      model: env.openaiModel,
      temperature: 0.3,
      messages: [
        {
          role: 'system',
          content:
            'Summarize these real web search results clearly in Markdown, referencing sources by title/number. Do not invent facts outside the snippets.',
        },
        {
          role: 'user',
          content: `Query: ${searchResult.query}\n\nResults:\n${searchResult.results
            .map((r, i) => `[${i + 1}] ${r.title}\nURL: ${r.url}\nSnippet: ${r.snippet}`)
            .join('\n\n')}`,
        },
      ],
    });
    summary = completion.choices?.[0]?.message?.content?.trim() || '';
  }

  res.json({
    success: true,
    configured: true,
    provider: searchResult.provider,
    query: searchResult.query,
    results: searchResult.results,
    summary,
  });
});

export const textToSpeech = asyncHandler(async (req, res) => {
  const { text, lang = 'auto' } = req.body || {};
  if (!text || !String(text).trim()) {
    throw new ApiError(400, 'Text is required for speech synthesis.');
  }

  const { buffer, contentType } = await synthesizeSpeechBuffer(String(text), String(lang));
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
});

export const speechToText = asyncHandler(async (req, res) => {
  if (!req.file || !req.file.buffer?.length) {
    throw new ApiError(400, 'Audio file is required for transcription.');
  }

  const lang = req.body?.lang || 'auto';
  const result = await transcribeAudioBuffer({
    buffer: req.file.buffer,
    originalName: req.file.originalname || 'speech.webm',
    mimeType: req.file.mimetype || 'audio/webm',
    lang,
  });

  res.json({
    success: true,
    ...result,
  });
});

export const proactiveQuestion = asyncHandler(async (req, res) => {
  const { conversationId, previousQuestions = [] } = req.body || {};

  let conversation = null;
  if (conversationId) {
    conversation = await loadOwnedConversation(conversationId, req.user._id);
  } else {
    conversation = await Conversation.create({
      userId: req.user._id,
      title: 'Voice Conversation',
      messages: [],
    });
  }

  const recentMessages = conversation.messages.slice(-6);
  const { question, model } = await generateProactiveQuestion({
    user: req.user,
    recentMessages,
    previousQuestions: Array.isArray(previousQuestions) ? previousQuestions : [],
  });

  conversation.messages.push({
    role: 'assistant',
    content: question,
    metadata: { model, proactive: true },
  });
  await conversation.save();

  const assistantMessage = conversation.messages[conversation.messages.length - 1];

  res.json({
    success: true,
    conversationId: conversation._id,
    question,
    assistantMessage,
  });
});
