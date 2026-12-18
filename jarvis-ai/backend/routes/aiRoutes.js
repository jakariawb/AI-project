import { Router } from 'express';
import { chat, chatStream, regenerate, codingAssist, webSearch } from '../controllers/aiController.js';
import { protect } from '../middleware/authMiddleware.js';
import { aiRateLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

router.use(protect, aiRateLimiter);

router.post('/chat', chat);
router.post('/chat/stream', chatStream);
router.post('/regenerate', regenerate);
router.post('/code', codingAssist);
router.post('/search', webSearch);

export default router;
