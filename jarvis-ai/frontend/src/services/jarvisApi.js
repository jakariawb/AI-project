import api from './api';

export const healthService = {
  check: () => api.get('/health').then((r) => r.data),
};

export const authService = {
  register: (payload) => api.post('/auth/register', payload).then((r) => r.data),
  login: (payload) => api.post('/auth/login', payload).then((r) => r.data),
  firebaseLogin: (payload) => api.post('/auth/firebase', payload).then((r) => r.data),
  logout: () => api.post('/auth/logout').then((r) => r.data),
  me: () => api.get('/auth/me').then((r) => r.data),
};

export const aiService = {
  chat: (payload) => api.post('/ai/chat', payload).then((r) => r.data),
  regenerate: (payload) => api.post('/ai/regenerate', payload).then((r) => r.data),
  codeAssist: (payload) => api.post('/ai/code', payload).then((r) => r.data),
  webSearch: (payload) => api.post('/ai/search', payload).then((r) => r.data),
  tts: (payload, signal) =>
    api.post('/ai/tts', payload, { responseType: 'blob', signal }).then((r) => r.data),
  stt: (audioBlob, lang = 'auto', signal) => {
    const formData = new FormData();
    formData.append('audio', audioBlob, 'speech.wav');
    formData.append('lang', lang);
    return api
      .post('/ai/stt', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        signal,
      })
      .then((r) => r.data);
  },
  proactiveQuestion: (payload) => api.post('/ai/proactive-question', payload).then((r) => r.data),
};

export const conversationService = {
  list: () => api.get('/conversations').then((r) => r.data),
  getById: (id) => api.get(`/conversations/${id}`).then((r) => r.data),
  create: (payload = {}) => api.post('/conversations', payload).then((r) => r.data),
  rename: (id, title) => api.patch(`/conversations/${id}`, { title }).then((r) => r.data),
  remove: (id) => api.delete(`/conversations/${id}`).then((r) => r.data),
  editMessage: (id, messageId, content, truncateFollowing = true) =>
    api
      .patch(`/conversations/${id}/messages/${messageId}`, { content, truncateFollowing })
      .then((r) => r.data),
  deleteMessage: (id, messageId) =>
    api.delete(`/conversations/${id}/messages/${messageId}`).then((r) => r.data),
};

export const memoryService = {
  list: (params = {}) => api.get('/memories', { params }).then((r) => r.data),
  create: (payload) => api.post('/memories', payload).then((r) => r.data),
  update: (id, payload) => api.patch(`/memories/${id}`, payload).then((r) => r.data),
  remove: (id) => api.delete(`/memories/${id}`).then((r) => r.data),
};

export const taskService = {
  list: (params = {}) => api.get('/tasks', { params }).then((r) => r.data),
  create: (payload) => api.post('/tasks', payload).then((r) => r.data),
  update: (id, payload) => api.patch(`/tasks/${id}`, payload).then((r) => r.data),
  remove: (id) => api.delete(`/tasks/${id}`).then((r) => r.data),
};

export const noteService = {
  list: (params = {}) => api.get('/notes', { params }).then((r) => r.data),
  create: (payload) => api.post('/notes', payload).then((r) => r.data),
  update: (id, payload) => api.patch(`/notes/${id}`, payload).then((r) => r.data),
  remove: (id) => api.delete(`/notes/${id}`).then((r) => r.data),
};

export const fileService = {
  upload: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return api
      .post('/files/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },
  list: () => api.get('/files').then((r) => r.data),
  getById: (id) => api.get(`/files/${id}`).then((r) => r.data),
  summarize: (id) => api.post(`/files/${id}/summarize`).then((r) => r.data),
  ask: (id, question) => api.post(`/files/${id}/ask`, { question }).then((r) => r.data),
  remove: (id) => api.delete(`/files/${id}`).then((r) => r.data),
};

export const settingsService = {
  get: () => api.get('/settings').then((r) => r.data),
  update: (payload) => api.patch('/settings', payload).then((r) => r.data),
  getPhoneLink: () => api.get('/settings/phone-link').then((r) => r.data),
  sendPhoneCommand: (payload) => api.post('/settings/phone-command', payload).then((r) => r.data),
  testPhoneAlarm: (payload = {}) =>
    api.post('/settings/test-phone-alarm', payload).then((r) => r.data),
  clearData: (scope) => api.delete('/settings/data', { data: { scope, confirm: true } }).then((r) => r.data),
  deleteAccount: (password, confirmText) =>
    api.delete('/settings/account', { data: { password, confirmText } }).then((r) => r.data),
};

export const phoneMessagingService = {
  listContacts: () => api.get('/phone-messaging/contacts').then((r) => r.data),
  createContact: (payload) => api.post('/phone-messaging/contacts', payload).then((r) => r.data),
  updateContact: (id, payload) =>
    api.patch(`/phone-messaging/contacts/${id}`, payload).then((r) => r.data),
  deleteContact: (id) => api.delete(`/phone-messaging/contacts/${id}`).then((r) => r.data),
  parseVoice: (payload) => api.post('/phone-messaging/parse-voice', payload).then((r) => r.data),
  previewAudio: (payload) => api.post('/phone-messaging/preview-audio', payload).then((r) => r.data),
  uploadRecordedAudio: (audioBlob, lang = 'bn-BD') => {
    const formData = new FormData();
    formData.append('audio', audioBlob, 'voice-message.wav');
    formData.append('lang', lang);
    return api
      .post('/phone-messaging/upload-audio', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },
  send: (payload) => api.post('/phone-messaging/send', payload).then((r) => r.data),
  history: () => api.get('/phone-messaging/history').then((r) => r.data),
};

export const emailService = {
  getConfig: () => api.get('/email/config').then((r) => r.data),
  updateConfig: (payload) => api.put('/email/config', payload).then((r) => r.data),
  testConnection: () => api.post('/email/test-connection').then((r) => r.data),
  listCvs: () => api.get('/email/cvs').then((r) => r.data),
  uploadCv: (file, label = '') => {
    const formData = new FormData();
    formData.append('cv', file);
    if (label) formData.append('label', label);
    return api
      .post('/email/cvs/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },
  setDefaultCv: (id) => api.patch(`/email/cvs/${id}/default`).then((r) => r.data),
  deleteCv: (id) => api.delete(`/email/cvs/${id}`).then((r) => r.data),
  parse: (payload) => api.post('/email/parse', payload).then((r) => r.data),
  send: (payload) => api.post('/email/send', payload).then((r) => r.data),
  history: () => api.get('/email/history').then((r) => r.data),
};
