import mongoose from 'mongoose';

const serviceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Service name is required'],
      unique: true,
      trim: true,
      minlength: [2, 'Service name must be at least 2 characters'],
      maxlength: [80, 'Service name cannot exceed 80 characters'],
    },
    code: {
      type: String,
      required: [true, 'Service code is required'],
      unique: true,
      uppercase: true,
      trim: true,
      match: [/^[A-Z0-9]{2,5}$/, 'Code must be 2–5 letters or digits'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [300, 'Description cannot exceed 300 characters'],
      default: '',
    },
    avgDurationMinutes: {
      type: Number,
      required: [true, 'Average duration is required'],
      min: [1, 'Duration must be at least 1 minute'],
      max: [240, 'Duration cannot exceed 240 minutes'],
      default: 15,
    },
    dailyCapacity: {
      type: Number,
      required: [true, 'Daily capacity is required'],
      min: [1, 'Daily capacity must be at least 1'],
      max: [2000, 'Daily capacity cannot exceed 2000'],
      default: 100,
    },
    isActive: {
      type: Boolean,
      default: true,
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

serviceSchema.index({ isActive: 1 });

const Service = mongoose.model('Service', serviceSchema);
export default Service;
