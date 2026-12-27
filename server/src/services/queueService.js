import mongoose from 'mongoose';
import { Appointment, QueueToken, Service, StaffLeave } from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import { isStaffAssignedToService } from '../middleware/auth.js';
import {
  ACTIVE_QUEUE_STATUSES,
  ALLOWED_TRANSITIONS,
  QUEUE_STATUS,
  ROLES,
} from '../utils/constants.js';
import { formatSlotLabel, getTodayQueueDate } from '../utils/dateHelper.js';
import { getHolidayByDate } from '../utils/holidays.js';

export const getCustomerActiveTokens = async (customerId) => {
  const today = getTodayQueueDate();
  const activeTokens = await QueueToken.find({
    customerId,
    queueDate: { $gte: today },
    status: { $in: ACTIVE_QUEUE_STATUSES },
  })
    .sort({ queueDate: 1, tokenNumber: 1 })
    .populate('serviceId', 'name code avgDurationMinutes isActive')
    .populate('appointmentId', 'appointmentDate timeSlot notes status')
    .populate('handledBy', 'name')
    .populate('preferredStaffId', 'name')
    .lean();

  const enriched = await Promise.all(
    activeTokens.map(async (token) => {
      const serviceId = token.serviceId?._id || token.serviceId;
      const avgMinutes = token.serviceId?.avgDurationMinutes || 15;

      const [waitingAhead, currentlyServingDoc, totalWaiting] =
        await Promise.all([
          token.status === QUEUE_STATUS.WAITING
            ? QueueToken.countDocuments({
                serviceId,
                queueDate: token.queueDate,
                status: QUEUE_STATUS.WAITING,
                tokenNumber: { $lt: token.tokenNumber },
              })
            : Promise.resolve(0),
          QueueToken.findOne({
            serviceId,
            queueDate: token.queueDate,
            status: QUEUE_STATUS.SERVING,
          })
            .sort({ servingAt: -1 })
            .select('displayCode tokenNumber')
            .lean(),
          QueueToken.countDocuments({
            serviceId,
            queueDate: token.queueDate,
            status: QUEUE_STATUS.WAITING,
          }),
        ]);

      return {
        ...token,
        queuePosition:
          token.status === QUEUE_STATUS.WAITING ? waitingAhead + 1 : 0,
        waitingAhead,
        totalWaiting,
        currentlyServing: currentlyServingDoc?.displayCode || null,
        estimatedWaitMinutes:
          token.status === QUEUE_STATUS.WAITING ? waitingAhead * avgMinutes : 0,
      };
    })
  );

  return enriched;
};

