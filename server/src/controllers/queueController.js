import mongoose from 'mongoose';
import { Appointment, Notification, OrgSetting, QueueToken, Service } from '../models/index.js';
import {
  callNextTokenAtomic,
  getCustomerActiveTokens,
  getPublicDisplayBoard,
  getServiceLiveBoard,
  getStaffDailyStats,
  getStaffServiceQueue,
  reannounceCalledToken,
  recallSkippedToken,
  releaseTokenToQueue,
  transitionTokenStatus,
} from '../services/queueService.js';
import asyncHandler from '../utils/asyncHandler.js';
import { QUEUE_STATUS, ROLES } from '../utils/constants.js';
import {
  addDaysToDateKey,
  getTodayQueueDate,
  isValidQueueDate,
  isValidQueueMonth,
} from '../utils/dateHelper.js';
import ApiError from '../utils/ApiError.js';
import { emitQueueUpdated, emitTokenCalled } from '../sockets/socketServer.js';
import { logActivity } from '../utils/auditLogger.js';

export const myActiveTokens = asyncHandler(async (req, res) => {
  const tokens = await getCustomerActiveTokens(req.user._id);
  res.status(200).json({
    success: true,
    data: { tokens },
  });
});

export const serviceLiveBoard = asyncHandler(async (req, res) => {
  const queueDate = req.query.date || getTodayQueueDate();
  const board = await getServiceLiveBoard({
    serviceId: req.params.serviceId,
    queueDate,
    viewer: req.user,
  });

  res.status(200).json({
    success: true,
    data: board,
  });
});

