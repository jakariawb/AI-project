import Memory from '../models/Memory.js';

const STOP_WORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'a', 'an', 'and', 'or', 'but', 'in', 'with',
  'to', 'for', 'of', 'it', 'this', 'that', 'you', 'me', 'my', 'i', 'jarvis',
  'what', 'how', 'why', 'when', 'where', 'can', 'could', 'would', 'please',
]);

export const extractKeywords = (text = '') => {
  return [...new Set(
    String(text)
      .toLowerCase()
      .replace(/[^a-z0-9\s_-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
  )].slice(0, 12);
};

export const getRelevantMemories = async (userId, query = '', limit = 8) => {
  const allMemories = await Memory.find({ userId }).sort({ updatedAt: -1 }).lean();
  if (!allMemories.length) return [];

  const keywords = extractKeywords(query);

  const scored = allMemories.map((mem) => {
    let score = 0;
    if (mem.memoryType === 'identity' || mem.memoryType === 'instruction') {
      score += 4;
    }
    const haystack = `${mem.content} ${(mem.tags || []).join(' ')}`.toLowerCase();
    for (const kw of keywords) {
      if (haystack.includes(kw)) {
        score += 3;
      }
    }
    return { mem, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((item) => item.mem);
};
