import mongoose from 'mongoose';

const authorizedDeviceSchema = new mongoose.Schema(
  {
    label: {
      type: String,
      required: [true, 'Device label is required'],
      trim: true,
      maxlength: [80, 'Label cannot exceed 80 characters'],
    },
    // Only SHA-256 hashes are stored — never plaintext tokens or enrollment codes
    tokenHash: {
      type: String,
      default: null,
      select: false,
    },
    enrollCodeHash: {
      type: String,
      default: null,
      select: false,
    },
    enrollCodeExpiresAt: {
      type: Date,
      default: null,
    },
    boundAt: {
      type: Date,
      default: null,
    },
    lastUsedAt: {
      type: Date,
      default: null,
    },
    lastIp: {
      type: String,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    registeredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.tokenHash;
        delete ret.enrollCodeHash;
        delete ret.__v;
        return ret;
      },
    },
  }
);

authorizedDeviceSchema.index({ tokenHash: 1 }, { sparse: true });
authorizedDeviceSchema.index({ enrollCodeHash: 1 }, { sparse: true });

const AuthorizedDevice = mongoose.model('AuthorizedDevice', authorizedDeviceSchema);
export default AuthorizedDevice;
