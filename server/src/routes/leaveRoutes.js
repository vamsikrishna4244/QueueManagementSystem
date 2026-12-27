import { Router } from 'express';
import { body, param, query } from 'express-validator';
import {
  applyLeave,
  cancelLeave,
  listAllLeaves,
  listMyLeaves,
} from '../controllers/leaveController.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';
import { isValidQueueDate } from '../utils/dateHelper.js';

const router = Router();
router.use(authenticate);

const applyLeaveValidation = [
  body('date')
    .notEmpty()
    .withMessage('Leave date is required')
    .custom((v) => {
      if (!isValidQueueDate(v)) throw new Error('date must be a valid YYYY-MM-DD date');
      return true;
    }),
  body('isFullDay').optional().isBoolean().toBoolean(),
  body('startTime').optional({ values: 'falsy' }).trim(),
  body('endTime').optional({ values: 'falsy' }).trim(),
  body('reason')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 200 })
    .withMessage('Reason cannot exceed 200 characters'),
];

const listLeavesValidation = [
  query('staffId')
    .optional({ values: 'falsy' })
    .isMongoId()
    .withMessage('Invalid staffId filter'),
  query('date')
    .optional({ values: 'falsy' })
    .custom((v) => {
      if (!isValidQueueDate(v)) throw new Error('date must be a valid YYYY-MM-DD date');
      return true;
    }),
  query('startDate')
    .optional({ values: 'falsy' })
    .custom((v) => {
      if (!isValidQueueDate(v)) throw new Error('startDate must be a valid YYYY-MM-DD date');
      return true;
    }),
  query('endDate')
    .optional({ values: 'falsy' })
    .custom((v) => {
      if (!isValidQueueDate(v)) throw new Error('endDate must be a valid YYYY-MM-DD date');
      return true;
    }),
  query('status')
    .optional({ values: 'falsy' })
    .isIn(['Active', 'Cancelled'])
    .withMessage('status must be Active or Cancelled'),
];

router.post('/', authorize(ROLES.STAFF, ROLES.RECEPTIONIST), applyLeaveValidation, validate, applyLeave);
router.get('/my', authorize(ROLES.STAFF, ROLES.RECEPTIONIST), listMyLeaves);
router.get('/', authorize(ROLES.ADMIN, ROLES.RECEPTIONIST), listLeavesValidation, validate, listAllLeaves);
router.patch(
  '/:id/cancel',
  authorize(ROLES.STAFF, ROLES.RECEPTIONIST, ROLES.ADMIN),
  [param('id').isMongoId().withMessage('Invalid leave ID')],
  validate,
  cancelLeave
);

export default router;
