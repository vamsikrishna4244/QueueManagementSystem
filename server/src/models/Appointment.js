import mongoose from 'mongoose';
import {
  ACTIVE_QUEUE_STATUSES,
  ALL_QUEUE_STATUSES,
  QUEUE_STATUS,
} from '../utils/constants.js';
import { isValidQueueDate } from '../utils/dateHelper.js';

const appointmentSchema = new mongoose.Schema(
  {
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Customer ID is required'],
    },
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: [true, 'Service ID is required'],
    },
    tokenId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'QueueToken',
      default: null,
    },
    appointmentDate: {
      type: String,
      required: [true, 'Appointment date is required'],
      validate: {
        validator: isValidQueueDate,
        message: 'Appointment date must be a valid YYYY-MM-DD date',
      },
    },
    timeSlot: {
      type: String,
      trim: true,
      maxlength: [20, 'Time slot cannot exceed 20 characters'],
      default: '',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [300, 'Notes cannot exceed 300 characters'],
      default: '',
    },
    preferredStaffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    assignedStaffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    status: {
      type: String,
      enum: ALL_QUEUE_STATUSES,
      default: QUEUE_STATUS.WAITING,
    },
    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    cancelReason: {
      type: String,
      trim: true,
      maxlength: [200, 'Cancel reason cannot exceed 200 characters'],
      default: '',
    },
    rating: {
      type: Number,
      min: [1, 'Rating must be between 1 and 5'],
      max: [5, 'Rating must be between 1 and 5'],
      default: null,
    },
    feedback: {
      type: String,
      trim: true,
      maxlength: [300, 'Feedback cannot exceed 300 characters'],
      default: '',
    },
    ratedAt: {
      type: Date,
      default: null,
    },
    bookedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    receptionRating: {
      type: Number,
      min: [1, 'Reception rating must be between 1 and 5'],
      max: [5, 'Reception rating must be between 1 and 5'],
      default: null,
    },
    receptionFeedback: {
      type: String,
      trim: true,
      maxlength: [300, 'Reception feedback cannot exceed 300 characters'],
      default: '',
    },
    receptionRatedAt: {
      type: Date,
      default: null,
    },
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

// DB-level guarantee: max 1 active booking per customer per service per day
appointmentSchema.index(
  { customerId: 1, serviceId: 1, appointmentDate: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ACTIVE_QUEUE_STATUSES } },
    name: 'uniq_active_appointment_per_customer_service_day',
  }
);
appointmentSchema.index({ customerId: 1, createdAt: -1 });
appointmentSchema.index({ serviceId: 1, appointmentDate: 1, status: 1 });
appointmentSchema.index({ appointmentDate: 1, status: 1 });
// DB-level guarantee: preferred staff cannot be double-booked at the same date & time slot
appointmentSchema.index(
  { preferredStaffId: 1, appointmentDate: 1, timeSlot: 1 },
  {
    unique: true,
    partialFilterExpression: {
      preferredStaffId: { $type: 'objectId' },
      timeSlot: { $gt: '' },
      status: { $in: ACTIVE_QUEUE_STATUSES },
    },
    name: 'uniq_preferred_staff_date_slot',
  }
);

const Appointment = mongoose.model('Appointment', appointmentSchema);
export default Appointment;
