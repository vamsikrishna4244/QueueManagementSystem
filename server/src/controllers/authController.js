import crypto from 'node:crypto';
import { User } from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { signToken } from '../utils/jwt.js';
import { ROLES } from '../utils/constants.js';

export const register = asyncHandler(async (req, res) => {
  const { name, email, password, phone = '' } = req.body;

  const existing = await User.findOne({ email });
  if (existing) {
    throw new ApiError(409, 'An account with this email already exists');
  }

  // Always force role = customer on public registration (prevents privilege escalation)
  const user = await User.create({
    name,
    email,
    password,
    phone,
    role: ROLES.CUSTOMER,
  });

  const token = signToken(user);

  res.status(201).json({
    success: true,
    message: 'Account registered successfully',
    data: {
      token,
      user: user.toJSON(),
    },
  });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email })
    .select('+password')
    .populate('assignedServices', 'name code isActive');

  if (!user) {
    throw new ApiError(401, 'Invalid email or password');
  }

  if (!user.isActive) {
    throw new ApiError(403, 'Your account has been deactivated. Contact admin.');
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    throw new ApiError(401, 'Invalid email or password');
  }

  const token = signToken(user);

  res.status(200).json({
    success: true,
    message: 'Logged in successfully',
    data: {
      token,
      user: user.toJSON(),
    },
  });
});

export const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).populate(
    'assignedServices',
    'name code isActive'
  );

  res.status(200).json({
    success: true,
    data: { user: user.toJSON() },
  });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const updates = {};
  if (req.body.name !== undefined) updates.name = req.body.name;
  if (req.body.phone !== undefined) updates.phone = req.body.phone;

  if (Object.keys(updates).length === 0) {
    throw new ApiError(400, 'No valid profile fields provided to update');
  }

  const user = await User.findByIdAndUpdate(
    req.user._id,
    { $set: updates },
    { new: true, runValidators: true }
  ).populate('assignedServices', 'name code isActive');

  res.status(200).json({
    success: true,
    message: 'Profile updated successfully',
    data: { user: user.toJSON() },
  });
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  if (currentPassword === newPassword) {
    throw new ApiError(400, 'New password must be different from your current password');
  }

  const user = await User.findById(req.user._id).select('+password');
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  const isMatch = await user.comparePassword(currentPassword);
  if (!isMatch) {
    throw new ApiError(401, 'Current password is incorrect');
  }

  user.password = newPassword;
  await user.save();

  res.status(200).json({
    success: true,
    message: 'Password changed successfully',
  });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ email, isActive: true }).select(
    '+passwordResetTokenHash +passwordResetExpiresAt'
  );

  // Generic response prevents email enumeration attacks
  const genericMessage =
    'If an active account exists for that email, a password reset link has been generated (valid for 15 minutes).';

  if (!user) {
    return res.status(200).json({
      success: true,
      message: genericMessage,
    });
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  user.passwordResetTokenHash = tokenHash;
  user.passwordResetExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await user.save({ validateBeforeSave: false });

  const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
  const resetLink = `${clientUrl}/reset-password?token=${rawToken}`;

  const isDev = process.env.NODE_ENV !== 'production';
  if (isDev) {
    console.log(`[Dev Password Reset] ${email} -> ${resetLink}`);
  }

  return res.status(200).json({
    success: true,
    message: genericMessage,
    // Never expose reset token in production (production sends via email provider)
    ...(isDev ? { data: { devResetToken: rawToken, devResetLink: resetLink } } : {}),
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { token, newPassword } = req.body;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() },
    isActive: true,
  }).select('+password +passwordResetTokenHash +passwordResetExpiresAt');

  if (!user) {
    throw new ApiError(400, 'Reset token is invalid or has expired. Please request a new one.');
  }

  user.password = newPassword;
  user.passwordResetTokenHash = null;
  user.passwordResetExpiresAt = null;
  await user.save();

  res.status(200).json({
    success: true,
    message: 'Password reset successfully. You can now sign in with your new password.',
  });
});

export const logout = asyncHandler(async (_req, res) => {
  // Stateless JWT: client clears stored token; endpoint confirms logout cleanly
  res.status(200).json({
    success: true,
    message: 'Logged out successfully',
  });
});
