import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

const notifyUnauthorized = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('jarvis:unauthorized'));
  }
};

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url = error?.config?.url || '';
    const isAuthAttempt = url.includes('/auth/login') || url.includes('/auth/register');
    const isAccountBlocked = status === 403 && error?.response?.data?.details?.code === 'ACCOUNT_BLOCKED';
    if ((status === 401 && !isAuthAttempt) || (isAccountBlocked && !isAuthAttempt)) {
      notifyUnauthorized();
    }
    return Promise.reject(error);
  }
);

export const getErrorMessage = (error, fallback = 'Something went wrong. Please try again.') => {
  if (error?.response?.data?.message) {
    return error.response.data.message;
  }
  if (error?.response?.status >= 500) {
    return 'Server error or backend offline on port 5000. Ensure the backend server and MongoDB are running.';
  }
  const fbCode = error?.code || '';
  if (fbCode === 'auth/invalid-credential' || fbCode === 'auth/wrong-password' || fbCode === 'auth/user-not-found') {
    return 'Invalid email or password. If you signed up with Google, click "Continue with Google" or use "Forgot password?".';
  }
  if (fbCode === 'auth/too-many-requests') {
    return 'Too many failed attempts. Please wait a few minutes and try again.';
  }
  if (fbCode === 'auth/network-request-failed') {
    return 'Network error while reaching Firebase Authentication. Check your internet connection.';
  }
  return error?.message || fallback;
};

export const streamChatRequest = async ({
  conversationId,
  message,
  fileId,
  signal,
  onMeta,
  onToken,
  onDone,
  onError,
}) => {
  const response = await fetch(`${API_BASE_URL}/ai/chat/stream`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ conversationId, message, fileId }),
    signal,
  });

  if (!response.ok) {
    if (response.status === 401) {
      notifyUnauthorized();
    }
    let errMsg = `Request failed with status ${response.status}`;
    try {
      const data = await response.json();
      if (data?.message) errMsg = data.message;
    } catch {
      // ignore json parse failure
    }
    throw new Error(errMsg);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const processBlock = (block) => {
    const lines = block.split('\n');
    let eventName = 'message';
    let dataLine = '';

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLine += line.slice(5).trim();
      }
    }

    if (!dataLine) return;
    let parsed;
    try {
      parsed = JSON.parse(dataLine);
    } catch {
      return;
    }

    if (eventName === 'meta') onMeta?.(parsed);
    else if (eventName === 'token') onToken?.(parsed.content || '');
    else if (eventName === 'done') onDone?.(parsed);
    else if (eventName === 'error') onError?.(new Error(parsed.message || 'Streaming error'));
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';
    for (const part of parts) {
      if (part.trim()) processBlock(part);
    }
  }

  if (buffer.trim()) {
    processBlock(buffer);
  }
};

export default api;
