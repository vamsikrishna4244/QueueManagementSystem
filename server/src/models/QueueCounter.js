import mongoose from 'mongoose';
import { isValidQueueDate } from '../utils/dateHelper.js';

const queueCounterSchema = new mongoose.Schema(
  {
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: [true, 'Service ID is required'],
    },
    queueDate: {
      type: String,
      required: [true, 'Queue date is required'],
      validate: {
        validator: isValidQueueDate,
        message: 'Queue date must be a valid YYYY-MM-DD date',
      },
    },
    seq: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

queueCounterSchema.index(
  { serviceId: 1, queueDate: 1 },
  { unique: true, name: 'uniq_counter_per_service_day' }
);

const QueueCounter = mongoose.model('QueueCounter', queueCounterSchema);
export default QueueCounter;
