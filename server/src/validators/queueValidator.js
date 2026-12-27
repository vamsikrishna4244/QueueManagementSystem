import { body, param, query } from 'express-validator';
import { isValidQueueDate } from '../utils/dateHelper.js';

export const serviceQueueParamValidation = [
  param('serviceId').isMongoId().withMessage('Invalid service ID'),
  query('date')
    .optional({ values: 'falsy' })
    .custom((value) => {
      if (!isValidQueueDate(value)) {
        throw new Error('date must be a valid YYYY-MM-DD date');
      }
      return true;
    }),
  body('queueDate')
    .optional({ values: 'falsy' })
    .custom((value) => {
      if (!isValidQueueDate(value)) {
        throw new Error('queueDate must be a valid YYYY-MM-DD date');
      }
      return true;
    }),
];

export const dateQueryValidation = [
  query('date')
    .optional({ values: 'falsy' })
    .custom((value) => {
      if (!isValidQueueDate(value)) {
        throw new Error('date must be a valid YYYY-MM-DD date');
      }
      return true;
    }),
];

export const tokenIdParamValidation = [
  param('tokenId').isMongoId().withMessage('Invalid token ID'),
];
