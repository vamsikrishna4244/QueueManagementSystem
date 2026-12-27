import mongoose from 'mongoose';
import { isValidQueueDate } from '../utils/dateHelper.js';

const holidaySchema = new mongoose.Schema(
  {
    date: {
      type: String,
      required: [true, 'Holiday date is required'],
      unique: true,
      validate: {
        validator: isValidQueueDate,
        message: 'Holiday date must be a valid YYYY-MM-DD date',
      },
    },
    name: {
      type: String,
      required: [true, 'Holiday name is required'],
      trim: true,
      minlength: [2, 'Holiday name must be at least 2 characters'],
      maxlength: [80, 'Holiday name cannot exceed 80 characters'],
    },
    type: {
      type: String,
      enum: ['Public Holiday', 'National Holiday', 'Festival Holiday', 'Organization Holiday'],
      default: 'Public Holiday',
    },
    createdBy: {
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

const Holiday = mongoose.model('Holiday', holidaySchema);
export default Holiday;
