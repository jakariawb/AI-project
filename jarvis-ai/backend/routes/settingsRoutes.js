import { Router } from 'express';
import {
  getSettings,
  updateSettings,
  clearPersonalData,
  deleteAccount,
  testPhoneAlarm,
  getPhoneCompanionLink,
  phoneAlarmStream,
  phoneAlarmTts,
  phoneAlarmAction,
} from '../controllers/settingsController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = Router();

// Signed-token endpoints for zero-install phone browser companion
router.get('/phone-stream', phoneAlarmStream);
router.post('/phone-tts', phoneAlarmTts);
router.post('/phone-action', phoneAlarmAction);

router.use(protect);

router.get('/', getSettings);
router.patch('/', updateSettings);
router.get('/phone-link', getPhoneCompanionLink);
router.post('/test-phone-alarm', testPhoneAlarm);
router.delete('/data', clearPersonalData);
router.delete('/account', deleteAccount);

export default router;
