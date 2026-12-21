import { spawn } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import pdfParse from 'pdf-parse';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PYTHON_EMAIL_SCRIPT = path.resolve(
  __dirname,
  '../../python-email-automation/email_automation_service.py'
);
const PYTHON_BIN = process.env.PYTHON_BIN || 'python';
const EMAIL_TIMEOUT_MS = 60000;

export const runPythonEmailService = (args = [], stdinPayload = null) =>
  new Promise((resolve, reject) => {
    const child = spawn(PYTHON_BIN, [PYTHON_EMAIL_SCRIPT, ...args], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let finished = false;

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      child.kill();
      reject(new Error('Python email automation service timed out.'));
    }, EMAIL_TIMEOUT_MS);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try {
        resolve(JSON.parse(stdout.trim() || '{}'));
      } catch {
        reject(new Error(stderr.trim() || stdout.trim() || 'Invalid response from Python email service.'));
      }
    });

    if (stdinPayload !== null) {
      child.stdin.write(JSON.stringify(stdinPayload));
    }
    child.stdin.end();
  });

export const extractEmailAddresses = (text = '') => {
  const matches = String(text || '').match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
  const seen = new Set();
  const list = [];
  for (const m of matches) {
    const norm = m.trim().toLowerCase();
    if (!seen.has(norm)) {
      seen.add(norm);
      list.push(norm);
    }
  }
  return list;
};

export const extractCvSummary = async (filePath, originalName = '') => {
  try {
    const ext = path.extname(originalName || filePath).toLowerCase();
    if (ext === '.pdf') {
      const buf = await fs.readFile(filePath);
      const parsed = await pdfParse(buf);
      return String(parsed?.text || '').replace(/\s+/g, ' ').trim().slice(0, 2000);
    }
    return '';
  } catch {
    return '';
  }
};

export const runPythonParseEmailCommand = (payload) =>
  runPythonEmailService(['--mode', 'parse', '--stdin'], payload);

export const runPythonDraftEmail = (payload) =>
  runPythonEmailService(['--mode', 'draft', '--stdin'], payload);

export const runPythonBulkSendEmails = (payload) =>
  runPythonEmailService(['--mode', 'send', '--stdin'], payload);

export const runPythonTestEmailConnection = (payload) =>
  runPythonEmailService(['--mode', 'test', '--stdin'], payload);
