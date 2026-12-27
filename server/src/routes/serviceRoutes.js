import { Router } from 'express';
import {
  createService,
  getServiceAvailability,
  getServiceById,
  listServices,
  toggleServiceStatus,
  updateService,
} from '../controllers/serviceController.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';
import {
  createServiceValidation,
  listServicesValidation,
  serviceIdValidation,
  toggleServiceStatusValidation,
  updateServiceValidation,
} from '../validators/serviceValidator.js';

const router = Router();

router.use(authenticate);

router.get('/', listServicesValidation, validate, listServices);
router.get('/:id/availability', serviceIdValidation, validate, getServiceAvailability);
router.get('/:id', serviceIdValidation, validate, getServiceById);

router.post(
  '/',
  authorize(ROLES.ADMIN),
  createServiceValidation,
  validate,
  createService
);
router.patch(
  '/:id',
  authorize(ROLES.ADMIN),
  updateServiceValidation,
  validate,
  updateService
);
router.patch(
  '/:id/status',
  authorize(ROLES.ADMIN),
  toggleServiceStatusValidation,
  validate,
  toggleServiceStatus
);

export default router;
