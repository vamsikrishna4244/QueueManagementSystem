import { Router } from 'express';
import {
  clearMyNotifications,
  listMyNotifications,
  markAllNotificationsRead,
} from '../controllers/notificationController.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/', listMyNotifications);
router.patch('/read-all', markAllNotificationsRead);
router.delete('/', clearMyNotifications);

export default router;
