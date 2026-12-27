import mongoose from 'mongoose';
import { isValidQueueDate } from '../utils/dateHelper.js';

const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const staffLeaveSchema = new mongoose.Schema(
  {
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Staff ID is required'],
    },
    date: {
      type: String,
      required: [true, 'Leave date is required'],
      validate: {
        validator: isValidQueueDate,
        message: 'Leave date must be a valid YYYY-MM-DD date',
      },
    },
    isFullDay: {
      type: Boolean,
      default: true,
    },
    startTime: {
      type: String,
      default: '',
      validate: {
        validator: function (v) {
          if (this.isFullDay) return true;
          return HHMM_REGEX.test(String(v || ''));
        },
        message: 'startTime must be HH:MM for partial-day leave',
      },
    },
    endTime: {
      type: String,
      default: '',
      validate: {
        validator: function (v) {
          if (this.isFullDay) return true;
          return HHMM_REGEX.test(String(v || ''));
        },
        message: 'endTime must be HH:MM for partial-day leave',
      },
    },
    reason: {
      type: String,
      trim: true,
      maxlength: [200, 'Reason cannot exceed 200 characters'],
      default: '',
    },
    status: {
      type: String,
      enum: ['Active', 'Cancelled'],
      default: 'Active',
    },
    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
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

staffLeaveSchema.index({ staffId: 1, date: 1, status: 1 });
staffLeaveSchema.index({ date: 1, status: 1 });
staffLeaveSchema.index(
  { staffId: 1, date: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'Active', isFullDay: true },
    name: 'uniq_active_full_day_leave_per_staff_date',
  }
);

const StaffLeave = mongoose.model('StaffLeave', staffLeaveSchema);
export default StaffLeave;
