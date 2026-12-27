import crypto from 'node:crypto';
import {
  AuthorizedDevice,
  CheckInRequest,
  Notification,
  StaffAttendance,
  StaffLeave,
  User,
} from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { ROLES } from '../utils/constants.js';
import { getTodayQueueDate } from '../utils/dateHelper.js';
import { getHolidayByDate } from '../utils/holidays.js';
import { logActivity } from '../utils/auditLogger.js';

const ENROLL_TTL_MS = 15 * 60 * 1000;

const hashSecret = (raw) =>
  crypto.createHash('sha256').update(String(raw || '')).digest('hex');

const normalizeIp = (req) => {
  const raw = req.ip || req.socket?.remoteAddress || '';
  return String(raw).replace(/^::ffff:/, '');
};

const isIpAllowedForDesk = (ip) => {
  const rawList = String(process.env.ALLOWED_DESK_IPS || '').trim();
  if (!rawList) return true;
  const allow = rawList.split(',').map((s) => s.trim()).filter(Boolean);
  if (allow.length === 0) return true;
  return allow.includes(ip);
};

const makeEnrollCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i += 1) {
    out += chars[bytes[i] % chars.length];
    if (i === 3) out += '-';
  }
  return `DESK-${out}`;
};

const findAuthorizedDeskDevice = async (req) => {
  const rawToken = String(req.headers['x-desk-device-token'] || '').trim();
  if (!rawToken) return null;
  const tokenHash = hashSecret(rawToken);
  return AuthorizedDevice.findOne({ tokenHash, isActive: true, boundAt: { $ne: null } });
};

/**
 * Admin creates a one-time 15-minute enrollment code for a Front Desk device.
 */
export const createDeskEnrollmentCode = asyncHandler(async (req, res) => {
  const label = String(req.body.label || '').trim();
  if (label.length < 2) {
    throw new ApiError(400, 'Device label must be at least 2 characters');
  }

  const enrollCode = makeEnrollCode();
  const enrollCodeExpiresAt = new Date(Date.now() + ENROLL_TTL_MS);

  const device = await AuthorizedDevice.create({
    label,
    enrollCodeHash: hashSecret(enrollCode),
    enrollCodeExpiresAt,
    registeredBy: req.user._id,
    isActive: true,
  });

  await logActivity({
    actor: req.user,
    action: 'device.enroll_code_created',
    targetType: 'AuthorizedDevice',
    targetId: device._id,
    summary: `Generated enrollment code for Front Desk device "${label}"`,
  });

  res.status(201).json({
    success: true,
    message: `Enrollment code created for "${label}". Enter it once on the Front Desk browser within 15 minutes.`,
    data: {
      device: device.toJSON(),
      enrollCode,
      expiresAt: enrollCodeExpiresAt.toISOString(),
    },
  });
});

/**
 * Admin lists all registered/pending/revoked Front Desk devices.
 */
export const listDeskDevices = asyncHandler(async (_req, res) => {
  const devices = await AuthorizedDevice.find()
    .sort({ createdAt: -1 })
    .populate('registeredBy', 'name')
    .lean();

  res.status(200).json({
    success: true,
    data: {
      devices,
      ipRestrictionActive: Boolean(String(process.env.ALLOWED_DESK_IPS || '').trim()),
    },
  });
});

/**
 * Admin revokes a Front Desk device instantly.
 */
export const revokeDeskDevice = asyncHandler(async (req, res) => {
  const device = await AuthorizedDevice.findByIdAndUpdate(
    req.params.id,
    {
      $set: {
        isActive: false,
        tokenHash: null,
        enrollCodeHash: null,
        enrollCodeExpiresAt: null,
      },
    },
    { new: true }
  );

  if (!device) {
    throw new ApiError(404, 'Device not found');
  }

  await logActivity({
    actor: req.user,
    action: 'device.revoked',
    targetType: 'AuthorizedDevice',
    targetId: device._id,
    summary: `Revoked Front Desk device "${device.label}"`,
  });

  res.status(200).json({
    success: true,
    message: `Device "${device.label}" has been revoked and can no longer send check-in requests.`,
    data: { device: device.toJSON() },
  });
});

/**
 * Exchanges a one-time enrollment code for a permanent 256-bit device token
 * bound to THIS specific Front Desk browser.
 */
