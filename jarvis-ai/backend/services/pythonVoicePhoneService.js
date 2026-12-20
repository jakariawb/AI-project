import { spawn } from 'child_process';
import fs from 'fs/promises';
import fsSync from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { transcribeAudioBuffer } from './sttService.js';
import { synthesizeSpeechBuffer } from './ttsService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PYTHON_SCRIPT_PATH = path.resolve(__dirname, '../../python-voice-phone/voice_phone_service.py');
export const VOICE_MESSAGES_DIR = path.resolve(__dirname, '../uploads/voice-messages');

if (!fsSync.existsSync(VOICE_MESSAGES_DIR)) {
  fsSync.mkdirSync(VOICE_MESSAGES_DIR, { recursive: true });
}

const PYTHON_BIN = process.env.PYTHON_BIN || 'python';
const PYTHON_TIMEOUT_MS = 25000;

export const runPythonService = (args = [], stdinPayload = null) =>
  new Promise((resolve, reject) => {
    const child = spawn(PYTHON_BIN, [PYTHON_SCRIPT_PATH, ...args], {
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
      reject(new Error('Python voice service timed out.'));
    }, PYTHON_TIMEOUT_MS);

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
        const parsed = JSON.parse(stdout.trim() || '{}');
        resolve(parsed);
      } catch {
        reject(new Error(stderr.trim() || stdout.trim() || 'Invalid response from Python service.'));
      }
    });

    if (stdinPayload !== null) {
      child.stdin.write(JSON.stringify(stdinPayload));
    }
    child.stdin.end();
  });

export const runPythonSpeechRecognition = async ({
  buffer,
  originalName = 'command.wav',
  mimeType = 'audio/wav',
  lang = 'bn-BD',
}) => {
  const tmpPath = path.join(os.tmpdir(), `nexus-stt-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.wav`);
  try {
    await fs.writeFile(tmpPath, buffer);
    const pyRes = await runPythonService(['--mode', 'stt', '--audio', tmpPath, '--lang', lang]);
    if (pyRes?.success && pyRes.text) {
      return { text: pyRes.text, engine: pyRes.engine || 'python-speech-recognition' };
    }
  } catch {
    // Fall back to Whisper STT service if Python STT failed or file is non-WAV
  } finally {
    await fs.unlink(tmpPath).catch(() => {});
  }

  const whisperRes = await transcribeAudioBuffer({ buffer, originalName, mimeType, lang });
  return { text: whisperRes.text, engine: whisperRes.model };
};

export const runPythonTtsToFile = async (text, lang = 'auto') => {
  const safeName = `voice-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.mp3`;
  const outPath = path.join(VOICE_MESSAGES_DIR, safeName);

  try {
    const pyRes = await runPythonService([
      '--mode',
      'tts',
      '--text',
      String(text),
      '--lang',
      String(lang || 'auto'),
      '--out',
      outPath,
    ]);
    if (pyRes?.success && fsSync.existsSync(outPath)) {
      return {
        audioFileName: safeName,
        outPath,
        lang: pyRes.lang || lang,
        engine: pyRes.engine || 'python-gtts',
      };
    }
  } catch {
    // Fallback to Node TTS buffer if gTTS fails
  }

  const { buffer } = await synthesizeSpeechBuffer(String(text), String(lang || 'auto'));
  await fs.writeFile(outPath, buffer);
  return {
    audioFileName: safeName,
    outPath,
    lang,
    engine: 'node-tts-fallback',
  };
};

export const runPythonParseVoiceCommand = async (command, contacts = []) => {
  return runPythonService(['--mode', 'parse', '--stdin'], {
    command,
    contacts: contacts.map((c) => ({
      _id: String(c._id),
      name: c.name,
      aliases: c.aliases || [],
      isSelfPhone: Boolean(c.isSelfPhone),
      preferredChannel: c.preferredChannel || 'auto',
    })),
  });
};

export const saveRecordedVoiceBuffer = async ({
  buffer,
  originalName = 'voice-message.wav',
  mimeType = 'audio/wav',
  lang = 'bn-BD',
}) => {
  const rawExt = path.extname(originalName || '').toLowerCase();
  const safeExt = ['.wav', '.mp3', '.ogg', '.webm'].includes(rawExt) ? rawExt : '.wav';
  const safeName = `voice-rec-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`;
  const outPath = path.join(VOICE_MESSAGES_DIR, safeName);

  await fs.writeFile(outPath, buffer);

  let transcript = '';
  let sttEngine = 'none';
  try {
    const sttRes = await runPythonSpeechRecognition({
      buffer,
      originalName: safeName,
      mimeType,
      lang: lang === 'auto' ? 'bn-BD' : lang,
    });
    transcript = String(sttRes?.text || '').trim();
    sttEngine = sttRes?.engine || 'python-speech-recognition';
  } catch {
    // Keep recorded audio even if transcription fails
  }

  return {
    audioFileName: safeName,
    outPath,
    transcript,
    sttEngine,
  };
};

export const runPythonSendMessage = async (payload) => {
  return runPythonService(['--mode', 'send', '--stdin'], payload);
};
