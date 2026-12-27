import { Router } from 'express';
import { body, param } from 'express-validator';
import {
  createHoliday,
  deleteHoliday,
  listHolidaysAndSettings,
  updateOrgSettings,
} from '../controllers/holidayController.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';
import { isValidQueueDate } from '../utils/dateHelper.js';

const router = Router();
router.use(authenticate);

// Any logged-in role can read holidays & org settings
router.get('/', listHolidaysAndSettings);

// Admin only mutations
router.post(
  '/',
  authorize(ROLES.ADMIN),
  [
    body('date').custom((v) => {
      if (!isValidQueueDate(v)) throw new Error('date must be a valid YYYY-MM-DD date');
      return true;
    }),
    body('name').trim().isLength({ min: 2, max: 80 }).withMessage('Holiday name must be 2-80 chars'),
    body('type')
      .optional()
      .isIn(['Public Holiday', 'National Holiday', 'Festival Holiday', 'Organization Holiday']),
  ],
  validate,
  createHoliday
);

router.delete(
  '/:id',
  authorize(ROLES.ADMIN),
  [param('id').isMongoId().withMessage('Invalid holiday ID')],
  validate,
  deleteHoliday
);

router.patch(
  '/settings',
  authorize(ROLES.ADMIN),
  [
    body('organizationName').optional().trim().isLength({ min: 2, max: 80 }),
    body('annualLeaveQuota').optional().isInt({ min: 1, max: 60 }).toInt(),
    body('workStartHour').optional().matches(/^([01]\d|2[0-3]):[0-5]\d$/),
    body('workEndHour').optional().matches(/^([01]\d|2[0-3]):[0-5]\d$/),
    body('defaultSlotMinutes').optional().isInt({ min: 10, max: 120 }).toInt(),
  ],
  validate,
  updateOrgSettings
);

export default router;