export const staffAssignedServices = asyncHandler(async (req, res) => {
  const queueDate = req.query.date || getTodayQueueDate();
  const assignedIds = req.user.assignedServices || [];

  if (assignedIds.length === 0) {
    return res.status(200).json({
      success: true,
      data: { queueDate, services: [] },
    });
  }

  const [services, statsRows] = await Promise.all([
    Service.find({ _id: { $in: assignedIds } }).sort({ name: 1 }).lean(),
    QueueToken.aggregate([
      {
        $match: {
          serviceId: {
            $in: assignedIds.map((id) => new mongoose.Types.ObjectId(id)),
          },
          queueDate,
        },
      },
      {
        $group: {
          _id: { serviceId: '$serviceId', status: '$status' },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const countsByService = new Map();
  for (const row of statsRows) {
    const key = String(row._id.serviceId);
    if (!countsByService.has(key)) {
      countsByService.set(key, {
        Waiting: 0,
        Called: 0,
        Serving: 0,
        Completed: 0,
        Skipped: 0,
        Cancelled: 0,
      });
    }
    countsByService.get(key)[row._id.status] = row.count;
  }

  const data = services.map((service) => ({
    ...service,
    counts: countsByService.get(String(service._id)) || {
      Waiting: 0,
      Called: 0,
      Serving: 0,
      Completed: 0,
      Skipped: 0,
      Cancelled: 0,
    },
  }));

  return res.status(200).json({
    success: true,
    data: { queueDate, services: data },
  });
});

export const staffServiceQueue = asyncHandler(async (req, res) => {
  const queueDate = req.query.date || getTodayQueueDate();
  const data = await getStaffServiceQueue({
    serviceId: req.params.serviceId,
    queueDate,
    viewer: req.user,
  });

  res.status(200).json({
    success: true,
    data,
  });
});

export const staffHandledReport = asyncHandler(async (req, res) => {
  const period = ['weekly', 'monthly', 'custom'].includes(req.query.period)
    ? req.query.period
    : 'monthly';
  const today = getTodayQueueDate();
  let startDate;
  let endDate;

  if (period === 'custom') {
    if (!req.query.startDate || !req.query.endDate) {
      throw new ApiError(400, 'startDate and endDate are required for custom range');
    }
    if (!isValidQueueDate(req.query.startDate) || !isValidQueueDate(req.query.endDate)) {
      throw new ApiError(400, 'startDate and endDate must be valid YYYY-MM-DD dates');
    }
    if (req.query.startDate > req.query.endDate) {
      throw new ApiError(400, 'startDate cannot be after endDate');
    }
    const diffDays =
      Math.floor(
        (new Date(`${req.query.endDate}T00:00:00Z`) -
          new Date(`${req.query.startDate}T00:00:00Z`)) /
          86400000
      ) + 1;
    if (diffDays > 366) {
      throw new ApiError(400, 'Custom date range cannot exceed 366 days');
    }
    startDate = req.query.startDate;
    endDate = req.query.endDate;
  } else if (period === 'weekly') {
    endDate = req.query.endDate || today;
    if (!isValidQueueDate(endDate)) {
      throw new ApiError(400, 'endDate must be a valid YYYY-MM-DD date');
    }
    startDate = addDaysToDateKey(endDate, -6);
  } else {
    if (req.query.month && !isValidQueueMonth(req.query.month)) {
      throw new ApiError(400, 'month must be a valid YYYY-MM month (01-12)');
    }
    const month = req.query.month || today.slice(0, 7);
    const [y, m] = month.split('-').map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    startDate = `${month}-01`;
    endDate = `${month}-${String(lastDay).padStart(2, '0')}`;
  }

  const tokens = await QueueToken.find({
    handledBy: req.user._id,
    queueDate: { $gte: startDate, $lte: endDate },
  })
    .sort({ queueDate: -1, tokenNumber: 1 })
    .populate('serviceId', 'name code')
    .populate('customerId', 'name email phone')
    .populate('appointmentId', 'timeSlot rating feedback')
    .lean();

  let completed = 0;
  let skipped = 0;
  let totalDur = 0;
  let durCount = 0;

  const rows = tokens.map((t) => {
    if (t.status === QUEUE_STATUS.COMPLETED) completed += 1;
    if (t.status === QUEUE_STATUS.SKIPPED) skipped += 1;
    let durationMinutes = null;
    if (t.servingAt && t.completedAt) {
      const diff = (new Date(t.completedAt) - new Date(t.servingAt)) / 60000;
      if (diff >= 0) {
        durationMinutes = Math.round(diff * 10) / 10;
        totalDur += diff;
        durCount += 1;
      }
    }
    return {
      _id: t._id,
      queueDate: t.queueDate,
      displayCode: t.displayCode,
      serviceName: t.serviceId?.name || '—',
      serviceCode: t.serviceId?.code || '',
      customerName: t.customerId?.name || '—',
      customerContact: t.customerId?.phone || t.customerId?.email || '—',
      counterLabel: t.counterLabel || '—',
      status: t.status,
      calledAt: t.calledAt,
      servingAt: t.servingAt,
      finishedAt: t.completedAt || t.skippedAt || null,
      durationMinutes,
      rating: t.appointmentId?.rating ?? null,
    };
  });

  res.status(200).json({
    success: true,
    data: {
      period,
      startDate,
      endDate,
      summary: {
        totalHandled: rows.length,
        completed,
        skipped,
        avgServiceMinutes: durCount ? Math.round((totalDur / durCount) * 10) / 10 : 0,
      },
      rows,
    },
  });
});

export const staffDailyStats = asyncHandler(async (req, res) => {
  const queueDate = req.query.date || getTodayQueueDate();
  const stats = await getStaffDailyStats({
    staff: req.user,
    queueDate,
  });

  res.status(200).json({
    success: true,
    data: stats,
  });
});

export const callNext = asyncHandler(async (req, res) => {
  const queueDate = req.body?.queueDate || req.query.date || getTodayQueueDate();
  if (!isValidQueueDate(queueDate)) {
    throw new ApiError(400, 'queueDate must be a valid YYYY-MM-DD date');
  }
  const counterLabel = req.body?.counterLabel || '';
  const token = await callNextTokenAtomic({
    serviceId: req.params.serviceId,
    queueDate,
    staff: req.user,
    counterLabel,
  });

  emitQueueUpdated({
    serviceId: req.params.serviceId,
    queueDate: token.queueDate,
    action: 'called',
    displayCode: token.displayCode,
    status: token.status,
  });

  emitTokenCalled({
    customerId: token.customerId?._id || token.customerId,
    serviceId: req.params.serviceId,
    serviceName: token.serviceId?.name,
    queueDate: token.queueDate,
    displayCode: token.displayCode,
    counterLabel: token.counterLabel || '',
  });

  Notification.create({
    userId: token.customerId?._id || token.customerId,
    title: `Token ${token.displayCode} Called!`,
    message: `Please proceed to ${token.counterLabel || `the ${token.serviceId?.name || 'service'} counter`}.`,
    type: 'called',
  }).catch(() => {});

  res.status(200).json({
    success: true,
    message: `Called token ${token.displayCode}`,
    data: { token },
  });
});

export const startServing = asyncHandler(async (req, res) => {
  const token = await transitionTokenStatus({
    tokenId: req.params.tokenId,
    targetStatus: QUEUE_STATUS.SERVING,
    staff: req.user,
  });

  emitQueueUpdated({
    serviceId: token.serviceId?._id || token.serviceId,
    queueDate: token.queueDate,
    action: 'serving',
    displayCode: token.displayCode,
    status: token.status,
  });

  res.status(200).json({
    success: true,
    message: `Now serving ${token.displayCode}`,
    data: { token },
  });
});

export const completeToken = asyncHandler(async (req, res) => {
  const token = await transitionTokenStatus({
    tokenId: req.params.tokenId,
    targetStatus: QUEUE_STATUS.COMPLETED,
    staff: req.user,
  });

  emitQueueUpdated({
    serviceId: token.serviceId?._id || token.serviceId,
    queueDate: token.queueDate,
    action: 'completed',
    displayCode: token.displayCode,
    status: token.status,
  });

  res.status(200).json({
    success: true,
    message: `Completed token ${token.displayCode}`,
    data: { token },
  });
});

export const publicDisplayBoard = asyncHandler(async (req, res) => {
  const queueDate = req.query.date || getTodayQueueDate();
  const [data, setting] = await Promise.all([
    getPublicDisplayBoard(queueDate),
    OrgSetting.findOne({ key: 'default' }).select('organizationName').lean(),
  ]);
  res.status(200).json({
    success: true,
    data: {
      ...data,
      organizationName: setting?.organizationName || 'QueuePilot',
    },
  });
});

export const myRatings = asyncHandler(async (req, res) => {
  const isReception = req.user.role === ROLES.RECEPTIONIST;
  const userId = new mongoose.Types.ObjectId(req.user._id);

  let reviews = [];
  let walkInsTotal = 0;
  let completed = 0;

  if (isReception) {
    const [rawReviews, wAgg] = await Promise.all([
      Appointment.find({ bookedBy: userId, receptionRating: { $ne: null } })
        .sort({ receptionRatedAt: -1, updatedAt: -1 })
        .limit(200)
        .populate('customerId', 'name')
        .populate('serviceId', 'name code')
        .populate('tokenId', 'displayCode')
        .lean(),
      Appointment.aggregate([
        { $match: { bookedBy: userId } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);
    for (const row of wAgg) {
      walkInsTotal += row.count;
      if (row._id === QUEUE_STATUS.COMPLETED) completed = row.count;
    }
    reviews = rawReviews.map((a) => ({
      _id: a._id,
      rating: a.receptionRating,
      feedback: a.receptionFeedback || '',
      ratedAt: a.receptionRatedAt || a.updatedAt,
      appointmentDate: a.appointmentDate,
      displayCode: a.tokenId?.displayCode || '—',
      serviceName: a.serviceId?.name || 'Service',
      customerName: a.customerId?.name || 'Customer',
    }));
  } else {
    const [rawReviews, compCount] = await Promise.all([
      Appointment.find({ rating: { $ne: null } })
        .sort({ ratedAt: -1, updatedAt: -1 })
        .populate('customerId', 'name')
        .populate('serviceId', 'name code')
        .populate('tokenId', 'displayCode handledBy counterLabel')
        .lean(),
      QueueToken.countDocuments({ handledBy: userId, status: QUEUE_STATUS.COMPLETED }),
    ]);
    completed = compCount;
    reviews = rawReviews
      .filter((a) => String(a.tokenId?.handledBy || '') === String(userId))
      .slice(0, 200)
      .map((a) => ({
        _id: a._id,
        rating: a.rating,
        feedback: a.feedback || '',
        ratedAt: a.ratedAt || a.updatedAt,
        appointmentDate: a.appointmentDate,
        displayCode: a.tokenId?.displayCode || '—',
        serviceName: a.serviceId?.name || 'Service',
        counterLabel: a.tokenId?.counterLabel || '',
        customerName: a.customerId?.name || 'Customer',
      }));
  }

  const stars = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let sum = 0;
  for (const r of reviews) {
    if (stars[r.rating] !== undefined) stars[r.rating] += 1;
    sum += r.rating;
  }

  res.status(200).json({
    success: true,
    data: {
      summary: {
        avgRating: reviews.length ? Math.round((sum / reviews.length) * 10) / 10 : 0,
        ratingCount: reviews.length,
        stars,
        walkInsTotal,
        completed,
      },
      reviews,
    },
  });
});

export const recallToken = asyncHandler(async (req, res) => {
  const token = await recallSkippedToken({
    tokenId: req.params.tokenId,
    staff: req.user,
  });

  emitQueueUpdated({
    serviceId: token.serviceId?._id || token.serviceId,
    queueDate: token.queueDate,
    action: 'requeued',
    displayCode: token.displayCode,
    status: token.status,
  });

  await logActivity({
    actor: req.user,
    action: 'token.recalled',
    targetType: 'QueueToken',
    targetId: token._id,
    summary: `Recalled skipped token ${token.displayCode} back to Waiting`,
  });

  res.status(200).json({
    success: true,
    message: `Recalled token ${token.displayCode} back to Waiting queue`,
    data: { token },
  });
});

export const reannounceToken = asyncHandler(async (req, res) => {
  const token = await reannounceCalledToken({
    tokenId: req.params.tokenId,
    staff: req.user,
  });

  emitTokenCalled({
    customerId: token.customerId?._id || token.customerId,
    serviceId: token.serviceId?._id || token.serviceId,
    serviceName: token.serviceId?.name,
    queueDate: token.queueDate,
    displayCode: token.displayCode,
    counterLabel: token.counterLabel || '',
  });

  Notification.create({
    userId: token.customerId?._id || token.customerId,
    title: `Reminder: Token ${token.displayCode} Called!`,
    message: `Please proceed to ${token.counterLabel || `the ${token.serviceId?.name || 'service'} counter`} now.`,
    type: 'called',
  }).catch(() => {});

  res.status(200).json({
    success: true,
    message: `Re-announced token ${token.displayCode}`,
    data: { token },
  });
});

export const releaseToken = asyncHandler(async (req, res) => {
  const reason = String(req.body?.reason || '').trim().slice(0, 160);
  const token = await releaseTokenToQueue({
    tokenId: req.params.tokenId,
    actor: req.user,
  });

  emitQueueUpdated({
    serviceId: token.serviceId?._id || token.serviceId,
    queueDate: token.queueDate,
    action: 'released',
    displayCode: token.displayCode,
    status: token.status,
  });

  Notification.create({
    userId: token.customerId?._id || token.customerId,
    title: `Token ${token.displayCode} Returned to Queue`,
    message: `A staff handover is in progress for ${token.serviceId?.name || 'your service'}. You remain prioritized in the Waiting queue.`,
    type: 'info',
  }).catch(() => {});

  await logActivity({
    actor: req.user,
    action: 'token.released',
    targetType: 'QueueToken',
    targetId: token._id,
    summary: `Released ${token.displayCode} back to Waiting${reason ? ` (${reason})` : ''}`,
  });

  res.status(200).json({
    success: true,
    message: `Released token ${token.displayCode} back to the Waiting queue`,
    data: { token },
  });
});

export const skipToken = asyncHandler(async (req, res) => {
  const token = await transitionTokenStatus({
    tokenId: req.params.tokenId,
    targetStatus: QUEUE_STATUS.SKIPPED,
    staff: req.user,
  });

  emitQueueUpdated({
    serviceId: token.serviceId?._id || token.serviceId,
    queueDate: token.queueDate,
    action: 'skipped',
    displayCode: token.displayCode,
    status: token.status,
  });

  res.status(200).json({
    success: true,
    message: `Skipped token ${token.displayCode}`,
    data: { token },
  });
});
