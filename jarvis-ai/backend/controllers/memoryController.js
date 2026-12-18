import Memory from '../models/Memory.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { isValidObjectId, sanitizeTags } from '../utils/validators.js';

const ALLOWED_TYPES = ['identity', 'preference', 'goal', 'project', 'interest', 'instruction', 'general'];

export const getMemories = asyncHandler(async (req, res) => {
  const { q, type } = req.query;
  const filter = { userId: req.user._id };

  if (type && ALLOWED_TYPES.includes(type)) {
    filter.memoryType = type;
  }

  if (q && String(q).trim()) {
    const escaped = String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ content: regex }, { tags: regex }];
  }

  const memories = await Memory.find(filter).sort({ updatedAt: -1 }).lean();
  res.json({ success: true, memories });
});

export const createMemory = asyncHandler(async (req, res) => {
  const { memoryType = 'general', content, tags = [] } = req.body;

  if (!content || !String(content).trim()) {
    throw new ApiError(400, 'Memory content is required.');
  }

  const safeType = ALLOWED_TYPES.includes(memoryType) ? memoryType : 'general';

  const memory = await Memory.create({
    userId: req.user._id,
    memoryType: safeType,
    content: String(content).trim(),
    tags: sanitizeTags(tags),
  });

  res.status(201).json({ success: true, memory });
});

export const updateMemory = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid memory ID.');
  }

  const updates = {};
  if (req.body.content !== undefined) {
    if (!String(req.body.content).trim()) {
      throw new ApiError(400, 'Memory content cannot be empty.');
    }
    updates.content = String(req.body.content).trim();
  }
  if (req.body.memoryType !== undefined) {
    if (!ALLOWED_TYPES.includes(req.body.memoryType)) {
      throw new ApiError(400, 'Invalid memory type.');
    }
    updates.memoryType = req.body.memoryType;
  }
  if (req.body.tags !== undefined) {
    updates.tags = sanitizeTags(req.body.tags);
  }

  const memory = await Memory.findOneAndUpdate(
    { _id: req.params.id, userId: req.user._id },
    updates,
    { new: true, runValidators: true }
  );

  if (!memory) {
    throw new ApiError(404, 'Memory record not found.');
  }

  res.json({ success: true, memory });
});

export const deleteMemory = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid memory ID.');
  }

  const deleted = await Memory.findOneAndDelete({
    _id: req.params.id,
    userId: req.user._id,
  });

  if (!deleted) {
    throw new ApiError(404, 'Memory record not found.');
  }

  res.json({ success: true, message: 'Memory deleted.' });
});
