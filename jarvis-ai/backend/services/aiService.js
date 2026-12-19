import OpenAI from 'openai';
import env from '../config/env.js';
import ApiError from '../utils/ApiError.js';
import User from '../models/User.js';
import { getRelevantMemories } from './memoryService.js';
import { JARVIS_TOOL_DEFINITIONS, executeJarvisTool } from './toolService.js';

const PERSONALITY_PROMPTS = {
  professional: 'Maintain a calm, articulate, executive-grade personal assistant demeanor: composed, polite, accurate, and proactive.',
  friendly: 'Be warm, encouraging, approachable, and conversational while remaining accurate and structured.',
  concise: 'Be crisp, direct, and high-signal. Avoid filler while keeping explanations clear.',
  technical: 'Favor deep technical precision, architectural clarity, edge cases, and idiomatic code examples.',
  mentor: 'Explain concepts step by step like an attentive senior engineer mentoring a learner.',
};

const getOpenAIClient = () => {
  if (!env.openaiApiKey) {
    throw new ApiError(
      503,
      'OPENAI_API_KEY is not configured on the server. Add your OpenAI API key to backend/.env to enable AI responses.'
    );
  }
  return new OpenAI({
    apiKey: env.openaiApiKey,
    ...(env.openaiBaseUrl ? { baseURL: env.openaiBaseUrl } : {}),
  });
};

export const buildSystemPrompt = (user, memories = [], attachedFile = null) => {
  const personality = user.assistantSettings?.personality || 'professional';
  const personalityLine = PERSONALITY_PROMPTS[personality] || PERSONALITY_PROMPTS.professional;

  const memoryBlock =
    memories.length > 0
      ? `\nUser-approved personal memories (use when relevant, do not fabricate others):\n${memories
          .map((m) => `- [${m.memoryType}] ${m.content}`)
          .join('\n')}`
      : '\nNo saved personal memories matched this query yet.';

  const fileBlock = attachedFile
    ? `\nAttached document context ("${attachedFile.originalName}"):\n---\n${attachedFile.extractedText.slice(
        0,
        24000
      )}\n---`
    : '';

  const customInstructions = user.assistantSettings?.customInstructions
    ? `\nUser custom instructions:\n${user.assistantSettings.customInstructions}`
    : '';

  return [
    'You are NEXUS AI, the user\'s personal AI assistant.',
    'Identity rule: Never call yourself "JARVIS" or "জার্ভিস". When introducing yourself in Bangla, say "আমি আপনার পার্সোনাল অ্যাসিস্ট্যান্ট" (and in English, "I am NEXUS AI, your personal assistant").',
    'You help the user with programming, education, productivity, research, and daily tasks.',
    `The user's name is ${user.name}. Their preferred response language is ${user.preferredLanguage || 'Bangla & English'}.`,
    'Bilingual Bangla & English communication rules:',
    '- You fluently understand and converse in both Bangla (বাংলা), Banglish (Romanized Bangla), and English.',
    '- If the user writes or speaks in Bangla or Banglish, reply naturally in clear, polite Bangla (you may keep programming keywords and technical terms in English where natural).',
    '- If the user writes or speaks in English, reply in English (unless they ask for Bangla).',
    '- Support mixed Bangla + English code-switching naturally.',
    personalityLine,
    'Strict truthfulness & safety rules:',
    '- Never claim you searched the web unless the web_search tool actually ran and returned results; always cite real returned URLs.',
    '- Never claim the microphone is always listening in the background.',
    '- Never fabricate file contents, tool outputs, or database records.',
    '- For external or destructive actions (sending emails, modifying external calendars, deleting records), request explicit user confirmation first.',
    '- Use Markdown formatting and fenced code blocks with language tags when presenting code.',
    memoryBlock,
    customInstructions,
    fileBlock,
  ]
    .filter(Boolean)
    .join('\n');
};

const formatHistoryMessages = (messages = [], maxHistory = 20) => {
  return messages
    .slice(-maxHistory)
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({ role: m.role, content: m.content }));
};

const recordUsage = async (userId, tokens = 0) => {
  await User.findByIdAndUpdate(userId, {
    $inc: {
      'aiUsage.totalMessages': 1,
      'aiUsage.totalTokens': tokens,
    },
    $set: {
      'aiUsage.lastActiveAt': new Date(),
    },
  });
};

