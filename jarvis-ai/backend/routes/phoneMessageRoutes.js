import { Router } from 'express';
import {
  listContacts,
  createContact,
  updateContact,
  deleteContact,
  parseVoiceCommand,
  previewVoiceAudio,
  uploadRecordedVoiceAudio,
  streamVoiceAudio,
  sendPhoneMessage,
  getMessageHistory,
} from '../controllers/phoneMessageController.js';
import { protect } from '../middleware/authMiddleware.js';
import { aiRateLimiter } from '../middleware/rateLimitMiddleware.js';
import { uploadAudioChunk } from '../middleware/uploadMiddleware.js';

const router = Router();

// Allows both logged-in cookie auth and signed phone-companion ?token= auth
router.get('/audio/:filename', streamVoiceAudio);

router.use(protect);

router.get('/contacts', listContacts);
router.post('/contacts', createContact);
router.patch('/contacts/:id', updateContact);
router.delete('/contacts/:id', deleteContact);

router.post('/parse-voice', aiRateLimiter, uploadAudioChunk, parseVoiceCommand);
router.post('/preview-audio', aiRateLimiter, previewVoiceAudio);
router.post('/upload-audio', aiRateLimiter, uploadAudioChunk, uploadRecordedVoiceAudio);
router.post('/send', aiRateLimiter, sendPhoneMessage);
router.get('/history', getMessageHistory);

export default router;
