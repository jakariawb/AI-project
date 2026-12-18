import Conversation from '../models/Conversation.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { isValidObjectId } from '../utils/validators.js';

export const getConversations = asyncHandler(async (req, res) => {
  const conversations = await Conversation.find({ userId: req.user._id })
    .select('title createdAt updatedAt messages')
    .sort({ updatedAt: -1 })
    .limit(50)
    .lean();

  const formatted = conversations.map((c) => {
    const lastMsg = c.messages?.[c.messages.length - 1];
    return {
      _id: c._id,
      title: c.title,
      messageCount: c.messages?.length || 0,
      lastMessagePreview: lastMsg ? lastMsg.content.slice(0, 100) : '',
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    };
  });

  res.json({ success: true, conversations: formatted });
});

export const getConversationById = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid conversation ID.');
  }

  const conversation = await Conversation.findOne({
    _id: req.params.id,
    userId: req.user._id,
  });

  if (!conversation) {
    throw new ApiError(404, 'Conversation not found.');
  }

  res.json({ success: true, conversation });
});

export const createConversation = asyncHandler(async (req, res) => {
  const title = req.body.title ? String(req.body.title).trim().slice(0, 160) : 'New Conversation';
  const conversation = await Conversation.create({
    userId: req.user._id,
    title: title || 'New Conversation',
    messages: [],
  });

  res.status(201).json({ success: true, conversation });
});

export const renameConversation = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid conversation ID.');
  }
  const title = String(req.body.title || '').trim();
  if (!title) {
    throw new ApiError(400, 'Conversation title cannot be empty.');
  }

  const conversation = await Conversation.findOneAndUpdate(
    { _id: req.params.id, userId: req.user._id },
    { title: title.slice(0, 160) },
    { new: true }
  );

  if (!conversation) {
    throw new ApiError(404, 'Conversation not found.');
  }

  res.json({ success: true, conversation });
});

export const deleteConversation = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid conversation ID.');
  }

  const deleted = await Conversation.findOneAndDelete({
    _id: req.params.id,
    userId: req.user._id,
  });

  if (!deleted) {
    throw new ApiError(404, 'Conversation not found.');
  }

  res.json({ success: true, message: 'Conversation deleted.' });
});

export const editMessage = asyncHandler(async (req, res) => {
  const { id, messageId } = req.params;
  const { content } = req.body;

  if (!isValidObjectId(id) || !isValidObjectId(messageId)) {
    throw new ApiError(400, 'Invalid conversation or message ID.');
  }
  if (!content || !String(content).trim()) {
    throw new ApiError(400, 'Message content cannot be empty.');
  }

  const conversation = await Conversation.findOne({ _id: id, userId: req.user._id });
  if (!conversation) {
    throw new ApiError(404, 'Conversation not found.');
  }

  const idx = conversation.messages.findIndex((m) => String(m._id) === String(messageId));
  if (idx === -1) {
    throw new ApiError(404, 'Message not found.');
  }

  if (conversation.messages[idx].role !== 'user') {
    throw new ApiError(400, 'Only user messages can be edited.');
  }

  conversation.messages[idx].content = String(content).trim();
  conversation.messages[idx].metadata = {
    ...(conversation.messages[idx].metadata || {}),
    editedAt: new Date(),
  };

  // Truncate subsequent messages if requested (default true so regenerating follows edited prompt)
  if (req.body.truncateFollowing !== false) {
    conversation.messages = conversation.messages.slice(0, idx + 1);
  }

  await conversation.save();
  res.json({ success: true, conversation });
});

export const deleteMessage = asyncHandler(async (req, res) => {
  const { id, messageId } = req.params;

  if (!isValidObjectId(id) || !isValidObjectId(messageId)) {
    throw new ApiError(400, 'Invalid conversation or message ID.');
  }

  const conversation = await Conversation.findOne({ _id: id, userId: req.user._id });
  if (!conversation) {
    throw new ApiError(404, 'Conversation not found.');
  }

  const originalLength = conversation.messages.length;
  conversation.messages = conversation.messages.filter((m) => String(m._id) !== String(messageId));

  if (conversation.messages.length === originalLength) {
    throw new ApiError(404, 'Message not found.');
  }

  await conversation.save();
  res.json({ success: true, conversation });
});
