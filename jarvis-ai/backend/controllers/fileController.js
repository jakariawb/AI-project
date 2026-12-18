import UploadedFile from '../models/UploadedFile.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { isValidObjectId } from '../utils/validators.js';
import { extractTextFromFile, removeStoredFile } from '../services/fileService.js';
import { summarizeFileContent, askAboutFile } from '../services/aiService.js';

export const uploadFile = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ApiError(400, 'Please select a file to upload.');
  }

  let extractedText = '';
  try {
    extractedText = await extractTextFromFile(
      req.file.path,
      req.file.originalname,
      req.file.mimetype
    );
  } catch (err) {
    await removeStoredFile(req.file.filename);
    throw new ApiError(400, `Failed to extract text from file: ${err.message}`);
  }

  const record = await UploadedFile.create({
    userId: req.user._id,
    originalName: req.file.originalname,
    storedName: req.file.filename,
    mimeType: req.file.mimetype,
    size: req.file.size,
    extractedText,
  });

  res.status(201).json({
    success: true,
    file: {
      _id: record._id,
      originalName: record.originalName,
      mimeType: record.mimeType,
      size: record.size,
      preview: record.extractedText.slice(0, 600),
      characterCount: record.extractedText.length,
      summary: record.summary,
      createdAt: record.createdAt,
    },
  });
});

export const getFiles = asyncHandler(async (req, res) => {
  const files = await UploadedFile.find({ userId: req.user._id })
    .select('originalName mimeType size summary createdAt updatedAt extractedText')
    .sort({ createdAt: -1 })
    .lean();

  res.json({
    success: true,
    files: files.map((f) => ({
      _id: f._id,
      originalName: f.originalName,
      mimeType: f.mimeType,
      size: f.size,
      summary: f.summary,
      preview: f.extractedText?.slice(0, 400) || '',
      characterCount: f.extractedText?.length || 0,
      createdAt: f.createdAt,
    })),
  });
});

export const getFileById = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid file ID.');
  }

  const file = await UploadedFile.findOne({ _id: req.params.id, userId: req.user._id }).lean();
  if (!file) {
    throw new ApiError(404, 'File not found.');
  }

  res.json({
    success: true,
    file: {
      _id: file._id,
      originalName: file.originalName,
      mimeType: file.mimeType,
      size: file.size,
      extractedText: file.extractedText,
      summary: file.summary,
      createdAt: file.createdAt,
    },
  });
});

export const summarizeFile = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid file ID.');
  }

  const file = await UploadedFile.findOne({ _id: req.params.id, userId: req.user._id });
  if (!file) {
    throw new ApiError(404, 'File not found.');
  }

  if (!file.extractedText) {
    throw new ApiError(400, 'No readable text was extracted from this file.');
  }

  const summary = await summarizeFileContent({ user: req.user, file });
  file.summary = summary;
  await file.save();

  res.json({
    success: true,
    summary,
    fileId: file._id,
  });
});

export const askFile = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid file ID.');
  }

  const { question } = req.body;
  if (!question || !String(question).trim()) {
    throw new ApiError(400, 'Please provide a question about the document.');
  }

  const file = await UploadedFile.findOne({ _id: req.params.id, userId: req.user._id });
  if (!file) {
    throw new ApiError(404, 'File not found.');
  }

  const result = await askAboutFile({
    user: req.user,
    file,
    question: String(question).trim(),
  });

  res.json({
    success: true,
    ...result,
  });
});

export const deleteFile = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid file ID.');
  }

  const file = await UploadedFile.findOneAndDelete({
    _id: req.params.id,
    userId: req.user._id,
  });

  if (!file) {
    throw new ApiError(404, 'File not found.');
  }

  await removeStoredFile(file.storedName);

  res.json({ success: true, message: 'File deleted securely.' });
});
