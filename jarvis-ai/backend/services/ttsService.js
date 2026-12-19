import ApiError from '../utils/ApiError.js';

const BANGLA_CHAR_REGEX = /[\u0980-\u09FF]/;
const MAX_TTS_TEXT_LENGTH = 1500;
const MAX_CHUNK_LENGTH = 180;
const TTS_FETCH_TIMEOUT_MS = 10000;

/**
 * Strip markdown formatting and URLs so spoken output sounds natural.
 */
export const cleanTextForSpeech = (rawText = '') => {
  return String(rawText)
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_#>~|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};

/**
 * Split long text into chunks <= maxLength at sentence or word boundaries.
 */
const splitChunkByLength = (text, maxLength = MAX_CHUNK_LENGTH) => {
  const trimmed = String(text || '').trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxLength) return [trimmed];

  const chunks = [];
  let remaining = trimmed;

  while (remaining.length > maxLength) {
    const slice = remaining.slice(0, maxLength);
    let splitIdx = -1;

    // Prefer sentence or clause boundaries first
    for (const sep of ['।', '.', '!', '?', '\n', ';', ',', ' ']) {
      const idx = slice.lastIndexOf(sep);
      if (idx > Math.floor(maxLength * 0.35)) {
        splitIdx = idx + 1;
        break;
      }
    }

    if (splitIdx === -1) {
      const lastSpace = slice.lastIndexOf(' ');
      splitIdx = lastSpace > 0 ? lastSpace + 1 : maxLength;
    }

    const piece = remaining.slice(0, splitIdx).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(splitIdx).trim();
  }

  if (remaining) chunks.push(remaining);
  return chunks;
};

/**
 * Split text into language-tagged TTS segments ('bn' or 'en') within Google TTS length limits.
 */
export const buildTtsSegments = (rawText, requestedLang = 'auto') => {
  const cleaned = cleanTextForSpeech(rawText).slice(0, MAX_TTS_TEXT_LENGTH).trim();
  if (!cleaned) return [];

  const normalizedLang = String(requestedLang || 'auto').toLowerCase();
  const forcedLang = normalizedLang.startsWith('bn')
    ? 'bn'
    : normalizedLang.startsWith('en')
    ? 'en'
    : null;

  // Split by sentence boundaries first so mixed Bangla/English sentences get appropriate voices
  const sentences = cleaned
    .split(/(?<=[।.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const segments = [];
  for (const sentence of sentences.length ? sentences : [cleaned]) {
    const segLang = forcedLang || (BANGLA_CHAR_REGEX.test(sentence) ? 'bn' : 'en');
    const pieces = splitChunkByLength(sentence, MAX_CHUNK_LENGTH);
    for (const piece of pieces) {
      segments.push({ text: piece, lang: segLang });
    }
  }

  return segments;
};

const fetchGoogleTtsChunk = async (text, lang) => {
  const url = new URL('https://translate.google.com/translate_tts');
  url.searchParams.set('ie', 'UTF-8');
  url.searchParams.set('client', 'tw-ob');
  url.searchParams.set('tl', lang);
  url.searchParams.set('q', text);

  const response = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      Referer: 'https://translate.google.com/',
      Accept: 'audio/mpeg, audio/*;q=0.9, */*;q=0.8',
    },
    signal: AbortSignal.timeout(TTS_FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`TTS upstream failed with HTTP ${response.status}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
};

/**
 * Synthesize text (Bangla, English, or mixed) into an MP3 Buffer.
 */
export const synthesizeSpeechBuffer = async (text, lang = 'auto', fetcher = fetchGoogleTtsChunk) => {
  const segments = buildTtsSegments(text, lang);
  if (segments.length === 0) {
    throw new ApiError(400, 'No speakable text was provided.');
  }

  const buffers = [];
  try {
    for (const segment of segments) {
      const chunkBuffer = await fetcher(segment.text, segment.lang);
      if (chunkBuffer?.length) {
        buffers.push(chunkBuffer);
      }
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      502,
      'Unable to synthesize speech audio right now. Check server internet connectivity or try again.'
    );
  }

  if (buffers.length === 0) {
    throw new ApiError(502, 'Speech synthesis returned empty audio.');
  }

  return {
    buffer: Buffer.concat(buffers),
    contentType: 'audio/mpeg',
  };
};
