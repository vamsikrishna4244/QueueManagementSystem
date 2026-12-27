import { Router } from 'express';
import { body } from 'express-validator';
import { handleCustomerChat } from '../controllers/chatController.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';

const router = Router();
router.use(authenticate, authorize(ROLES.CUSTOMER));

router.post(
  '/',
  [
    body('message')
      .trim()
      .notEmpty()
      .withMessage('Please enter a message')
      .isLength({ max: 400 })
      .withMessage('Message cannot exceed 400 characters'),
  ],
  validate,
  handleCustomerChat
);

export default router;
