import mongoose from 'mongoose';
import {
  ACTIVE_QUEUE_STATUSES,
  ALL_QUEUE_STATUSES,
  QUEUE_STATUS,
} from '../utils/constants.js';
import { isValidQueueDate } from '../utils/dateHelper.js';

const queueTokenSchema = new mongoose.Schema(
  {
    tokenNumber: {
      type: Number,
      required: [true, 'Token number is required'],
      min: [1, 'Token number must be at least 1'],
    },
    displayCode: {
      type: String,
      required: [true, 'Display code is required'],
      trim: true,
      uppercase: true,
    },
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: [true, 'Service ID is required'],
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Customer ID is required'],
    },
    appointmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Appointment',
      required: [true, 'Appointment ID is required'],
      unique: true,
    },
    queueDate: {
      type: String,
      required: [true, 'Queue date is required'],
      validate: {
        validator: isValidQueueDate,
        message: 'Queue date must be a valid YYYY-MM-DD date',
      },
    },
    status: {
      type: String,
      enum: ALL_QUEUE_STATUSES,
      default: QUEUE_STATUS.WAITING,
    },
    handledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    preferredStaffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    counterLabel: {
      type: String,
      trim: true,
      maxlength: [40, 'Counter label cannot exceed 40 characters'],
      default: '',
    },
    calledAt: { type: Date, default: null },
    servingAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    skippedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// DB-level guarantee: no duplicate token numbers per service per day
queueTokenSchema.index(
  { serviceId: 1, queueDate: 1, tokenNumber: 1 },
  { unique: true, name: 'uniq_token_number_per_service_day' }
);

// DB-level guarantee: max 1 active token per customer per service per day
queueTokenSchema.index(
  { customerId: 1, serviceId: 1, queueDate: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ACTIVE_QUEUE_STATUSES } },
    name: 'uniq_active_token_per_customer_service_day',
  }
);

// DB-level guarantee: 1 staff member can only actively Call or Serve 1 token at a time per day
queueTokenSchema.index(
  { handledBy: 1, queueDate: 1 },
  {
    unique: true,
    partialFilterExpression: {
      handledBy: { $type: 'objectId' },
      status: { $in: [QUEUE_STATUS.CALLED, QUEUE_STATUS.SERVING] },
    },
    name: 'uniq_active_token_per_staff_day',
  }
);

// Hot query index: FIFO ordering, Call Next, position count, live board
queueTokenSchema.index({
  serviceId: 1,
  queueDate: 1,
  status: 1,
  tokenNumber: 1,
});
queueTokenSchema.index({ handledBy: 1, queueDate: 1, status: 1 });
queueTokenSchema.index({ customerId: 1, createdAt: -1 });

const QueueToken = mongoose.model('QueueToken', queueTokenSchema);
export default QueueToken;
