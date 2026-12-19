import multer from 'multer';
import path from 'path';
import crypto from 'crypto';
import fs from 'fs';
import { fileURLToPath } from 'url';
import ApiError from '../utils/ApiError.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const UPLOADS_DIR = path.resolve(__dirname, '../uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.txt',
  '.md',
  '.csv',
  '.json',
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.py',
  '.html',
  '.css',
  '.yaml',
  '.yml',
  '.xml',
  '.log',
]);

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'application/javascript',
  'text/javascript',
  'text/x-python',
  'application/x-python-code',
  'text/html',
  'text/css',
  'application/xml',
  'text/xml',
  'application/octet-stream',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const randomName = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${ext}`;
    cb(null, randomName);
  },
});

const fileFilter = (_req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return cb(
      new ApiError(
        400,
        `Unsupported file extension "${ext}". Supported: PDF, TXT, MD, CSV, JSON, code, and log files.`
      )
    );
  }
  if (file.mimetype && !ALLOWED_MIME_TYPES.has(file.mimetype) && !file.mimetype.startsWith('text/')) {
    return cb(new ApiError(400, `Unsupported MIME type: ${file.mimetype}`));
  }
  cb(null, true);
};

export const uploadSingleFile = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB
    files: 1,
  },
}).single('file');

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'video/webm',
  'audio/ogg',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/flac',
]);

export const uploadAudioChunk = multer({
  storage: multer.memoryStorage(),
  fileFilter: (_req, file, cb) => {
    const baseMime = String(file.mimetype || '').split(';')[0].trim().toLowerCase();
    if (baseMime && !ALLOWED_AUDIO_MIME_TYPES.has(baseMime) && !baseMime.startsWith('audio/')) {
      return cb(new ApiError(400, `Unsupported audio format: ${file.mimetype}`));
    }
    cb(null, true);
  },
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB
    files: 1,
  },
}).single('audio');