export const getServiceLiveBoard = async ({ serviceId, queueDate, viewer }) => {
  const service = await Service.findById(serviceId).lean();
  if (!service) {
    throw new ApiError(404, 'Service not found');
  }

  const isPrivileged =
    viewer.role === ROLES.ADMIN ||
    (viewer.role === ROLES.STAFF && isStaffAssignedToService(viewer, serviceId));

  if (viewer.role === ROLES.STAFF && !isPrivileged) {
    throw new ApiError(403, 'You are not assigned to this service');
  }

  if (viewer.role === ROLES.CUSTOMER && !service.isActive) {
    throw new ApiError(404, 'Service not found');
  }

  const activeQuery = QueueToken.find({
    serviceId,
    queueDate,
    status: { $in: ACTIVE_QUEUE_STATUSES },
  }).sort({ tokenNumber: 1 });

  if (isPrivileged) {
    activeQuery
      .populate('customerId', 'name email phone')
      .populate('preferredStaffId', 'name')
      .populate('appointmentId', 'timeSlot notes');
  } else {
    activeQuery.populate('appointmentId', 'timeSlot');
  }

  const [activeTokens, countsRows] = await Promise.all([
    activeQuery.lean(),
    QueueToken.aggregate([
      {
        $match: {
          serviceId: new mongoose.Types.ObjectId(serviceId),
          queueDate,
        },
      },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ]);

  const counts = {
    Waiting: 0,
    Called: 0,
    Serving: 0,
    Completed: 0,
    Skipped: 0,
    Cancelled: 0,
  };
  for (const row of countsRows) {
    counts[row._id] = row.count;
  }

  const serving = activeTokens.filter((t) => t.status === QUEUE_STATUS.SERVING);
  const called = activeTokens.filter((t) => t.status === QUEUE_STATUS.CALLED);
  const waiting = activeTokens.filter((t) => t.status === QUEUE_STATUS.WAITING);

  const summary = {
    service: {
      _id: service._id,
      name: service.name,
      code: service.code,
      avgDurationMinutes: service.avgDurationMinutes,
      dailyCapacity: service.dailyCapacity,
      isActive: service.isActive,
    },
    queueDate,
    counts,
    currentlyServing: serving[0]?.displayCode || null,
    estimatedWaitMinutes: counts.Waiting * service.avgDurationMinutes,
  };

  if (isPrivileged) {
    return {
      ...summary,
      serving,
      called,
      waiting,
    };
  }

  // Anonymized view for customers — never expose other customers' personal data
  const myToken = activeTokens.find(
    (t) => String(t.customerId) === String(viewer._id)
  );
  const waitingAhead =
    myToken && myToken.status === QUEUE_STATUS.WAITING
      ? waiting.filter((t) => t.tokenNumber < myToken.tokenNumber).length
      : 0;

  return {
    ...summary,
    servingCodes: serving.map((t) => t.displayCode),
    calledCodes: called.map((t) => t.displayCode),
    myToken: myToken
      ? {
          _id: myToken._id,
          displayCode: myToken.displayCode,
          tokenNumber: myToken.tokenNumber,
          status: myToken.status,
          queuePosition:
            myToken.status === QUEUE_STATUS.WAITING ? waitingAhead + 1 : 0,
          estimatedWaitMinutes:
            myToken.status === QUEUE_STATUS.WAITING
              ? waitingAhead * service.avgDurationMinutes
              : 0,
        }
      : null,
  };
};

export const getStaffServiceQueue = async ({ serviceId, queueDate, viewer }) => {
  const board = await getServiceLiveBoard({ serviceId, queueDate, viewer });

  const history = await QueueToken.find({
    serviceId,
    queueDate,
    status: { $in: [QUEUE_STATUS.COMPLETED, QUEUE_STATUS.SKIPPED] },
  })
    .sort({ updatedAt: -1 })
    .limit(100)
    .populate('customerId', 'name email phone')
    .populate('handledBy', 'name')
    .populate('appointmentId', 'timeSlot notes rating feedback')
    .lean();

  const [currentStaffToken, myLeavesOnDate] =
    viewer.role === ROLES.STAFF
      ? await Promise.all([
          QueueToken.findOne({
            handledBy: viewer._id,
            queueDate,
            status: { $in: [QUEUE_STATUS.CALLED, QUEUE_STATUS.SERVING] },
          })
            .select('displayCode status serviceId counterLabel')
            .populate('serviceId', 'name code')
            .lean(),
          StaffLeave.find({
            staffId: viewer._id,
            date: queueDate,
            status: 'Active',
          })
            .sort({ startTime: 1 })
            .lean(),
        ])
      : [null, []];

  const myLeavesToday = myLeavesOnDate.map((lv) => ({
    _id: lv._id,
    isFullDay: lv.isFullDay,
    startTime: lv.startTime,
    endTime: lv.endTime,
    reason: lv.reason || '',
    windowLabel: lv.isFullDay
      ? 'Full day'
      : `${formatSlotLabel(lv.startTime)} – ${formatSlotLabel(lv.endTime)}`,
  }));

  return {
    ...board,
    history,
    currentStaffToken,
    myLeavesToday,
  };
};

export const callNextTokenAtomic = async ({
  serviceId,
  queueDate,
  staff,
  counterLabel = '',
}) => {
  if (!isStaffAssignedToService(staff, serviceId)) {
    throw new ApiError(403, 'You are not assigned to this service');
  }

  const today = getTodayQueueDate();
  if (queueDate > today) {
    throw new ApiError(400, 'Cannot call tokens for a future date');
  }

  const holiday = getHolidayByDate(queueDate);
  if (holiday) {
    throw new ApiError(
      409,
      `Cannot call tokens on holiday ${queueDate} (${holiday.name})`
    );
  }

  const fullDayLeave = await StaffLeave.findOne({
    staffId: staff._id,
    date: queueDate,
    isFullDay: true,
    status: 'Active',
  }).lean();
  if (fullDayLeave) {
    throw new ApiError(
      409,
      `You are on full-day leave on ${queueDate}. Cancel your leave before calling tokens.`
    );
  }

  const service = await Service.findById(serviceId).lean();
  if (!service) {
    throw new ApiError(404, 'Service not found');
  }

  const session = await mongoose.startSession();
  let updatedToken = null;
  const cleanCounter = String(counterLabel || '').trim().slice(0, 40);

  try {
    await session.withTransaction(async () => {
      // A staff member can only actively handle (Called or Serving) one token at a time
      const currentlyHandling = await QueueToken.findOne({
        handledBy: staff._id,
        queueDate,
        status: { $in: [QUEUE_STATUS.CALLED, QUEUE_STATUS.SERVING] },
      })
        .select('displayCode status serviceId')
        .populate('serviceId', 'name')
        .session(session);

      if (currentlyHandling) {
        throw new ApiError(
          409,
          `You are already handling token ${currentlyHandling.displayCode} (${currentlyHandling.status}${
            currentlyHandling.serviceId?.name ? ` • ${currentlyHandling.serviceId.name}` : ''
          }). Complete or skip it before calling the next token.`
        );
      }

      // Atomic claim: prefers unassigned tokens OR tokens specifically assigned to this staff member
      const token = await QueueToken.findOneAndUpdate(
        {
          serviceId,
          queueDate,
          status: QUEUE_STATUS.WAITING,
          $or: [{ preferredStaffId: null }, { preferredStaffId: staff._id }],
        },
        {
          $set: {
            status: QUEUE_STATUS.CALLED,
            handledBy: staff._id,
            counterLabel: cleanCounter,
            calledAt: new Date(),
          },
        },
        {
          sort: { tokenNumber: 1 },
          new: true,
          session,
        }
      );

      if (!token) {
        throw new ApiError(404, 'No waiting tokens left in this queue');
      }

      await Appointment.findOneAndUpdate(
        { _id: token.appointmentId, status: QUEUE_STATUS.WAITING },
        { $set: { status: QUEUE_STATUS.CALLED } },
        { session }
      );

      updatedToken = await QueueToken.findById(token._id)
        .populate('customerId', 'name email phone')
        .populate('serviceId', 'name code avgDurationMinutes')
        .populate('handledBy', 'name')
        .session(session)
        .lean();
    });

    return updatedToken;
  } catch (err) {
    if (err.code === 11000) {
      throw new ApiError(
        409,
        'You are already handling another active token. Complete or skip it first.'
      );
    }
    throw err;
  } finally {
    await session.endSession();
  }
};

export const transitionTokenStatus = async ({
  tokenId,
  targetStatus,
  staff,
}) => {
  const session = await mongoose.startSession();
  let updatedToken = null;

  const timestampFieldMap = {
    [QUEUE_STATUS.SERVING]: 'servingAt',
    [QUEUE_STATUS.COMPLETED]: 'completedAt',
    [QUEUE_STATUS.SKIPPED]: 'skippedAt',
  };

  try {
    await session.withTransaction(async () => {
      const existing = await QueueToken.findById(tokenId).session(session);
      if (!existing) {
        throw new ApiError(404, 'Queue token not found');
      }

      if (!isStaffAssignedToService(staff, existing.serviceId)) {
        throw new ApiError(403, 'You are not assigned to this service');
      }

      if (
        [QUEUE_STATUS.CALLED, QUEUE_STATUS.SERVING].includes(existing.status) &&
        existing.handledBy &&
        String(existing.handledBy) !== String(staff._id)
      ) {
        throw new ApiError(
          403,
          'This token is currently being handled by another staff member'
        );
      }

      const allowed = ALLOWED_TRANSITIONS[existing.status] || [];
      if (!allowed.includes(targetStatus)) {
        throw new ApiError(
          409,
          `Invalid transition from "${existing.status}" to "${targetStatus}"`
        );
      }

      if (
        [QUEUE_STATUS.CALLED, QUEUE_STATUS.SERVING].includes(targetStatus)
      ) {
        const otherActive = await QueueToken.findOne({
          _id: { $ne: tokenId },
          handledBy: staff._id,
          queueDate: existing.queueDate,
          status: { $in: [QUEUE_STATUS.CALLED, QUEUE_STATUS.SERVING] },
        })
          .select('displayCode status')
          .session(session);

        if (otherActive) {
          throw new ApiError(
            409,
            `You are already handling token ${otherActive.displayCode} (${otherActive.status}). Finish it first.`
          );
        }
      }

      const updateFields = {
        status: targetStatus,
        handledBy: staff._id,
      };
      const tsField = timestampFieldMap[targetStatus];
      if (tsField) {
        updateFields[tsField] = new Date();
      }

      const token = await QueueToken.findOneAndUpdate(
        { _id: tokenId, status: existing.status },
        { $set: updateFields },
        { new: true, session }
      );

      if (!token) {
        throw new ApiError(
          409,
          'Token status changed concurrently. Please refresh and try again.'
        );
      }

      await Appointment.findOneAndUpdate(
        { _id: token.appointmentId },
        { $set: { status: targetStatus } },
        { session }
      );

      updatedToken = await QueueToken.findById(token._id)
        .populate('customerId', 'name email phone')
        .populate('serviceId', 'name code avgDurationMinutes')
        .populate('handledBy', 'name')
        .session(session)
        .lean();
    });

    return updatedToken;
  } catch (err) {
    if (err.code === 11000) {
      throw new ApiError(
        409,
        'You are already handling another active token. Finish it first.'
      );
    }
    throw err;
  } finally {
    await session.endSession();
  }
};

export const recallSkippedToken = async ({ tokenId, staff }) => {
  const session = await mongoose.startSession();
  let updatedToken = null;

  try {
    await session.withTransaction(async () => {
      const existing = await QueueToken.findById(tokenId).session(session);
      if (!existing) {
        throw new ApiError(404, 'Queue token not found');
      }
      if (!isStaffAssignedToService(staff, existing.serviceId)) {
        throw new ApiError(403, 'You are not assigned to this service');
      }

      if (
        [QUEUE_STATUS.CALLED, QUEUE_STATUS.SERVING].includes(existing.status) &&
        existing.handledBy &&
        String(existing.handledBy) !== String(staff._id)
      ) {
        throw new ApiError(
          403,
          'This token is currently being handled by another staff member'
        );
      }
      if (existing.status !== QUEUE_STATUS.SKIPPED) {
        throw new ApiError(
          409,
          `Only Skipped tokens can be recalled (current status: "${existing.status}")`
        );
      }

      const conflictingActive = await QueueToken.findOne({
        customerId: existing.customerId,
        serviceId: existing.serviceId,
        queueDate: existing.queueDate,
        status: { $in: ACTIVE_QUEUE_STATUSES },
        _id: { $ne: existing._id },
      }).session(session);

      if (conflictingActive) {
        throw new ApiError(
          409,
          `Customer already has another active token (${conflictingActive.displayCode}) today`
        );
      }

      const token = await QueueToken.findOneAndUpdate(
        { _id: tokenId, status: QUEUE_STATUS.SKIPPED },
        {
          $set: {
            status: QUEUE_STATUS.WAITING,
            handledBy: null,
            counterLabel: '',
            calledAt: null,
            servingAt: null,
            skippedAt: null,
          },
        },
        { new: true, session }
      );

      if (!token) {
        throw new ApiError(409, 'Token status changed concurrently.');
      }

      await Appointment.findOneAndUpdate(
        { _id: token.appointmentId },
        { $set: { status: QUEUE_STATUS.WAITING } },
        { session }
      );

      updatedToken = await QueueToken.findById(token._id)
        .populate('customerId', 'name email phone')
        .populate('serviceId', 'name code avgDurationMinutes')
        .populate('handledBy', 'name')
        .session(session)
        .lean();
    });

    return updatedToken;
  } catch (err) {
    if (err.code === 11000) {
      throw new ApiError(409, 'Customer already has an active token for this service today');
    }
    throw err;
  } finally {
    await session.endSession();
  }
};

export const getPublicDisplayBoard = async (queueDate) => {
  const services = await Service.find({ isActive: true })
    .select('name code avgDurationMinutes')
    .sort({ name: 1 })
    .lean();

  const serviceIds = services.map((s) => s._id);
  const tokens =
    serviceIds.length > 0
      ? await QueueToken.find({
          serviceId: { $in: serviceIds },
          queueDate,
          status: { $in: ACTIVE_QUEUE_STATUSES },
        })
          .sort({ tokenNumber: 1 })
          .select('serviceId displayCode tokenNumber status counterLabel handledBy')
          .populate('handledBy', 'name')
          .lean()
      : [];

  return {
    queueDate,
    updatedAt: new Date().toISOString(),
    services: services.map((service) => {
      const list = tokens.filter((t) => String(t.serviceId) === String(service._id));
      const serving = list.filter((t) => t.status === QUEUE_STATUS.SERVING);
      const called = list.filter((t) => t.status === QUEUE_STATUS.CALLED);
      const waiting = list.filter((t) => t.status === QUEUE_STATUS.WAITING);

      return {
        _id: service._id,
        name: service.name,
        code: service.code,
        avgDurationMinutes: service.avgDurationMinutes,
        servingCodes: serving.map((t) => t.displayCode),
        servingItems: serving.map((t) => ({
          displayCode: t.displayCode,
          counterLabel: t.counterLabel || '',
          staffName: t.handledBy?.name || '',
        })),
        calledCodes: called.map((t) => t.displayCode),
        calledItems: called.map((t) => ({
          displayCode: t.displayCode,
          counterLabel: t.counterLabel || '',
          staffName: t.handledBy?.name || '',
        })),
        nextWaitingCodes: waiting.slice(0, 6).map((t) => t.displayCode),
        waitingCount: waiting.length,
        estimatedWaitMinutes: waiting.length * service.avgDurationMinutes,
      };
    }),
  };
};

export const releaseTokenToQueue = async ({ tokenId, actor }) => {
  const session = await mongoose.startSession();
  let updatedToken = null;

  try {
    await session.withTransaction(async () => {
      const existing = await QueueToken.findById(tokenId).session(session);
      if (!existing) {
        throw new ApiError(404, 'Queue token not found');
      }

      const isAdmin = actor.role === ROLES.ADMIN;
      if (!isAdmin && !isStaffAssignedToService(actor, existing.serviceId)) {
        throw new ApiError(403, 'You are not assigned to this service');
      }

      if (![QUEUE_STATUS.CALLED, QUEUE_STATUS.SERVING].includes(existing.status)) {
        throw new ApiError(
          409,
          `Only Called or Serving tokens can be released back to the queue (current: "${existing.status}")`
        );
      }

      if (
        !isAdmin &&
        existing.handledBy &&
        String(existing.handledBy) !== String(actor._id)
      ) {
        throw new ApiError(
          403,
          'Only the staff member handling this token or an admin can release it'
        );
      }

      const token = await QueueToken.findOneAndUpdate(
        { _id: tokenId, status: existing.status },
        {
          $set: {
            status: QUEUE_STATUS.WAITING,
            handledBy: null,
            counterLabel: '',
            calledAt: null,
            servingAt: null,
          },
        },
        { new: true, session }
      );

      if (!token) {
        throw new ApiError(409, 'Token status changed concurrently.');
      }

      await Appointment.findOneAndUpdate(
        { _id: token.appointmentId },
        { $set: { status: QUEUE_STATUS.WAITING } },
        { session }
      );

      updatedToken = await QueueToken.findById(token._id)
        .populate('customerId', 'name email phone')
        .populate('serviceId', 'name code avgDurationMinutes')
        .session(session)
        .lean();
    });

    return updatedToken;
  } finally {
    await session.endSession();
  }
};

export const reannounceCalledToken = async ({ tokenId, staff }) => {
  const token = await QueueToken.findById(tokenId)
    .populate('customerId', 'name email phone')
    .populate('serviceId', 'name code avgDurationMinutes')
    .populate('handledBy', 'name')
    .lean();

  if (!token) {
    throw new ApiError(404, 'Queue token not found');
  }
  if (!isStaffAssignedToService(staff, token.serviceId?._id || token.serviceId)) {
    throw new ApiError(403, 'You are not assigned to this service');
  }
  if (token.status !== QUEUE_STATUS.CALLED) {
    throw new ApiError(409, 'Only tokens in "Called" status can be re-announced');
  }
  if (
    token.handledBy &&
    String(token.handledBy._id || token.handledBy) !== String(staff._id)
  ) {
    throw new ApiError(
      403,
      'Only the staff member handling this token can re-announce it'
    );
  }
  return token;
};

export const getStaffDailyStats = async ({ staff, queueDate }) => {
  const assignedIds = (staff.assignedServices || []).map(
    (id) => new mongoose.Types.ObjectId(id)
  );

  const [handledRows, waitingRows, currentActiveToken, serviceTimeRows, ratingRows] = await Promise.all([
    QueueToken.aggregate([
      {
        $match: {
          handledBy: staff._id,
          queueDate,
        },
      },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    assignedIds.length > 0
      ? QueueToken.aggregate([
          {
            $match: {
              serviceId: { $in: assignedIds },
              queueDate,
              status: {
                $in: [
                  QUEUE_STATUS.WAITING,
                  QUEUE_STATUS.CALLED,
                  QUEUE_STATUS.SERVING,
                ],
              },
            },
          },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ])
      : Promise.resolve([]),
    QueueToken.findOne({
      handledBy: staff._id,
      queueDate,
      status: { $in: [QUEUE_STATUS.CALLED, QUEUE_STATUS.SERVING] },
    })
      .select('displayCode status serviceId counterLabel calledAt servingAt')
      .populate('serviceId', 'name code')
      .populate('customerId', 'name')
      .lean(),
    QueueToken.aggregate([
      {
        $match: {
          handledBy: staff._id,
          queueDate,
          status: QUEUE_STATUS.COMPLETED,
          servingAt: { $ne: null },
          completedAt: { $ne: null },
        },
      },
      {
        $group: {
          _id: null,
          avgServiceMinutes: {
            $avg: { $divide: [{ $subtract: ['$completedAt', '$servingAt'] }, 60000] },
          },
        },
      },
    ]),
    QueueToken.aggregate([
      {
        $match: {
          handledBy: staff._id,
          status: QUEUE_STATUS.COMPLETED,
        },
      },
      {
        $lookup: {
          from: 'appointments',
          localField: 'appointmentId',
          foreignField: '_id',
          as: 'appointment',
        },
      },
      { $unwind: '$appointment' },
      { $match: { 'appointment.rating': { $ne: null } } },
      {
        $group: {
          _id: null,
          avgRating: { $avg: '$appointment.rating' },
          ratingCount: { $sum: 1 },
        },
      },
    ]),
  ]);

  const handled = { Called: 0, Serving: 0, Completed: 0, Skipped: 0 };
  for (const row of handledRows) {
    if (handled[row._id] !== undefined) handled[row._id] = row.count;
  }

  const queue = { Waiting: 0, Called: 0, Serving: 0 };
  for (const row of waitingRows) {
    if (queue[row._id] !== undefined) queue[row._id] = row.count;
  }

  return {
    queueDate,
    handled,
    queue,
    currentActiveToken,
    avgServiceMinutes: Math.round((serviceTimeRows[0]?.avgServiceMinutes || 0) * 10) / 10,
    avgRating: Math.round((ratingRows[0]?.avgRating || 0) * 10) / 10,
    ratingCount: ratingRows[0]?.ratingCount || 0,
    assignedServiceCount: assignedIds.length,
  };
};
