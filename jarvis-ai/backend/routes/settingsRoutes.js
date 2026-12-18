import { Router } from 'express';
import {
  getSettings,
  updateSettings,
  clearPersonalData,
  deleteAccount,
} from '../controllers/settingsController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = Router();

router.use(protect);

router.get('/', getSettings);
router.patch('/', updateSettings);
router.delete('/data', clearPersonalData);
router.delete('/account', deleteAccount);

export default router;
