import OpenAI, { toFile } from 'openai';
import env from '../config/env.js';
import ApiError from '../utils/ApiError.js';

const getSttClient = () => {
  if (!env.openaiApiKey) {
    throw new ApiError(
      503,
      'OPENAI_API_KEY is not configured on the server for speech recognition.'
    );
  }
  return new OpenAI({
    apiKey: env.openaiApiKey,
    ...(env.openaiBaseUrl ? { baseURL: env.openaiBaseUrl } : {}),
  });
};

const normalizeSttLanguage = (lang = 'auto') => {
  const lower = String(lang || 'auto').toLowerCase();
  if (lower.startsWith('bn')) return 'bn';
  if (lower.startsWith('en')) return 'en';
  return undefined;
};

/**
 * Transcribe spoken audio buffer (Bangla, English, or mixed) via configured OpenAI/Groq Whisper model.
 */
export const transcribeAudioBuffer = async (
  { buffer, originalName = 'speech.webm', mimeType = 'audio/webm', lang = 'auto' },
  clientOverride = null
) => {
  if (!buffer || !buffer.length) {
    throw new ApiError(400, 'Audio recording is empty.');
  }

  const client = clientOverride || getSttClient();
  const language = normalizeSttLanguage(lang);
  const file = await toFile(buffer, originalName, { type: mimeType || 'audio/webm' });

  const requestPayload = {
    file,
    model: env.sttModel,
    response_format: 'json',
    prompt: 'Natural bilingual Bangla (বাংলা) and English conversation with NEXUS AI.',
    ...(language ? { language } : {}),
  };

  try {
    const result = await client.audio.transcriptions.create(requestPayload);
    const text = String(result?.text || '').trim();
    return {
      text,
      model: env.sttModel,
      language: language || 'auto',
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      502,
      err?.message || 'Speech-to-text transcription failed on the AI provider.'
    );
  }
};
