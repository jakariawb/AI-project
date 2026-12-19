import Task from '../models/Task.js';
import Note from '../models/Note.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { isValidObjectId, sanitizeTags } from '../utils/validators.js';

export const getTasks = asyncHandler(async (req, res) => {
  const { status, priority } = req.query;
  const filter = { userId: req.user._id };

  if (status && ['pending', 'in_progress', 'completed'].includes(status)) {
    filter.status = status;
  }
  if (priority && ['low', 'medium', 'high', 'urgent'].includes(priority)) {
    filter.priority = priority;
  }

  const tasks = await Task.find(filter).sort({ status: 1, dueDate: 1, createdAt: -1 }).lean();

  const summary = {
    total: tasks.length,
    pending: tasks.filter((t) => t.status === 'pending').length,
    inProgress: tasks.filter((t) => t.status === 'in_progress').length,
    completed: tasks.filter((t) => t.status === 'completed').length,
    urgent: tasks.filter((t) => t.priority === 'urgent' && t.status !== 'completed').length,
  };

  res.json({ success: true, tasks, summary });
});

const VALID_REPEAT_MODES = new Set(['none', 'daily', 'weekdays']);

const parseOptionalDate = (val) => {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const createTask = asyncHandler(async (req, res) => {
  const {
    title,
    description = '',
    dueDate = null,
    reminderAt = null,
    alarmEnabled,
    alarmRepeat = 'none',
    priority = 'medium',
  } = req.body;

  if (!title || !String(title).trim()) {
    throw new ApiError(400, 'Task title is required.');
  }

  const parsedReminder = parseOptionalDate(reminderAt);
  const task = await Task.create({
    userId: req.user._id,
    title: String(title).trim(),
    description: String(description).trim(),
    dueDate: parseOptionalDate(dueDate),
    reminderAt: parsedReminder,
    alarmEnabled: alarmEnabled !== undefined ? Boolean(alarmEnabled) : Boolean(parsedReminder),
    alarmRepeat: VALID_REPEAT_MODES.has(alarmRepeat) ? alarmRepeat : 'none',
    alarmTriggeredAt: null,
    priority: ['low', 'medium', 'high', 'urgent'].includes(priority) ? priority : 'medium',
  });

  res.status(201).json({ success: true, task });
});

export const updateTask = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid task ID.');
  }

  const allowedFields = [
    'title',
    'description',
    'dueDate',
    'reminderAt',
    'alarmEnabled',
    'alarmRepeat',
    'alarmTriggeredAt',
    'status',
    'priority',
  ];
  const updates = {};
  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      updates[field] = req.body[field];
    }
  }

  if (updates.title !== undefined && !String(updates.title).trim()) {
    throw new ApiError(400, 'Task title cannot be empty.');
  }
  if (updates.dueDate !== undefined) {
    updates.dueDate = parseOptionalDate(updates.dueDate);
  }
  if (updates.reminderAt !== undefined) {
    updates.reminderAt = parseOptionalDate(updates.reminderAt);
    if (updates.alarmTriggeredAt === undefined) {
      updates.alarmTriggeredAt = null;
    }
    updates.phoneNotifiedAt = null;
  }
  if (updates.alarmEnabled !== undefined) {
    updates.alarmEnabled = Boolean(updates.alarmEnabled);
    if (updates.alarmEnabled) {
      updates.phoneNotifiedAt = null;
    }
  }
  if (updates.alarmRepeat !== undefined && !VALID_REPEAT_MODES.has(updates.alarmRepeat)) {
    updates.alarmRepeat = 'none';
  }
  if (updates.alarmTriggeredAt !== undefined) {
    updates.alarmTriggeredAt = parseOptionalDate(updates.alarmTriggeredAt);
  }

  const task = await Task.findOneAndUpdate(
    { _id: req.params.id, userId: req.user._id },
    updates,
    { new: true, runValidators: true }
  );

  if (!task) {
    throw new ApiError(404, 'Task not found.');
  }

  res.json({ success: true, task });
});

export const deleteTask = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid task ID.');
  }

  const deleted = await Task.findOneAndDelete({
    _id: req.params.id,
    userId: req.user._id,
  });

  if (!deleted) {
    throw new ApiError(404, 'Task not found.');
  }

  res.json({ success: true, message: 'Task deleted.' });
});

export const getNotes = asyncHandler(async (req, res) => {
  const { q } = req.query;
  const filter = { userId: req.user._id };

  if (q && String(q).trim()) {
    const escaped = String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ title: regex }, { content: regex }, { tags: regex }];
  }

  const notes = await Note.find(filter).sort({ pinned: -1, updatedAt: -1 }).lean();
  res.json({ success: true, notes });
});

export const createNote = asyncHandler(async (req, res) => {
  const {
    title,
    content,
    tags = [],
    pinned = false,
    reminderAt = null,
    alarmEnabled,
    alarmRepeat = 'none',
  } = req.body;
  if (!title || !String(title).trim() || !content || !String(content).trim()) {
    throw new ApiError(400, 'Note title and content are required.');
  }

  const parsedReminder = parseOptionalDate(reminderAt);
  const note = await Note.create({
    userId: req.user._id,
    title: String(title).trim(),
    content: String(content),
    tags: sanitizeTags(tags),
    pinned: Boolean(pinned),
    reminderAt: parsedReminder,
    alarmEnabled: alarmEnabled !== undefined ? Boolean(alarmEnabled) : Boolean(parsedReminder),
    alarmRepeat: VALID_REPEAT_MODES.has(alarmRepeat) ? alarmRepeat : 'none',
    alarmTriggeredAt: null,
  });

  res.status(201).json({ success: true, note });
});

export const updateNote = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid note ID.');
  }

  const updates = {};
  if (req.body.title !== undefined) updates.title = String(req.body.title).trim();
  if (req.body.content !== undefined) updates.content = String(req.body.content);
  if (req.body.tags !== undefined) updates.tags = sanitizeTags(req.body.tags);
  if (req.body.pinned !== undefined) updates.pinned = Boolean(req.body.pinned);
  if (req.body.reminderAt !== undefined) {
    updates.reminderAt = parseOptionalDate(req.body.reminderAt);
    if (req.body.alarmTriggeredAt === undefined) {
      updates.alarmTriggeredAt = null;
    }
    updates.phoneNotifiedAt = null;
  }
  if (req.body.alarmEnabled !== undefined) {
    updates.alarmEnabled = Boolean(req.body.alarmEnabled);
    if (updates.alarmEnabled) {
      updates.phoneNotifiedAt = null;
    }
  }
  if (req.body.alarmRepeat !== undefined && VALID_REPEAT_MODES.has(req.body.alarmRepeat)) {
    updates.alarmRepeat = req.body.alarmRepeat;
  }
  if (req.body.alarmTriggeredAt !== undefined) {
    updates.alarmTriggeredAt = parseOptionalDate(req.body.alarmTriggeredAt);
  }

  const note = await Note.findOneAndUpdate(
    { _id: req.params.id, userId: req.user._id },
    updates,
    { new: true, runValidators: true }
  );

  if (!note) {
    throw new ApiError(404, 'Note not found.');
  }

  res.json({ success: true, note });
});

export const deleteNote = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid note ID.');
  }

  const deleted = await Note.findOneAndDelete({
    _id: req.params.id,
    userId: req.user._id,
  });

  if (!deleted) {
    throw new ApiError(404, 'Note not found.');
  }

  res.json({ success: true, message: 'Note deleted.' });
});
