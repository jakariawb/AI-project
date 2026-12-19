import { Router } from 'express';
import {
  chat,
  chatStream,
  regenerate,
  codingAssist,
  webSearch,
  textToSpeech,
  speechToText,
  proactiveQuestion,
} from '../controllers/aiController.js';
import { protect } from '../middleware/authMiddleware.js';
import { aiRateLimiter } from '../middleware/rateLimitMiddleware.js';
import { uploadAudioChunk } from '../middleware/uploadMiddleware.js';

const router = Router();

router.use(protect, aiRateLimiter);

router.post('/chat', chat);
router.post('/chat/stream', chatStream);
router.post('/regenerate', regenerate);
router.post('/code', codingAssist);
router.post('/search', webSearch);
router.post('/tts', textToSpeech);
router.post('/stt', uploadAudioChunk, speechToText);
router.post('/proactive-question', proactiveQuestion);

export default router;
