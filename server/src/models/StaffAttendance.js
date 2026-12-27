import mongoose from 'mongoose';
import { isValidQueueDate } from '../utils/dateHelper.js';

const staffAttendanceSchema = new mongoose.Schema(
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
        message: 'Attendance date must be a valid YYYY-MM-DD date',
      },
    },
    status: {
      type: String,
      enum: ['Present', 'Absent', 'On Leave', 'Holiday'],
      default: 'Present',
    },
    checkInAt: {
      type: Date,
      default: null,
    },
    checkOutAt: {
      type: Date,
      default: null,
    },
    totalHours: {
      type: Number,
      default: 0,
      min: 0,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 150,
      default: '',
    },
    markedBy: {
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

staffAttendanceSchema.index(
  { staffId: 1, date: 1 },
  { unique: true, name: 'uniq_attendance_per_staff_day' }
);

const StaffAttendance = mongoose.model('StaffAttendance', staffAttendanceSchema);
export default StaffAttendance;
