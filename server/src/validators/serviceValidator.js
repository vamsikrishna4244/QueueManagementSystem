import { body, param, query } from 'express-validator';

export const serviceIdValidation = [
  param('id').isMongoId().withMessage('Invalid service ID'),
];

export const listServicesValidation = [
  query('isActive')
    .optional()
    .isIn(['true', 'false'])
    .withMessage('isActive must be true or false'),
  query('search')
    .optional()
    .trim()
    .isLength({ max: 60 })
    .withMessage('Search term cannot exceed 60 characters'),
];

export const createServiceValidation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Service name is required')
    .isLength({ min: 2, max: 80 })
    .withMessage('Service name must be between 2 and 80 characters'),
  body('code')
    .trim()
    .notEmpty()
    .withMessage('Service code is required')
    .toUpperCase()
    .matches(/^[A-Z0-9]{2,5}$/)
    .withMessage('Code must be 2–5 letters or digits'),
  body('description')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 300 })
    .withMessage('Description cannot exceed 300 characters'),
  body('avgDurationMinutes')
    .notEmpty()
    .withMessage('Average duration is required')
    .isInt({ min: 1, max: 240 })
    .withMessage('Average duration must be between 1 and 240 minutes')
    .toInt(),
  body('dailyCapacity')
    .notEmpty()
    .withMessage('Daily capacity is required')
    .isInt({ min: 1, max: 2000 })
    .withMessage('Daily capacity must be between 1 and 2000')
    .toInt(),
];

export const updateServiceValidation = [
  ...serviceIdValidation,
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 80 })
    .withMessage('Service name must be between 2 and 80 characters'),
  body('code')
    .optional()
    .trim()
    .toUpperCase()
    .matches(/^[A-Z0-9]{2,5}$/)
    .withMessage('Code must be 2–5 letters or digits'),
  body('description')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 300 })
    .withMessage('Description cannot exceed 300 characters'),
  body('avgDurationMinutes')
    .optional()
    .isInt({ min: 1, max: 240 })
    .withMessage('Average duration must be between 1 and 240 minutes')
    .toInt(),
  body('dailyCapacity')
    .optional()
    .isInt({ min: 1, max: 2000 })
    .withMessage('Daily capacity must be between 1 and 2000')
    .toInt(),
];

export const toggleServiceStatusValidation = [
  ...serviceIdValidation,
  body('isActive')
    .isBoolean()
    .withMessage('isActive must be a boolean')
    .toBoolean(),
];
