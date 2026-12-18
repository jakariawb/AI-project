import fs from 'fs/promises';
import path from 'path';
import { createRequire } from 'module';
import { UPLOADS_DIR } from '../middleware/uploadMiddleware.js';

const require = createRequire(import.meta.url);
// Import internal parser directly to avoid pdf-parse index.js debug self-test in ESM
const pdfParse = require('pdf-parse/lib/pdf-parse.js');

const MAX_EXTRACTED_CHARS = 150000;

export const extractTextFromFile = async (filePath, originalName, mimeType) => {
  const ext = path.extname(originalName).toLowerCase();
  const buffer = await fs.readFile(filePath);

  let text = '';
  if (ext === '.pdf' || mimeType === 'application/pdf') {
    const parsed = await pdfParse(buffer);
    text = parsed?.text || '';
  } else {
    text = buffer.toString('utf8');
  }

  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (normalized.length > MAX_EXTRACTED_CHARS) {
    return normalized.slice(0, MAX_EXTRACTED_CHARS) + '\n\n[Truncated due to length]';
  }
  return normalized;
};

export const removeStoredFile = async (storedName) => {
  if (!storedName) return;
  const safeName = path.basename(storedName);
  const fullPath = path.join(UPLOADS_DIR, safeName);
  try {
    await fs.unlink(fullPath);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error('[JARVIS File Cleanup Error]', err.message);
    }
  }
};