export const generateAssistantReply = async ({ user, conversationMessages, userMessage, attachedFile = null }) => {
  const client = getOpenAIClient();
  const memories = await getRelevantMemories(user._id, userMessage, 8);
  const systemPrompt = buildSystemPrompt(user, memories, attachedFile);

  const messages = [
    { role: 'system', content: systemPrompt },
    ...formatHistoryMessages(conversationMessages),
  ];

  const toolsUsed = [];
  let sources = [];
  let totalTokens = 0;

  let response = await client.chat.completions.create({
    model: env.openaiModel,
    messages,
    tools: JARVIS_TOOL_DEFINITIONS,
    tool_choice: 'auto',
    temperature: 0.7,
  });

  totalTokens += response.usage?.total_tokens || 0;
  let choice = response.choices?.[0];

  // Handle up to 3 rounds of tool execution safely
  let rounds = 0;
  while (choice?.message?.tool_calls?.length && rounds < 3) {
    rounds += 1;
    messages.push(choice.message);

    for (const toolCall of choice.message.tool_calls) {
      const toolName = toolCall.function.name;
      toolsUsed.push(toolName);
      const result = await executeJarvisTool(toolName, toolCall.function.arguments, user._id);

      if (toolName === 'web_search' && Array.isArray(result.results)) {
        sources = result.results;
      }

      messages.push({
        role: 'tool',
        tool_call_id: toolCall.id,
        content: JSON.stringify(result),
      });
    }

    response = await client.chat.completions.create({
      model: env.openaiModel,
      messages,
      tools: JARVIS_TOOL_DEFINITIONS,
      tool_choice: 'auto',
      temperature: 0.7,
    });

    totalTokens += response.usage?.total_tokens || 0;
    choice = response.choices?.[0];
  }

  const content = choice?.message?.content?.trim() || 'I was unable to generate a response.';
  await recordUsage(user._id, totalTokens);

  return {
    content,
    metadata: {
      model: env.openaiModel,
      tokens: totalTokens,
      toolsUsed: [...new Set(toolsUsed)],
      sources,
      memoriesUsed: memories.length,
    },
  };
};

export const streamAssistantReply = async ({
  user,
  conversationMessages,
  userMessage,
  attachedFile = null,
  onDelta,
  signal,
}) => {
  const client = getOpenAIClient();
  const memories = await getRelevantMemories(user._id, userMessage, 8);
  const systemPrompt = buildSystemPrompt(user, memories, attachedFile);

  const messages = [
    { role: 'system', content: systemPrompt },
    ...formatHistoryMessages(conversationMessages),
  ];

  const toolsUsed = [];
  let sources = [];
  let totalTokens = 0;

  // First check whether any tool call is needed (non-streaming quick turn if tool triggers)
  const initialStream = await client.chat.completions.create(
    {
      model: env.openaiModel,
      messages,
      tools: JARVIS_TOOL_DEFINITIONS,
      tool_choice: 'auto',
      stream: true,
      stream_options: { include_usage: true },
      temperature: 0.7,
    },
    { signal }
  );

  let fullContent = '';
  const toolCallsMap = new Map();

  for await (const chunk of initialStream) {
    if (chunk.usage?.total_tokens) totalTokens += chunk.usage.total_tokens;
    const delta = chunk.choices?.[0]?.delta;
    if (!delta) continue;

    if (delta.content) {
      fullContent += delta.content;
      onDelta(delta.content);
    }

    if (Array.isArray(delta.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const idx = tc.index ?? 0;
        if (!toolCallsMap.has(idx)) {
          toolCallsMap.set(idx, {
            id: tc.id || `call_${idx}`,
            type: 'function',
            function: { name: tc.function?.name || '', arguments: tc.function?.arguments || '' },
          });
        } else {
          const existing = toolCallsMap.get(idx);
          if (tc.id) existing.id = tc.id;
          if (tc.function?.name) existing.function.name += tc.function.name;
          if (tc.function?.arguments) existing.function.arguments += tc.function.arguments;
        }
      }
    }
  }

  // If tools were requested, execute them and stream the final answer
  if (toolCallsMap.size > 0) {
    const toolCalls = Array.from(toolCallsMap.values());
    messages.push({ role: 'assistant', content: fullContent || null, tool_calls: toolCalls });

    for (const toolCall of toolCalls) {
      const toolName = toolCall.function.name;
      toolsUsed.push(toolName);
      const result = await executeJarvisTool(toolName, toolCall.function.arguments, user._id);
      if (toolName === 'web_search' && Array.isArray(result.results)) {
        sources = result.results;
      }
      messages.push({
        role: 'tool',
        tool_call_id: toolCall.id,
        content: JSON.stringify(result),
      });
    }

    const followUpStream = await client.chat.completions.create(
      {
        model: env.openaiModel,
        messages,
        stream: true,
        stream_options: { include_usage: true },
        temperature: 0.7,
      },
      { signal }
    );

    for await (const chunk of followUpStream) {
      if (chunk.usage?.total_tokens) totalTokens += chunk.usage.total_tokens;
      const text = chunk.choices?.[0]?.delta?.content;
      if (text) {
        fullContent += text;
        onDelta(text);
      }
    }
  }

  await recordUsage(user._id, totalTokens);

  return {
    content: fullContent.trim() || 'Response completed.',
    metadata: {
      model: env.openaiModel,
      tokens: totalTokens,
      toolsUsed: [...new Set(toolsUsed)],
      sources,
      memoriesUsed: memories.length,
    },
  };
};

