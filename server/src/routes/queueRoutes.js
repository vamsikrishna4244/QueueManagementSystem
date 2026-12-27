import { Router } from 'express';
import {
  callNext,
  completeToken,
  myActiveTokens,
  myRatings,
  publicDisplayBoard,
  reannounceToken,
  recallToken,
  releaseToken,
  serviceLiveBoard,
  skipToken,
  staffAssignedServices,
  staffDailyStats,
  staffHandledReport,
  staffServiceQueue,
  startServing,
} from '../controllers/queueController.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';
import {
  dateQueryValidation,
  serviceQueueParamValidation,
  tokenIdParamValidation,
} from '../validators/queueValidator.js';

const router = Router();

// Public non-PII lobby display endpoint (token codes & counts only)
router.get('/display', dateQueryValidation, validate, publicDisplayBoard);

router.use(authenticate);

// Customer active tokens
router.get('/my-active', authorize(ROLES.CUSTOMER), myActiveTokens);

// Staff & Receptionist personal ratings & feedback
router.get('/my-ratings', authorize(ROLES.STAFF, ROLES.RECEPTIONIST), myRatings);

// Role-scoped live queue board
router.get(
  '/services/:serviceId/live',
  serviceQueueParamValidation,
  validate,
  serviceLiveBoard
);

// Staff endpoints
router.get(
  '/staff/services',
  authorize(ROLES.STAFF),
  dateQueryValidation,
  validate,
  staffAssignedServices
);
router.get(
  '/staff/stats',
  authorize(ROLES.STAFF),
  dateQueryValidation,
  validate,
  staffDailyStats
);
router.get(
  '/staff/report',
  authorize(ROLES.STAFF),
  staffHandledReport
);
router.get(
  '/staff/:serviceId',
  authorize(ROLES.STAFF, ROLES.ADMIN),
  serviceQueueParamValidation,
  validate,
  staffServiceQueue
);
router.post(
  '/staff/:serviceId/call-next',
  authorize(ROLES.STAFF),
  serviceQueueParamValidation,
  validate,
  callNext
);

// Staff token transitions
router.patch(
  '/tokens/:tokenId/serve',
  authorize(ROLES.STAFF),
  tokenIdParamValidation,
  validate,
  startServing
);
router.patch(
  '/tokens/:tokenId/complete',
  authorize(ROLES.STAFF),
  tokenIdParamValidation,
  validate,
  completeToken
);
router.patch(
  '/tokens/:tokenId/skip',
  authorize(ROLES.STAFF),
  tokenIdParamValidation,
  validate,
  skipToken
);
router.patch(
  '/tokens/:tokenId/reannounce',
  authorize(ROLES.STAFF),
  tokenIdParamValidation,
  validate,
  reannounceToken
);
router.patch(
  '/tokens/:tokenId/recall',
  authorize(ROLES.STAFF),
  tokenIdParamValidation,
  validate,
  recallToken
);
router.patch(
  '/tokens/:tokenId/release',
  authorize(ROLES.STAFF, ROLES.ADMIN),
  tokenIdParamValidation,
  validate,
  releaseToken
);

export default router;
