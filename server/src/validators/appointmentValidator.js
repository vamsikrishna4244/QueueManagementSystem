import { body, param, query } from 'express-validator';
import { ALL_QUEUE_STATUSES } from '../utils/constants.js';
import { isValidQueueDate } from '../utils/dateHelper.js';

export const appointmentIdValidation = [
  param('id').isMongoId().withMessage('Invalid appointment ID'),
];

export const createAppointmentValidation = [
  body('serviceId')
    .notEmpty()
    .withMessage('Service is required')
    .isMongoId()
    .withMessage('Invalid service ID'),
  body('appointmentDate')
    .optional({ values: 'falsy' })
    .custom((value) => {
      if (!isValidQueueDate(value)) {
        throw new Error('appointmentDate must be a valid YYYY-MM-DD date');
      }
      return true;
    }),
  body('timeSlot')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 20 })
    .withMessage('Time slot cannot exceed 20 characters'),
  body('notes')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 300 })
    .withMessage('Notes cannot exceed 300 characters'),
  body('preferredStaffId')
    .optional({ values: 'falsy' })
    .isMongoId()
    .withMessage('Invalid preferredStaffId'),
];

export const listAppointmentsValidation = [
  query('status')
    .optional({ values: 'falsy' })
    .isIn(ALL_QUEUE_STATUSES)
    .withMessage('Invalid status filter'),
  query('date')
    .optional({ values: 'falsy' })
    .custom((value) => {
      if (!isValidQueueDate(value)) {
        throw new Error('date must be a valid YYYY-MM-DD date');
      }
      return true;
    }),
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
  query('serviceId')
    .optional({ values: 'falsy' })
    .isMongoId()
    .withMessage('Invalid serviceId filter'),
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
  query('search')
    .optional()
    .trim()
    .isLength({ max: 60 })
    .withMessage('search cannot exceed 60 characters'),
];

export const cancelAppointmentValidation = [
  ...appointmentIdValidation,
  body('cancelReason')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 200 })
    .withMessage('Cancel reason cannot exceed 200 characters'),
];

export const rescheduleAppointmentValidation = [
  ...appointmentIdValidation,
  body('appointmentDate')
    .notEmpty()
    .withMessage('appointmentDate is required')
    .custom((value) => {
      if (!isValidQueueDate(value)) {
        throw new Error('appointmentDate must be a valid YYYY-MM-DD date');
      }
      return true;
    }),
  body('timeSlot').trim().notEmpty().withMessage('timeSlot is required'),
  body('preferredStaffId')
    .optional({ values: 'falsy' })
    .isMongoId()
    .withMessage('Invalid preferredStaffId'),
  body('notes')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 300 })
    .withMessage('Notes cannot exceed 300 characters'),
];

export const rateAppointmentValidation = [
  ...appointmentIdValidation,
  body('rating')
    .notEmpty()
    .withMessage('Rating is required')
    .isInt({ min: 1, max: 5 })
    .withMessage('Rating must be between 1 and 5')
    .toInt(),
  body('feedback')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 300 })
    .withMessage('Feedback cannot exceed 300 characters'),
  body('receptionRating')
    .optional({ values: 'falsy' })
    .isInt({ min: 1, max: 5 })
    .withMessage('Reception rating must be between 1 and 5')
    .toInt(),
  body('receptionFeedback')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 300 })
    .withMessage('Reception feedback cannot exceed 300 characters'),
];