export const runCodingAssistant = async ({ user, mode, language, code, prompt }) => {
  const client = getOpenAIClient();

  const modeInstructions = {
    explain: 'Explain the provided code clearly, covering purpose, control flow, complexity, and potential edge cases.',
    generate: 'Generate clean, production-quality, well-commented code matching the requested language and requirements.',
    debug: 'Diagnose bugs, logic flaws, and runtime errors in the code, explain root causes, and provide the corrected code.',
    review: 'Perform a senior-level code review covering correctness, security, readability, performance, and specific improvements.',
    structure: 'Design a clean, scalable project folder and file architecture with clear module responsibilities.',
    improve: 'Refactor and optimize the provided code for clarity, maintainability, and performance without breaking behavior.',
    explain_error: 'Explain the error message/stack trace in plain language, list likely root causes, and show how to fix it.',
  };

  const instruction = modeInstructions[mode] || modeInstructions.explain;

  const response = await client.chat.completions.create({
    model: env.openaiModel,
    temperature: 0.3,
    messages: [
      {
        role: 'system',
        content: `You are NEXUS AI Coding Engine, a senior software architect assisting ${user.name}. ${instruction} Respond in ${user.preferredLanguage || 'English'} using clean Markdown and fenced code blocks.`,
      },
      {
        role: 'user',
        content: [
          language ? `Target language / stack: ${language}` : '',
          prompt ? `Request / context:\n${prompt}` : '',
          code ? `Code / Error input:\n\`\`\`${language || ''}\n${code}\n\`\`\`` : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
      },
    ],
  });

  const tokens = response.usage?.total_tokens || 0;
  await recordUsage(user._id, tokens);

  return {
    result: response.choices?.[0]?.message?.content?.trim() || '',
    model: env.openaiModel,
    tokens,
  };
};

export const summarizeFileContent = async ({ user, file }) => {
  const client = getOpenAIClient();
  const excerpt = file.extractedText.slice(0, 30000);

  const response = await client.chat.completions.create({
    model: env.openaiModel,
    temperature: 0.4,
    messages: [
      {
        role: 'system',
        content: `You are NEXUS AI Document Analyst assisting ${user.name}. Provide an accurate executive summary, key takeaways, and notable details strictly from the provided document content.`,
      },
      {
        role: 'user',
        content: `Document: ${file.originalName}\n\nContent:\n${excerpt}`,
      },
    ],
  });

  const tokens = response.usage?.total_tokens || 0;
  await recordUsage(user._id, tokens);

  return response.choices?.[0]?.message?.content?.trim() || '';
};

export const askAboutFile = async ({ user, file, question }) => {
  const client = getOpenAIClient();
  const excerpt = file.extractedText.slice(0, 35000);

  const response = await client.chat.completions.create({
    model: env.openaiModel,
    temperature: 0.4,
    messages: [
      {
        role: 'system',
        content: `You are NEXUS AI Document Analyst assisting ${user.name}. Answer questions strictly based on the provided document. If an answer is not present in the document, state that clearly.`,
      },
      {
        role: 'user',
        content: `Document: ${file.originalName}\n\nContent:\n${excerpt}\n\nQuestion: ${question}`,
      },
    ],
  });

  const tokens = response.usage?.total_tokens || 0;
  await recordUsage(user._id, tokens);

  return {
    answer: response.choices?.[0]?.message?.content?.trim() || '',
    tokens,
    model: env.openaiModel,
  };
};

const FALLBACK_PROACTIVE_QUESTIONS = [
  'আপনি কি আছেন? আজ কোন বিষয় নিয়ে কথা বলতে বা কাজ করতে চান?',
  'আজকের জন্য কোনো নতুন টাস্ক, নোট বা প্রজেক্টের কাজ কি শুরু করব?',
  'What are you focusing on right now? Want to brainstorm or build something together?',
  'আপনার দিনটা কেমন যাচ্ছে? কোনো কোডিং বা টেক প্রশ্ন থাকলে বলুন।',
  'আজ কি নতুন কিছু শিখতে চান, নাকি কোনো আইডিয়া নিয়ে আলোচনা করব?',
  'Would you like me to check your pending tasks or help you plan your next step?',
  'কোনো কাজের রিমাইন্ডার বা নোট সেভ করে রাখতে চাইলে আমাকে বলুন—কী সেভ করব?',
  'সব ঠিক আছে তো? আপনি চাইলে যেকোনো প্রশ্ন বা গল্প শুরু করতে পারেন।',
];

export const pickFallbackProactiveQuestion = (previousQuestions = []) => {
  const prevSet = new Set(previousQuestions.map((q) => String(q).trim().toLowerCase()));
  const unused = FALLBACK_PROACTIVE_QUESTIONS.filter(
    (q) => !prevSet.has(q.trim().toLowerCase())
  );
  const pool = unused.length > 0 ? unused : FALLBACK_PROACTIVE_QUESTIONS;
  return pool[Math.floor(Math.random() * pool.length)];
};

export const generateProactiveQuestion = async ({
  user,
  recentMessages = [],
  previousQuestions = [],
}) => {
  if (!env.openaiApiKey) {
    return {
      question: pickFallbackProactiveQuestion(previousQuestions),
      model: 'fallback',
    };
  }

  try {
    const client = getOpenAIClient();
    const memories = await getRelevantMemories(user._id, 'goals interests work projects', 4);
    const memoryHint =
      memories.length > 0
        ? `Known user context:\n${memories.map((m) => `- ${m.content}`).join('\n')}`
        : '';

    const avoided =
      previousQuestions.length > 0
        ? `Previously asked questions (do NOT repeat or paraphrase these):\n${previousQuestions
            .slice(-8)
            .map((q) => `- ${q}`)
            .join('\n')}`
        : '';

    const recentContext =
      recentMessages.length > 0
        ? formatHistoryMessages(recentMessages, 6)
            .map((m) => `${m.role === 'user' ? user.name : 'Assistant'}: ${m.content}`)
            .join('\n')
        : 'No prior messages in this session yet.';

    const response = await client.chat.completions.create({
      model: env.openaiModel,
      temperature: 0.95,
      max_tokens: 90,
      messages: [
        {
          role: 'system',
          content: [
            `You are NEXUS AI, ${user.name}'s personal assistant (never refer to yourself as JARVIS or জার্ভিস).`,
            'The user has been quiet for 10 seconds during an active voice conversation.',
            'Ask ONE short, warm, engaging question (1-2 sentences max) to naturally continue or spark conversation.',
            'Vary the topic every time: daily check-in, work/coding, learning/curiosity, productivity/tasks, tech ideas, relaxation, or fun trivia.',
            `Language preference: ${user.preferredLanguage || 'Bangla & English'}. Use natural spoken Bangla or English (no Markdown, no bullet points, no emojis).`,
            memoryHint,
            avoided,
          ]
            .filter(Boolean)
            .join('\n'),
        },
        {
          role: 'user',
          content: `Recent conversation:\n${recentContext}\n\nGenerate one fresh spoken question now.`,
        },
      ],
    });

    const tokens = response.usage?.total_tokens || 0;
    await recordUsage(user._id, tokens);
    const question = response.choices?.[0]?.message?.content?.trim();

    return {
      question: question || pickFallbackProactiveQuestion(previousQuestions),
      model: env.openaiModel,
    };
  } catch {
    return {
      question: pickFallbackProactiveQuestion(previousQuestions),
      model: 'fallback',
    };
  }
};
