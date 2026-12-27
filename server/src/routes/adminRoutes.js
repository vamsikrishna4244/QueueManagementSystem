import { Router } from 'express';
import {
  assignStaffServices,
  createStaff,
  getAnalytics,
  getPendingCounts,
  getStaffOverview,
  getStaffRatings,
  getStaffWorkload,
  listAuditLogs,
  listCustomers,
  listUsers,
  monitorQueues,
  resetStaffPassword,
  toggleCustomerStatus,
  updateStaff,
} from '../controllers/adminController.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';
import {
  analyticsQueryValidation,
  assignServicesValidation,
  auditLogsQueryValidation,
  createStaffValidation,
  listUsersValidation,
  queuesMonitorValidation,
  resetStaffPasswordValidation,
  staffRatingsQueryValidation,
  updateStaffValidation,
} from '../validators/adminValidator.js';

const router = Router();

router.use(authenticate, authorize(ROLES.ADMIN));

router.get('/users', listUsersValidation, validate, listUsers);
router.get('/pending-counts', getPendingCounts);
router.get('/customers', listCustomers);
router.patch('/customers/:id/status', toggleCustomerStatus);
router.post('/staff', createStaffValidation, validate, createStaff);
router.patch('/staff/:id', updateStaffValidation, validate, updateStaff);
router.patch(
  '/staff/:id/password',
  resetStaffPasswordValidation,
  validate,
  resetStaffPassword
);
router.patch(
  '/staff/:id/assignments',
  assignServicesValidation,
  validate,
  assignStaffServices
);
router.get('/queues', queuesMonitorValidation, validate, monitorQueues);
router.get('/analytics', analyticsQueryValidation, validate, getAnalytics);
router.get('/ratings', staffRatingsQueryValidation, validate, getStaffRatings);
router.get('/staff-workload', getStaffWorkload);
router.get('/staff/:id/overview', getStaffOverview);
router.get('/audit-logs', auditLogsQueryValidation, validate, listAuditLogs);

export default router;
