export const CONFIRM_WORDS = [
  'confirm',
  'yes',
  'send',
  'send it',
  'ok',
  'sure',
  'হ্যাঁ',
  'হ্যা',
  'জ্বি',
  'জি',
  'পাঠাও',
  'পাঠিয়ে দাও',
  'পাঠিয়ে দাও',
  'ঠিক আছে',
  'কনফার্ম',
];

export const CANCEL_WORDS = [
  'cancel',
  'stop',
  'no',
  'dont send',
  "don't send",
  'না',
  'বাতিল',
  'থামো',
  'পাঠাবে না',
];

export const isConfirmationPhrase = (text = '') => {
  const lower = String(text || '').trim().toLowerCase();
  if (!lower) return false;
  return CONFIRM_WORDS.some((w) => lower === w || lower.includes(w));
};

export const isCancellationPhrase = (text = '') => {
  const lower = String(text || '').trim().toLowerCase();
  if (!lower) return false;
  return CANCEL_WORDS.some((w) => lower === w || lower.includes(w));
};

export const looksLikePhoneMessageCommand = (text = '') => {
  const raw = String(text || '').trim();
  const lower = raw.toLowerCase();
  if (!lower) return false;

  const hasSendVerb =
    /(?:send|text|message|sms|whatsapp|telegram|ntfy|পাঠাও|পাঠিয়ে|পাঠিয়ে|মেসেজ|বার্তা|ভয়েস মেসেজ|ভয়েস মেসেজ)/i.test(
      raw
    );
  const hasPhoneTarget =
    /(?:phone|friend|mom|dad|family|him|her|sms|whatsapp|telegram|ntfy|voice message|audio message|ফোন|ফোনে|বন্ধু|বন্ধুকে|তাকে|মা|বাবা|ভয়েস|ভয়েস)/i.test(
      raw
    );

  return hasSendVerb && hasPhoneTarget;
};

export const buildConfirmationPrompt = (draft) => {
  if (!draft) return '';
  const isBn = draft.language === 'bn';
  const modeLabelBn = draft.mode === 'voice' ? 'ভয়েস মেসেজ' : 'মেসেজ';

  if (draft.audioSource === 'recorded') {
    return isBn
      ? `ঠিক আছে! তোমার ${draft.recipientName}-কে এই রেকর্ড করা ভয়েস মেসেজটি পাঠাব? (${draft.messageText || 'ভয়েস অডিও'})। পাঠাতে চাইলে 'হ্যাঁ' বা 'পাঠাও' বলো, অথবা 'বাতিল' বলো।`
      : `Ready to send your recorded voice message to ${draft.recipientName}. Say confirm or yes to send, or cancel.`;
  }

  return isBn
    ? `ঠিক আছে! তোমার ${draft.recipientName}-কে এই ${modeLabelBn}টি পাঠাব? "${draft.messageText}"। পাঠাতে চাইলে 'হ্যাঁ' বা 'পাঠাও' বলো, অথবা 'বাতিল' বলো।`
    : `Ready to send this ${draft.mode} message to ${draft.recipientName}: "${draft.messageText}". Say confirm or yes to send, or cancel.`;
};