export const bindDeskDevice = asyncHandler(async (req, res) => {
  const rawCode = String(req.body.enrollCode || '').trim().toUpperCase();
  if (!rawCode) {
    throw new ApiError(400, 'Enrollment code is required');
  }

  const ip = normalizeIp(req);
  if (!isIpAllowedForDesk(ip)) {
    throw new ApiError(403, `This IP (${ip}) is not in the allowed Front Desk network list.`);
  }

  const deviceToken = crypto.randomBytes(32).toString('hex');
  const now = new Date();

  const device = await AuthorizedDevice.findOneAndUpdate(
    {
      enrollCodeHash: hashSecret(rawCode),
      isActive: true,
      enrollCodeExpiresAt: { $gt: now },
      boundAt: null,
    },
    {
      $set: {
        tokenHash: hashSecret(deviceToken),
        enrollCodeHash: null,
        enrollCodeExpiresAt: null,
        boundAt: now,
        lastUsedAt: now,
        lastIp: ip,
      },
    },
    { new: true }
  );

  if (!device) {
    throw new ApiError(400, 'Invalid, expired, or already-used enrollment code.');
  }

  await logActivity({
    actor: req.user,
    action: 'device.bound',
    targetType: 'AuthorizedDevice',
    targetId: device._id,
    summary: `Bound Front Desk device "${device.label}" (IP: ${ip})`,
  });

  res.status(200).json({
    success: true,
    message: `This browser is now authorized as "${device.label}".`,
    data: {
      deviceToken,
      device: {
        _id: device._id,
        label: device.label,
        boundAt: device.boundAt,
      },
    },
  });
});

/**
 * Checks whether the current browser carries a valid, active Front Desk device token.
 */
export const getDeskDeviceStatus = asyncHandler(async (req, res) => {
  const ip = normalizeIp(req);
  const ipOk = isIpAllowedForDesk(ip);
  const device = ipOk ? await findAuthorizedDeskDevice(req) : null;

  res.status(200).json({
    success: true,
    data: {
      authorized: Boolean(device),
      ipAllowed: ipOk,
      device: device ? { _id: device._id, label: device.label, boundAt: device.boundAt } : null,
    },
  });
});

/**
 * Receptionist sends a check-in request for today — STRICTLY allowed from an authorized Front Desk device only!
 */
export const submitCheckInRequest = asyncHandler(async (req, res) => {
  const today = getTodayQueueDate();
  const ip = normalizeIp(req);
  const note = String(req.body.note || '').trim().slice(0, 150);

  if (!isIpAllowedForDesk(ip)) {
    await logActivity({
      actor: req.user,
      action: 'checkin.request_blocked_ip',
      targetType: 'User',
      targetId: req.user._id,
      summary: `Blocked check-in request from unauthorized IP ${ip}`,
    });
    throw new ApiError(
      403,
      'Check-in requests are only allowed from the Front Desk network.',
      { reason: 'IP_NOT_ALLOWED' }
    );
  }

  const device = await findAuthorizedDeskDevice(req);
  if (!device) {
    await logActivity({
      actor: req.user,
      action: 'checkin.request_blocked_device',
      targetType: 'User',
      targetId: req.user._id,
      summary: `Blocked check-in request from unauthorized device (IP: ${ip})`,
    });
    throw new ApiError(
      403,
      'This device is not authorized as a Front Desk computer. Send your check-in request only from the registered Front Desk device.',
      { reason: 'DEVICE_NOT_AUTHORIZED' }
    );
  }

  const holiday = getHolidayByDate(today);
  if (holiday) {
    throw new ApiError(409, `Today (${today}) is a public holiday (${holiday.name}). Check-in is locked.`);
  }

  const fullDayLeave = await StaffLeave.findOne({
    staffId: req.user._id,
    date: today,
    isFullDay: true,
    status: 'Active',
  }).lean();
  if (fullDayLeave) {
    throw new ApiError(409, `You are on full-day leave today (${today}). Cancel your leave before requesting check-in.`);
  }

  const existingAtt = await StaffAttendance.findOne({
    staffId: req.user._id,
    date: today,
    status: 'Present',
  }).lean();
  if (existingAtt) {
    throw new ApiError(409, `You are already checked in as Present for ${today}.`);
  }

  let request;
  try {
    request = await CheckInRequest.create({
      staffId: req.user._id,
      date: today,
      deviceId: device._id,
      deviceLabel: device.label,
      requestIp: ip,
      note,
      status: 'Pending',
    });
  } catch (err) {
    if (err.code === 11000) {
      throw new ApiError(409, `You already have a Pending or Approved check-in request for ${today}.`);
    }
    throw err;
  }

  await AuthorizedDevice.updateOne(
    { _id: device._id },
    { $set: { lastUsedAt: new Date(), lastIp: ip } }
  );

  // Notify all active admins
  const admins = await User.find({ role: ROLES.ADMIN, isActive: true }).select('_id').lean();
  await Promise.all(
    admins.map((adm) =>
      Notification.create({
        userId: adm._id,
        title: `Check-In Request: ${req.user.name}`,
        message: `${req.user.name} requested check-in for ${today} from "${device.label}". Review in Admin → Attendance.`,
        type: 'info',
      }).catch(() => {})
    )
  );

  await logActivity({
    actor: req.user,
    action: 'checkin.request_sent',
    targetType: 'CheckInRequest',
    targetId: request._id,
    summary: `${req.user.name} sent check-in request from "${device.label}"`,
  });

  res.status(201).json({
    success: true,
    message: `Check-in request sent from "${device.label}". Waiting for Admin approval.`,
    data: { request: request.toJSON() },
  });
});

