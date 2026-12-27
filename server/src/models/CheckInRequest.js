import mongoose from 'mongoose';
import { isValidQueueDate } from '../utils/dateHelper.js';

const checkInRequestSchema = new mongoose.Schema(
  {
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    date: {
      type: String,
      required: true,
      validate: {
        validator: isValidQueueDate,
        message: 'date must be a valid YYYY-MM-DD date',
      },
    },
    deviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AuthorizedDevice',
      required: true,
    },
    deviceLabel: {
      type: String,
      default: '',
    },
    requestIp: {
      type: String,
      default: '',
    },
    note: {
      type: String,
      trim: true,
      maxlength: 150,
      default: '',
    },
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected'],
      default: 'Pending',
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewNote: {
      type: String,
      trim: true,
      maxlength: 150,
      default: '',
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

checkInRequestSchema.index(
  { staffId: 1, date: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['Pending', 'Approved'] } },
    name: 'uniq_active_checkin_request_per_day',
  }
);
checkInRequestSchema.index({ status: 1, date: -1 });

const CheckInRequest = mongoose.model('CheckInRequest', checkInRequestSchema);
export default CheckInRequest;
