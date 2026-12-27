import { Router } from 'express';
import { body, param, query } from 'express-validator';
import {
  creditAllPendingSalaries,
  creditSalary,
  generateMonthPayroll,
  getMySalaries,
  listAllSalaries,
  upsertSalary,
} from '../controllers/salaryController.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';
import { isValidQueueMonth } from '../utils/dateHelper.js';

const router = Router();
router.use(authenticate);

router.get('/my', authorize(ROLES.STAFF, ROLES.RECEPTIONIST), getMySalaries);

const listSalariesValidation = [
  query('staffId')
    .optional({ values: 'falsy' })
    .isMongoId()
    .withMessage('Invalid staffId filter'),
  query('month')
    .optional({ values: 'falsy' })
    .custom((v) => {
      if (!isValidQueueMonth(v)) throw new Error('month must be a valid YYYY-MM month (01-12)');
      return true;
    }),
  query('status')
    .optional({ values: 'falsy' })
    .isIn(['Pending', 'Credited'])
    .withMessage('status must be Pending or Credited'),
];

router.get('/', authorize(ROLES.ADMIN), listSalariesValidation, validate, listAllSalaries);
router.post(
  '/',
  authorize(ROLES.ADMIN),
  [
    body('staffId').isMongoId().withMessage('Valid staffId is required'),
    body('month')
      .custom((v) => {
        if (!isValidQueueMonth(v)) {
          throw new Error('month must be a valid YYYY-MM month (01-12)');
        }
        return true;
      }),
    body('baseSalary').isFloat({ min: 0 }).withMessage('baseSalary must be >= 0'),
    body('bonus').optional().isFloat({ min: 0 }).withMessage('bonus must be >= 0'),
    body('deductions').optional().isFloat({ min: 0 }).withMessage('deductions must be >= 0'),
    body('creditNow').optional().isBoolean().toBoolean(),
    body('transactionRef').optional({ values: 'null' }).trim().isLength({ max: 60 }),
    body('notes').optional({ values: 'null' }).trim().isLength({ max: 200 }),
  ],
  validate,
  upsertSalary
);
router.post(
  '/generate-month',
  authorize(ROLES.ADMIN),
  [
    body('month').custom((v) => {
      if (!isValidQueueMonth(v)) throw new Error('month must be a valid YYYY-MM month (01-12)');
      return true;
    }),
  ],
  validate,
  generateMonthPayroll
);

router.patch(
  '/credit-all',
  authorize(ROLES.ADMIN),
  [
    body('month')
      .optional({ values: 'falsy' })
      .custom((v) => {
        if (!isValidQueueMonth(v)) throw new Error('month must be a valid YYYY-MM month (01-12)');
        return true;
      }),
  ],
  validate,
  creditAllPendingSalaries
);

router.patch(
  '/:id/credit',
  authorize(ROLES.ADMIN),
  [
    param('id').isMongoId().withMessage('Invalid salary ID'),
    body('transactionRef').optional({ values: 'null' }).trim().isLength({ max: 60 }),
  ],
  validate,
  creditSalary
);

export default router;
