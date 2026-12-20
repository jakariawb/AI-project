import { Router } from 'express';
import { register, login, logout, getMe, firebaseLogin } from '../controllers/authController.js';
import { protect } from '../middleware/authMiddleware.js';
import { authRateLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

router.post('/register', authRateLimiter, register);
router.post('/login', authRateLimiter, login);
router.post('/firebase', authRateLimiter, firebaseLogin);
router.post('/logout', logout);
router.get('/me', protect, getMe);

export default router;
