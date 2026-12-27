import { Router } from 'express';
import { body } from 'express-validator';
import {
  cancelAppointment,
  createAppointment,
  createWalkInAppointment,
  getAppointmentById,
  listAllAppointments,
  listMyAppointments,
  lookupCustomers,
  rateAppointment,
  rescheduleAppointment,
} from '../controllers/appointmentController.js';
import { isValidQueueDate } from '../utils/dateHelper.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';
import {
  appointmentIdValidation,
  cancelAppointmentValidation,
  createAppointmentValidation,
  listAppointmentsValidation,
  rateAppointmentValidation,
  rescheduleAppointmentValidation,
} from '../validators/appointmentValidator.js';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  authorize(ROLES.CUSTOMER),
  createAppointmentValidation,
  validate,
  createAppointment
);
router.get(
  '/my',
  authorize(ROLES.CUSTOMER),
  listAppointmentsValidation,
  validate,
  listMyAppointments
);
router.get(
  '/lookup-customers',
  authorize(ROLES.ADMIN, ROLES.RECEPTIONIST),
  lookupCustomers
);
router.post(
  '/walk-in',
  authorize(ROLES.ADMIN, ROLES.RECEPTIONIST),
  [
    body('serviceId').isMongoId().withMessage('Valid serviceId is required'),
    body('customerId').optional({ values: 'falsy' }).isMongoId().withMessage('Invalid customerId'),
    body('customerName').optional({ values: 'falsy' }).trim().isLength({ min: 2, max: 80 }),
    body('customerEmail').optional({ values: 'falsy' }).trim().isEmail().withMessage('Invalid email'),
    body('customerPhone').optional({ values: 'falsy' }).trim().isLength({ max: 20 }),
    body('appointmentDate')
      .optional({ values: 'falsy' })
      .custom((v) => {
        if (!isValidQueueDate(v)) throw new Error('appointmentDate must be YYYY-MM-DD');
        return true;
      }),
    body('timeSlot').optional({ values: 'null' }).trim().isLength({ max: 20 }),
    body('preferredStaffId').optional({ values: 'falsy' }).isMongoId(),
    body('notes').optional({ values: 'null' }).trim().isLength({ max: 250 }),
  ],
  validate,
  createWalkInAppointment
);
router.get(
  '/',
  authorize(ROLES.ADMIN, ROLES.RECEPTIONIST),
  listAppointmentsValidation,
  validate,
  listAllAppointments
);
router.get(
  '/:id',
  appointmentIdValidation,
  validate,
  getAppointmentById
);
router.patch(
  '/:id/reschedule',
  authorize(ROLES.CUSTOMER, ROLES.ADMIN),
  rescheduleAppointmentValidation,
  validate,
  rescheduleAppointment
);
router.patch(
  '/:id/rate',
  authorize(ROLES.CUSTOMER),
  rateAppointmentValidation,
  validate,
  rateAppointment
);
router.patch(
  '/:id/cancel',
  authorize(ROLES.CUSTOMER, ROLES.ADMIN),
  cancelAppointmentValidation,
  validate,
  cancelAppointment
);

export default router;
