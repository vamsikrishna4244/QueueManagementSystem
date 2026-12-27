import { Router } from 'express';
import { body, param, query } from 'express-validator';
import {
  bindDeskDevice,
  createDeskEnrollmentCode,
  getDeskDeviceStatus,
  listAllCheckInRequests,
  listDeskDevices,
  listMyCheckInRequests,
  reviewCheckInRequest,
  revokeDeskDevice,
  submitCheckInRequest,
} from '../controllers/checkInRequestController.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';

const router = Router();
router.use(authenticate);

// Device management (Admin creates/lists/revokes; Front Desk binds once with one-time code)
router.get('/devices', authorize(ROLES.ADMIN), listDeskDevices);
router.post(
  '/devices',
  authorize(ROLES.ADMIN),
  [body('label').trim().isLength({ min: 2, max: 80 }).withMessage('Label must be 2–80 characters')],
  validate,
  createDeskEnrollmentCode
);
router.patch(
  '/devices/:id/revoke',
  authorize(ROLES.ADMIN),
  [param('id').isMongoId().withMessage('Invalid device ID')],
  validate,
  revokeDeskDevice
);
router.post(
  '/bind-device',
  authorize(ROLES.ADMIN, ROLES.RECEPTIONIST),
  [body('enrollCode').trim().notEmpty().withMessage('Enrollment code is required')],
  validate,
  bindDeskDevice
);
router.get(
  '/device-status',
  authorize(ROLES.ADMIN, ROLES.RECEPTIONIST),
  getDeskDeviceStatus
);

// Check-in requests (Receptionist submits ONLY from authorized Front Desk device; Admin reviews)
router.post(
  '/',
  authorize(ROLES.RECEPTIONIST),
  [body('note').optional({ values: 'null' }).trim().isLength({ max: 150 })],
  validate,
  submitCheckInRequest
);
router.get('/my', authorize(ROLES.RECEPTIONIST), listMyCheckInRequests);
router.get(
  '/',
  authorize(ROLES.ADMIN),
  [query('status').optional({ values: 'falsy' }).isIn(['Pending', 'Approved', 'Rejected'])],
  validate,
  listAllCheckInRequests
);
router.patch(
  '/:id/review',
  authorize(ROLES.ADMIN),
  [
    param('id').isMongoId().withMessage('Invalid request ID'),
    body('decision').isIn(['Approved', 'Rejected']).withMessage('decision must be Approved or Rejected'),
    body('reviewNote').optional({ values: 'null' }).trim().isLength({ max: 150 }),
  ],
  validate,
  reviewCheckInRequest
);

export default router;
