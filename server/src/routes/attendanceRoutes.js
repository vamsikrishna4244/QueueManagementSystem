import { Router } from 'express';
import { body, param, query } from 'express-validator';
import {
  checkOutAllRemaining,
  checkOutStaffAttendance,
  correctStaffCheckOut,
  getAttendanceHistory,
  getMyAttendance,
  listAllAttendance,
  markStaffAttendance,
} from '../controllers/attendanceController.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';
import { isValidQueueDate } from '../utils/dateHelper.js';

const router = Router();
router.use(authenticate);

// Staff and receptionists can only view/download their own attendance (strictly no self check-in!)
router.get('/my', authorize(ROLES.STAFF, ROLES.RECEPTIONIST), getMyAttendance);

// Admin / Front-Desk Reception manages attendance
router.get(
  '/history',
  authorize(ROLES.ADMIN, ROLES.RECEPTIONIST),
  [
    query('staffId').optional({ values: 'falsy' }).isMongoId().withMessage('Invalid staffId'),
    query('status')
      .optional({ values: 'falsy' })
      .isIn(['Present', 'Absent', 'Missed'])
      .withMessage('Invalid status filter'),
    query('startDate')
      .optional({ values: 'falsy' })
      .custom((v) => {
        if (!isValidQueueDate(v)) throw new Error('startDate must be YYYY-MM-DD');
        return true;
      }),
    query('endDate')
      .optional({ values: 'falsy' })
      .custom((v) => {
        if (!isValidQueueDate(v)) throw new Error('endDate must be YYYY-MM-DD');
        return true;
      }),
  ],
  validate,
  getAttendanceHistory
);
router.get('/', authorize(ROLES.ADMIN, ROLES.RECEPTIONIST), listAllAttendance);
router.post(
  '/mark',
  authorize(ROLES.ADMIN, ROLES.RECEPTIONIST),
  [
    body('staffId').isMongoId().withMessage('Valid staffId is required'),
    body('status').isIn(['Present', 'Absent']).withMessage('status must be Present or Absent'),
    body('date').optional({ values: 'falsy' }).trim(),
    body('notes').optional({ values: 'null' }).trim().isLength({ max: 150 }),
  ],
  validate,
  markStaffAttendance
);
router.post(
  '/check-out-all',
  authorize(ROLES.ADMIN, ROLES.RECEPTIONIST),
  [body('date').optional({ values: 'falsy' }).trim()],
  validate,
  checkOutAllRemaining
);
router.patch(
  '/:id/check-out',
  authorize(ROLES.ADMIN, ROLES.RECEPTIONIST),
  [param('id').isMongoId().withMessage('Invalid attendance ID')],
  validate,
  checkOutStaffAttendance
);
router.patch(
  '/:id/correct-checkout',
  authorize(ROLES.ADMIN, ROLES.RECEPTIONIST),
  [
    param('id').isMongoId().withMessage('Invalid attendance ID'),
    body('checkOutTime')
      .matches(/^([01]\d|2[0-3]):[0-5]\d$/)
      .withMessage('checkOutTime must be in HH:MM format'),
    body('notes').optional({ values: 'null' }).trim().isLength({ max: 150 }),
  ],
  validate,
  correctStaffCheckOut
);

export default router;