/**
 * Receptionist views her own check-in request history and today's request status.
 */
export const listMyCheckInRequests = asyncHandler(async (req, res) => {
  const today = getTodayQueueDate();
  const requests = await CheckInRequest.find({ staffId: req.user._id })
    .sort({ createdAt: -1 })
    .limit(30)
    .populate('reviewedBy', 'name')
    .lean();

  res.status(200).json({
    success: true,
    data: {
      today,
      todayRequest: requests.find((r) => r.date === today) || null,
      requests,
    },
  });
});

/**
 * Admin views all check-in requests (filterable by status).
 */
export const listAllCheckInRequests = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;

  const requests = await CheckInRequest.find(filter)
    .sort({ status: -1, createdAt: -1 })
    .limit(50)
    .populate('staffId', 'name email role')
    .populate('reviewedBy', 'name')
    .lean();

  // Ensure Pending rows always appear first
  requests.sort((a, b) => {
    if (a.status === 'Pending' && b.status !== 'Pending') return -1;
    if (b.status === 'Pending' && a.status !== 'Pending') return 1;
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

  res.status(200).json({
    success: true,
    data: {
      pendingCount: requests.filter((r) => r.status === 'Pending').length,
      requests,
    },
  });
});

/**
 * Admin approves or rejects a pending receptionist check-in request atomically.
 */
export const reviewCheckInRequest = asyncHandler(async (req, res) => {
  const { decision, reviewNote = '' } = req.body;
  if (!['Approved', 'Rejected'].includes(decision)) {
    throw new ApiError(400, 'decision must be Approved or Rejected');
  }

  const existing = await CheckInRequest.findById(req.params.id).populate('staffId', 'name email');
  if (!existing) {
    throw new ApiError(404, 'Check-in request not found');
  }
  if (existing.status !== 'Pending') {
    throw new ApiError(409, `This request has already been ${existing.status.toLowerCase()}.`);
  }

  if (decision === 'Approved') {
    const holiday = getHolidayByDate(existing.date);
    if (holiday) {
      throw new ApiError(409, `${existing.date} is a public holiday (${holiday.name}). Cannot approve Present.`);
    }
    const fullLeave = await StaffLeave.findOne({
      staffId: existing.staffId._id,
      date: existing.date,
      isFullDay: true,
      status: 'Active',
    }).lean();
    if (fullLeave) {
      throw new ApiError(409, `${existing.staffId.name} is on full-day leave on ${existing.date}.`);
    }
  }

  const updated = await CheckInRequest.findOneAndUpdate(
    { _id: req.params.id, status: 'Pending' },
    {
      $set: {
        status: decision,
        reviewedBy: req.user._id,
        reviewedAt: new Date(),
        reviewNote: String(reviewNote || '').trim().slice(0, 150),
      },
    },
    { new: true }
  ).populate('staffId', 'name email');

  if (!updated) {
    throw new ApiError(409, 'This request was already reviewed.');
  }

  if (decision === 'Approved') {
    await StaffAttendance.findOneAndUpdate(
      { staffId: updated.staffId._id, date: updated.date },
      {
        $set: {
          status: 'Present',
          checkInAt: updated.createdAt,
          markedBy: req.user._id,
          notes: `Approved check-in from ${updated.deviceLabel || 'Front Desk'}${
            updated.note ? ` — ${updated.note}` : ''
          }`.slice(0, 150),
        },
      },
      { upsert: true, new: true }
    );
  }

  Notification.create({
    userId: updated.staffId._id,
    title: `Check-In Request ${decision} (${updated.date})`,
    message:
      decision === 'Approved'
        ? `Your check-in request from "${updated.deviceLabel}" was approved by ${req.user.name}.`
        : `Your check-in request for ${updated.date} was rejected by ${req.user.name}.${
            updated.reviewNote ? ` Reason: ${updated.reviewNote}` : ''
          }`,
    type: decision === 'Approved' ? 'success' : 'warning',
  }).catch(() => {});

  await logActivity({
    actor: req.user,
    action: decision === 'Approved' ? 'checkin.request_approved' : 'checkin.request_rejected',
    targetType: 'CheckInRequest',
    targetId: updated._id,
    summary: `${decision} check-in request for ${updated.staffId.name} on ${updated.date}`,
  });

  res.status(200).json({
    success: true,
    message: `Check-in request ${decision.toLowerCase()} for ${updated.staffId.name}.`,
    data: { request: updated.toJSON() },
  });
});
