import mongoose from 'mongoose';

const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const orgSettingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: 'default',
    },
    organizationName: {
      type: String,
      trim: true,
      maxlength: 80,
      default: 'QueuePilot Clinic',
    },
    annualLeaveQuota: {
      type: Number,
      min: [1, 'Annual leave quota must be at least 1'],
      max: [60, 'Annual leave quota cannot exceed 60'],
      default: 20,
    },
    workStartHour: {
      type: String,
      default: '09:00',
      match: [HHMM_REGEX, 'workStartHour must be HH:MM'],
    },
    workEndHour: {
      type: String,
      default: '18:00',
      match: [HHMM_REGEX, 'workEndHour must be HH:MM'],
    },
    defaultSlotMinutes: {
      type: Number,
      min: 10,
      max: 120,
      default: 30,
    },
    updatedBy: {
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

const OrgSetting = mongoose.model('OrgSetting', orgSettingSchema);
export default OrgSetting;
