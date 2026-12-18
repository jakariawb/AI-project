import { Router } from 'express';
import {
  getMemories,
  createMemory,
  updateMemory,
  deleteMemory,
} from '../controllers/memoryController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = Router();

router.use(protect);

router.get('/', getMemories);
router.post('/', createMemory);
router.patch('/:id', updateMemory);
router.delete('/:id', deleteMemory);

export default router;
