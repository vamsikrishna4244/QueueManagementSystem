import { body, param, query } from 'express-validator';
import { ALL_ROLES } from '../utils/constants.js';
import { isValidQueueDate } from '../utils/dateHelper.js';

export const staffIdParamValidation = [
  param('id').isMongoId().withMessage('Invalid staff ID'),
];

export const listUsersValidation = [
  query('role')
    .optional({ values: 'falsy' })
    .isIn([...ALL_ROLES, 'team'])
    .withMessage('Invalid role filter'),
  query('isActive')
    .optional({ values: 'falsy' })
    .isIn(['true', 'false'])
    .withMessage('isActive must be true or false'),
  query('search')
    .optional()
    .trim()
    .isLength({ max: 60 })
    .withMessage('Search cannot exceed 60 characters'),
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('page must be a positive integer')
    .toInt(),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be between 1 and 100')
    .toInt(),
];

export const createStaffValidation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Name is required')
    .isLength({ min: 2, max: 80 })
    .withMessage('Name must be between 2 and 80 characters'),
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .isEmail()
    .withMessage('Please provide a valid email')
    .normalizeEmail(),
  body('password')
    .notEmpty()
    .withMessage('Password is required')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters')
    .matches(/^(?=.*[A-Za-z])(?=.*\d)/)
    .withMessage('Password must contain at least one letter and one number'),
  body('phone')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 20 })
    .withMessage('Phone cannot exceed 20 characters'),
  body('role')
    .optional()
    .isIn(['staff', 'receptionist'])
    .withMessage('Role must be staff or receptionist'),
  body('assignedServices')
    .optional()
    .isArray()
    .withMessage('assignedServices must be an array'),
  body('assignedServices.*')
    .optional()
    .isMongoId()
    .withMessage('Each assigned service must be a valid ID'),
];

export const updateStaffValidation = [
  ...staffIdParamValidation,
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 80 })
    .withMessage('Name must be between 2 and 80 characters'),
  body('phone')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 20 })
    .withMessage('Phone cannot exceed 20 characters'),
  body('isActive')
    .optional()
    .isBoolean()
    .withMessage('isActive must be a boolean')
    .toBoolean(),
];

export const assignServicesValidation = [
  ...staffIdParamValidation,
  body('assignedServices')
    .isArray()
    .withMessage('assignedServices must be an array'),
  body('assignedServices.*')
    .isMongoId()
    .withMessage('Each assigned service must be a valid ID'),
];

export const resetStaffPasswordValidation = [
  ...staffIdParamValidation,
  body('newPassword')
    .notEmpty()
    .withMessage('New password is required')
    .isLength({ min: 8 })
    .withMessage('New password must be at least 8 characters')
    .matches(/^(?=.*[A-Za-z])(?=.*\d)/)
    .withMessage('New password must contain at least one letter and one number'),
];

export const queuesMonitorValidation = [
  query('date')
    .optional({ values: 'falsy' })
    .custom((value) => {
      if (!isValidQueueDate(value)) {
        throw new Error('date must be a valid YYYY-MM-DD date');
      }
      return true;
    }),
];

export const analyticsQueryValidation = [
  query('days')
    .optional()
    .isInt({ min: 1, max: 90 })
    .withMessage('days must be between 1 and 90')
    .toInt(),
  query('startDate')
    .optional({ values: 'falsy' })
    .custom((value) => {
      if (!isValidQueueDate(value)) {
        throw new Error('startDate must be a valid YYYY-MM-DD date');
      }
      return true;
    }),
  query('endDate')
    .optional({ values: 'falsy' })
    .custom((value) => {
      if (!isValidQueueDate(value)) {
        throw new Error('endDate must be a valid YYYY-MM-DD date');
      }
      return true;
    }),
];

export const auditLogsQueryValidation = [
  query('action')
    .optional({ values: 'falsy' })
    .isString()
    .withMessage('action must be a string')
    .trim()
    .isLength({ max: 60 })
    .withMessage('action cannot exceed 60 characters'),
  query('search')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 80 }),
  query('startDate')
    .optional({ values: 'falsy' })
    .custom((value) => {
      if (!isValidQueueDate(value)) throw new Error('startDate must be a valid YYYY-MM-DD date');
      return true;
    }),
  query('endDate')
    .optional({ values: 'falsy' })
    .custom((value) => {
      if (!isValidQueueDate(value)) throw new Error('endDate must be a valid YYYY-MM-DD date');
      return true;
    }),
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('page must be a positive integer')
    .toInt(),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 200 })
    .withMessage('limit must be between 1 and 200')
    .toInt(),
];

export const staffRatingsQueryValidation = [
  query('staffId')
    .optional({ values: 'falsy' })
    .isMongoId()
    .withMessage('Invalid staffId filter'),
  query('serviceId')
    .optional({ values: 'falsy' })
    .isMongoId()
    .withMessage('Invalid serviceId filter'),
  query('rating')
    .optional({ values: 'falsy' })
    .isInt({ min: 1, max: 5 })
    .withMessage('rating must be between 1 and 5')
    .toInt(),
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('page must be a positive integer')
    .toInt(),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be between 1 and 100')
    .toInt(),
];
