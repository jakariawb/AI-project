import { Router } from 'express';
import {
  getEmailConfig,
  updateEmailConfig,
  testEmailConnection,
  listCvs,
  uploadCv,
  setDefaultCv,
  deleteCv,
  parseEmailInstruction,
  sendEmailCampaign,
  getEmailHistory,
} from '../controllers/emailController.js';
import { protect } from '../middleware/authMiddleware.js';
import { aiRateLimiter } from '../middleware/rateLimitMiddleware.js';
import { uploadCvFile } from '../middleware/uploadMiddleware.js';

const router = Router();

router.use(protect);

router.get('/config', getEmailConfig);
router.put('/config', updateEmailConfig);
router.post('/test-connection', testEmailConnection);

router.get('/cvs', listCvs);
router.post('/cvs/upload', uploadCvFile, uploadCv);
router.patch('/cvs/:id/default', setDefaultCv);
router.delete('/cvs/:id', deleteCv);

router.post('/parse', aiRateLimiter, parseEmailInstruction);
router.post('/send', aiRateLimiter, sendEmailCampaign);
router.get('/history', getEmailHistory);

export default router;
