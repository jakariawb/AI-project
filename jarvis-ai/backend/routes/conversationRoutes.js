import { Router } from 'express';
import {
  getConversations,
  getConversationById,
  createConversation,
  renameConversation,
  deleteConversation,
  editMessage,
  deleteMessage,
} from '../controllers/conversationController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = Router();

router.use(protect);

router.get('/', getConversations);
router.get('/:id', getConversationById);
router.post('/', createConversation);
router.patch('/:id', renameConversation);
router.delete('/:id', deleteConversation);
router.patch('/:id/messages/:messageId', editMessage);
router.delete('/:id/messages/:messageId', deleteMessage);

export default router;
