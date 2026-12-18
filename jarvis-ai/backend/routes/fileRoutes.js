import { Router } from 'express';
import {
  uploadFile,
  getFiles,
  getFileById,
  summarizeFile,
  askFile,
  deleteFile,
} from '../controllers/fileController.js';
import { protect } from '../middleware/authMiddleware.js';
import { uploadSingleFile } from '../middleware/uploadMiddleware.js';
import { aiRateLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

router.use(protect);

router.post('/upload', uploadSingleFile, uploadFile);
router.get('/', getFiles);
router.get('/:id', getFileById);
router.post('/:id/summarize', aiRateLimiter, summarizeFile);
router.post('/:id/ask', aiRateLimiter, askFile);
router.delete('/:id', deleteFile);

export default router;
