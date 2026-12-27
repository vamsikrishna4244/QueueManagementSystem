import mongoose from 'mongoose';
import { isValidQueueMonth } from '../utils/dateHelper.js';

const staffSalarySchema = new mongoose.Schema(
  {
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Staff ID is required'],
    },
    month: {
      type: String,
      required: [true, 'Salary month is required'],
      validate: {
        validator: isValidQueueMonth,
        message: 'month must be a valid YYYY-MM month (01-12)',
      },
    },
    baseSalary: {
      type: Number,
      required: [true, 'Base salary is required'],
      min: [0, 'Base salary cannot be negative'],
    },
    bonus: {
      type: Number,
      default: 0,
      min: [0, 'Bonus cannot be negative'],
    },
    deductions: {
      type: Number,
      default: 0,
      min: [0, 'Deductions cannot be negative'],
    },
    netSalary: {
      type: Number,
      required: true,
      min: [0, 'Net salary cannot be negative'],
    },
    status: {
      type: String,
      enum: ['Pending', 'Credited'],
      default: 'Pending',
    },
    creditedAt: {
      type: Date,
      default: null,
    },
    transactionRef: {
      type: String,
      trim: true,
      maxlength: 60,
      default: '',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    processedBy: {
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

staffSalarySchema.index(
  { staffId: 1, month: 1 },
  { unique: true, name: 'uniq_salary_per_staff_month' }
);

const StaffSalary = mongoose.model('StaffSalary', staffSalarySchema);
export default StaffSalary;
