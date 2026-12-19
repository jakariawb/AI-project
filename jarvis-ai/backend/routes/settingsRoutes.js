import { Router } from 'express';
import {
  getSettings,
  updateSettings,
  clearPersonalData,
  deleteAccount,
  testPhoneAlarm,
  getPhoneCompanionLink,
  sendPhoneCommand,
  phoneAlarmStream,
  phoneAlarmTts,
  phoneAlarmAction,
  phoneUpdateStatus,
  phoneVoiceChat,
  phoneSpeechToText,
  getPhoneVapidKey,
  subscribePhonePush,
} from '../controllers/settingsController.js';
import { protect } from '../middleware/authMiddleware.js';
import { uploadAudioChunk } from '../middleware/uploadMiddleware.js';

const router = Router();

// Signed-token endpoints for zero-install phone browser companion
router.get('/phone-stream', phoneAlarmStream);
router.post('/phone-tts', phoneAlarmTts);
router.post('/phone-action', phoneAlarmAction);
router.post('/phone-status', phoneUpdateStatus);
router.post('/phone-chat', phoneVoiceChat);
router.post('/phone-stt', uploadAudioChunk, phoneSpeechToText);
router.get('/phone-vapid-key', getPhoneVapidKey);
router.post('/phone-push-subscribe', subscribePhonePush);

router.use(protect);

router.get('/', getSettings);
router.patch('/', updateSettings);
router.get('/phone-link', getPhoneCompanionLink);
router.post('/phone-command', sendPhoneCommand);
router.post('/test-phone-alarm', testPhoneAlarm);
router.delete('/data', clearPersonalData);
router.delete('/account', deleteAccount);

export default router;
