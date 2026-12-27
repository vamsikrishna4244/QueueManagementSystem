import mongoose from 'mongoose';
import {
  ActivityLog,
  Appointment,
  CheckInRequest,
  QueueToken,
  Service,
  StaffAttendance,
  StaffLeave,
  StaffSalary,
  User,
} from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { QUEUE_STATUS, ROLES } from '../utils/constants.js';
import { formatSlotLabel, getTodayQueueDate } from '../utils/dateHelper.js';
import { ANNUAL_LEAVE_QUOTA } from '../utils/holidays.js';
import { logActivity } from '../utils/auditLogger.js';

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const validateServiceIds = async (serviceIds = []) => {
  const uniqueIds = [...new Set(serviceIds.map(String))];
  if (uniqueIds.length === 0) return [];
  const count = await Service.countDocuments({ _id: { $in: uniqueIds } });
  if (count !== uniqueIds.length) {
    throw new ApiError(400, 'One or more assigned service IDs do not exist');
  }
  return uniqueIds;
};

export const listUsers = asyncHandler(async (req, res) => {
  const page = req.query.page || 1;
  const limit = req.query.limit || 20;
  const skip = (page - 1) * limit;

  const filter = {};
  if (req.query.role === 'team') {
    filter.role = { $in: [ROLES.STAFF, ROLES.RECEPTIONIST] };
  } else if (req.query.role) {
    filter.role = req.query.role;
  }
  if (req.query.isActive !== undefined) {
    filter.isActive = req.query.isActive === 'true';
  }
  if (req.query.search) {
    const safe = escapeRegex(req.query.search);
    filter.$or = [
      { name: { $regex: safe, $options: 'i' } },
      { email: { $regex: safe, $options: 'i' } },
    ];
  }

  const [users, total] = await Promise.all([
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('assignedServices', 'name code isActive')
      .lean(),
    User.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    data: {
      users,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
  });
});

export const createStaff = asyncHandler(async (req, res) => {
  const {
    name,
    email,
    password,
    phone = '',
    role = ROLES.STAFF,
    assignedServices = [],
  } = req.body;

  const targetRole = role === ROLES.RECEPTIONIST ? ROLES.RECEPTIONIST : ROLES.STAFF;

  const existing = await User.findOne({ email });
  if (existing) {
    throw new ApiError(409, 'An account with this email already exists');
  }

  const validServiceIds =
    targetRole === ROLES.STAFF ? await validateServiceIds(assignedServices) : [];

  const staff = await User.create({
    name,
    email,
    password,
    phone,
    role: targetRole,
    assignedServices: validServiceIds,
    isActive: true,
  });

  const populated = await User.findById(staff._id).populate(
    'assignedServices',
    'name code isActive'
  );

  await logActivity({
    actor: req.user,
    action: targetRole === ROLES.RECEPTIONIST ? 'receptionist.created' : 'staff.created',
    targetType: 'User',
    targetId: staff._id,
    summary: `Created ${targetRole} account "${staff.name}" (${staff.email})`,
  });

  res.status(201).json({
    success: true,
    message: `${targetRole === ROLES.RECEPTIONIST ? 'Receptionist' : 'Staff'} account created successfully`,
    data: { staff: populated.toJSON() },
  });
});

export const updateStaff = asyncHandler(async (req, res) => {
  const updates = {};
  if (req.body.name !== undefined) updates.name = req.body.name;
  if (req.body.phone !== undefined) updates.phone = req.body.phone;
  if (req.body.isActive !== undefined) updates.isActive = req.body.isActive;

  if (Object.keys(updates).length === 0) {
    throw new ApiError(400, 'No valid fields provided to update');
  }

  if (updates.isActive === false) {
    const activeToken = await QueueToken.findOne({
      handledBy: req.params.id,
      status: { $in: [QUEUE_STATUS.CALLED, QUEUE_STATUS.SERVING] },
    })
      .select('displayCode status serviceId')
      .populate('serviceId', 'name')
      .lean();
    if (activeToken) {
      throw new ApiError(
        409,
        `Cannot deactivate staff while actively handling token ${activeToken.displayCode} (${activeToken.status}${
          activeToken.serviceId?.name ? ` • ${activeToken.serviceId.name}` : ''
        }). Complete or skip it first.`
      );
    }
  }

  const staff = await User.findOneAndUpdate(
    { _id: req.params.id, role: { $in: [ROLES.STAFF, ROLES.RECEPTIONIST] } },
    { $set: updates },
    { new: true, runValidators: true }
  ).populate('assignedServices', 'name code isActive');

  if (!staff) {
    throw new ApiError(404, 'Staff member not found');
  }

  await logActivity({
    actor: req.user,
    action: 'staff.updated',
    targetType: 'User',
    targetId: staff._id,
    summary: `Updated staff "${staff.name}" (active=${staff.isActive})`,
  });

  res.status(200).json({
    success: true,
    message: 'Staff member updated successfully',
    data: { staff: staff.toJSON() },
  });
});

export const assignStaffServices = asyncHandler(async (req, res) => {
  const validServiceIds = await validateServiceIds(req.body.assignedServices);
  const validSet = new Set(validServiceIds);

  const activeTokens = await QueueToken.find({
    handledBy: req.params.id,
    status: { $in: [QUEUE_STATUS.CALLED, QUEUE_STATUS.SERVING] },
  })
    .select('displayCode status serviceId')
    .populate('serviceId', 'name')
    .lean();

  const orphaned = activeTokens.find(
    (t) => !validSet.has(String(t.serviceId?._id || t.serviceId))
  );
  if (orphaned) {
    throw new ApiError(
      409,
      `Cannot remove "${orphaned.serviceId?.name || 'service'}" while staff is actively handling token ${orphaned.displayCode} (${orphaned.status}). Complete or skip it first.`
    );
  }

  const staff = await User.findOneAndUpdate(
    { _id: req.params.id, role: ROLES.STAFF },
    { $set: { assignedServices: validServiceIds } },
    { new: true, runValidators: true }
  ).populate('assignedServices', 'name code isActive');

  if (!staff) {
    throw new ApiError(404, 'Staff member not found');
  }

  await logActivity({
    actor: req.user,
    action: 'staff.assigned',
    targetType: 'User',
    targetId: staff._id,
    summary: `Updated service assignments for "${staff.name}" (${validServiceIds.length} service(s))`,
  });

  res.status(200).json({
    success: true,
    message: 'Staff service assignments updated',
    data: { staff: staff.toJSON() },
  });
});

export const resetStaffPassword = asyncHandler(async (req, res) => {
  const staff = await User.findOne({
    _id: req.params.id,
    role: { $in: [ROLES.STAFF, ROLES.RECEPTIONIST] },
  }).select('+password');
  if (!staff) {
    throw new ApiError(404, 'Staff member not found');
  }
  staff.password = req.body.newPassword;
  await staff.save();

  await logActivity({
    actor: req.user,
    action: 'staff.password_reset',
    targetType: 'User',
    targetId: staff._id,
    summary: `Reset password for staff "${staff.name}"`,
  });

  res.status(200).json({
    success: true,
    message: `Password reset for ${staff.name}`,
  });
});

export const listAuditLogs = asyncHandler(async (req, res) => {
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 25;
  const skip = (page - 1) * limit;

  const filter = {};
  if (typeof req.query.action === 'string' && req.query.action.trim()) {
    filter.action = req.query.action.trim();
  }
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    const escaped = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, 'i');
    filter.$or = [{ actorName: re }, { summary: re }, { action: re }];
  }
  if (req.query.startDate || req.query.endDate) {
    filter.createdAt = {};
    if (req.query.startDate) filter.createdAt.$gte = new Date(`${req.query.startDate}T00:00:00.000Z`);
    if (req.query.endDate) filter.createdAt.$lte = new Date(`${req.query.endDate}T23:59:59.999Z`);
  }

  const [logs, total, availableActions] = await Promise.all([
    ActivityLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ActivityLog.countDocuments(filter),
    ActivityLog.distinct('action'),
  ]);

  res.status(200).json({
    success: true,
    data: {
      logs,
      availableActions: availableActions.sort(),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
  });
});

export const monitorQueues = asyncHandler(async (req, res) => {
  const queueDate = req.query.date || getTodayQueueDate();

  const [services, statusRows, servingTokens, staffList] = await Promise.all([
    Service.find().sort({ name: 1 }).lean(),
    QueueToken.aggregate([
      { $match: { queueDate } },
      {
        $group: {
          _id: { serviceId: '$serviceId', status: '$status' },
          count: { $sum: 1 },
        },
      },
    ]),
    QueueToken.find({
      queueDate,
      status: QUEUE_STATUS.SERVING,
    })
      .sort({ servingAt: 1, tokenNumber: 1 })
      .select('serviceId displayCode counterLabel handledBy')
      .populate('handledBy', 'name')
      .lean(),
    User.find({ role: ROLES.STAFF, isActive: true })
      .select('assignedServices')
      .lean(),
  ]);

  const countsByService = new Map();
  for (const row of statusRows) {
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

  const servingMap = new Map();
  for (const t of servingTokens) {
    const key = String(t.serviceId);
    if (!servingMap.has(key)) servingMap.set(key, []);
    servingMap.get(key).push({
      displayCode: t.displayCode,
      counterLabel: t.counterLabel || '',
      staffName: t.handledBy?.name || 'Staff',
    });
  }

  const staffCountMap = new Map();
  for (const s of staffList) {
    for (const sid of s.assignedServices || []) {
      const k = String(sid);
      staffCountMap.set(k, (staffCountMap.get(k) || 0) + 1);
    }
  }

  const queues = services.map((service) => {
    const k = String(service._id);
    const counts = countsByService.get(k) || {
      Waiting: 0,
      Called: 0,
      Serving: 0,
      Completed: 0,
      Skipped: 0,
      Cancelled: 0,
    };
    const servingList = servingMap.get(k) || [];
    return {
      service,
      counts,
      currentlyServing: servingList[0] || null,
      servingTokens: servingList,
      assignedStaffCount: staffCountMap.get(k) || 0,
      estimatedWaitMinutes: counts.Waiting * service.avgDurationMinutes,
    };
  });

  res.status(200).json({
    success: true,
    data: { queueDate, queues },
  });
});

export const getAnalytics = asyncHandler(async (req, res) => {
  const { startDate: qStart, endDate: qEnd } = req.query;
  let startDate;
  let endDate;
  let days;

  if ((qStart && !qEnd) || (!qStart && qEnd)) {
    throw new ApiError(400, 'Both startDate and endDate are required for a custom range');
  }

  if (qStart && qEnd) {
    if (qStart > qEnd) {
      throw new ApiError(400, 'startDate cannot be after endDate');
    }
    startDate = qStart;
    endDate = qEnd;
    const diffMs =
      new Date(`${endDate}T00:00:00Z`).getTime() -
      new Date(`${startDate}T00:00:00Z`).getTime();
    days = Math.floor(diffMs / 86400000) + 1;
    if (days > 366) {
      throw new ApiError(400, 'Custom date range cannot exceed 366 days');
    }
  } else {
    days = req.query.days || 7;
    const startDateObj = new Date();
    startDateObj.setDate(startDateObj.getDate() - (days - 1));
    startDate = getTodayQueueDate(startDateObj);
    endDate = getTodayQueueDate();
  }

  const dateMatch = { queueDate: { $gte: startDate, $lte: endDate } };
  const apptDateMatch = { appointmentDate: { $gte: startDate, $lte: endDate } };

  const [
    totalAppointments,
    statusRows,
    waitStatsRows,
    serviceStatsRows,
    dailyRows,
    peakHourServiceRows,
    staffPerformanceRows,
    ratingStatsRows,
    allServices,
    totalCustomers,
    totalStaff,
    activeServices,
  ] = await Promise.all([
    Appointment.countDocuments(apptDateMatch),
    QueueToken.aggregate([
      { $match: dateMatch },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    QueueToken.aggregate([
      { $match: dateMatch },
      {
        $project: {
          waitMinutes: {
            $cond: [
              {
                $and: [
                  { $ne: ['$calledAt', null] },
                  { $ne: ['$createdAt', null] },
                  { $gte: ['$calledAt', '$createdAt'] },
                ],
              },
              { $divide: [{ $subtract: ['$calledAt', '$createdAt'] }, 60000] },
              null,
            ],
          },
          serviceMinutes: {
            $cond: [
              {
                $and: [
                  { $ne: ['$completedAt', null] },
                  { $ne: ['$servingAt', null] },
                  { $gte: ['$completedAt', '$servingAt'] },
                ],
              },
              { $divide: [{ $subtract: ['$completedAt', '$servingAt'] }, 60000] },
              null,
            ],
          },
        },
      },
      {
        $group: {
          _id: null,
          avgWaitMinutes: { $avg: '$waitMinutes' },
          avgServiceMinutes: { $avg: '$serviceMinutes' },
        },
      },
    ]),
    QueueToken.aggregate([
      { $match: dateMatch },
      {
        $group: {
          _id: '$serviceId',
          total: { $sum: 1 },
          waiting: {
            $sum: { $cond: [{ $eq: ['$status', QUEUE_STATUS.WAITING] }, 1, 0] },
          },
          completed: {
            $sum: { $cond: [{ $eq: ['$status', QUEUE_STATUS.COMPLETED] }, 1, 0] },
          },
          skipped: {
            $sum: { $cond: [{ $eq: ['$status', QUEUE_STATUS.SKIPPED] }, 1, 0] },
          },
          cancelled: {
            $sum: { $cond: [{ $eq: ['$status', QUEUE_STATUS.CANCELLED] }, 1, 0] },
          },
          avgWaitMinutes: {
            $avg: {
              $cond: [
                {
                  $and: [
                    { $ne: ['$calledAt', null] },
                    { $ne: ['$createdAt', null] },
                    { $gte: ['$calledAt', '$createdAt'] },
                  ],
                },
                { $divide: [{ $subtract: ['$calledAt', '$createdAt'] }, 60000] },
                null,
              ],
            },
          },
        },
      },
      {
        $lookup: {
          from: 'services',
          localField: '_id',
          foreignField: '_id',
          as: 'service',
        },
      },
      { $unwind: '$service' },
      {
        $project: {
          _id: 0,
          serviceId: '$service._id',
          name: '$service.name',
          code: '$service.code',
          total: 1,
          waiting: 1,
          completed: 1,
          skipped: 1,
          cancelled: 1,
          avgWaitMinutes: { $round: [{ $ifNull: ['$avgWaitMinutes', 0] }, 1] },
        },
      },
      { $sort: { total: -1 } },
    ]),
    QueueToken.aggregate([
      { $match: dateMatch },
      {
        $group: {
          _id: '$queueDate',
          total: { $sum: 1 },
          completed: {
            $sum: { $cond: [{ $eq: ['$status', QUEUE_STATUS.COMPLETED] }, 1, 0] },
          },
          cancelled: {
            $sum: { $cond: [{ $eq: ['$status', QUEUE_STATUS.CANCELLED] }, 1, 0] },
          },
          skipped: {
            $sum: { $cond: [{ $eq: ['$status', QUEUE_STATUS.SKIPPED] }, 1, 0] },
          },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    // Peak hours broken down by service code
    QueueToken.aggregate([
      { $match: dateMatch },
      {
        $lookup: {
          from: 'services',
          localField: 'serviceId',
          foreignField: '_id',
          as: 'service',
        },
      },
      { $unwind: '$service' },
      {
        $group: {
          _id: {
            hour: {
              $hour: {
                date: '$createdAt',
                timezone: process.env.QUEUE_TIMEZONE || 'Asia/Kolkata',
              },
            },
            code: '$service.code',
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { '_id.hour': 1, '_id.code': 1 } },
    ]),
    QueueToken.aggregate([
      { $match: { ...dateMatch, handledBy: { $ne: null } } },
      {
        $group: {
          _id: '$handledBy',
          handled: { $sum: 1 },
          completed: {
            $sum: { $cond: [{ $eq: ['$status', QUEUE_STATUS.COMPLETED] }, 1, 0] },
          },
          skipped: {
            $sum: { $cond: [{ $eq: ['$status', QUEUE_STATUS.SKIPPED] }, 1, 0] },
          },
          avgServiceMinutes: {
            $avg: {
              $cond: [
                {
                  $and: [
                    { $ne: ['$completedAt', null] },
                    { $ne: ['$servingAt', null] },
                    { $gte: ['$completedAt', '$servingAt'] },
                  ],
                },
                { $divide: [{ $subtract: ['$completedAt', '$servingAt'] }, 60000] },
                null,
              ],
            },
          },
        },
      },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'staff',
        },
      },
      { $unwind: '$staff' },
      {
        $project: {
          _id: 0,
          staffId: '$staff._id',
          name: '$staff.name',
          email: '$staff.email',
          handled: 1,
          completed: 1,
          skipped: 1,
          avgServiceMinutes: { $round: [{ $ifNull: ['$avgServiceMinutes', 0] }, 1] },
        },
      },
      { $sort: { completed: -1, handled: -1 } },
    ]),
    Appointment.aggregate([
      { $match: { ...apptDateMatch, rating: { $ne: null } } },
      {
        $group: {
          _id: null,
          avgRating: { $avg: '$rating' },
          ratingCount: { $sum: 1 },
        },
      },
    ]),
    Service.find().select('name code').sort({ code: 1 }).lean(),
    User.countDocuments({ role: ROLES.CUSTOMER }),
    User.countDocuments({ role: ROLES.STAFF }),
    Service.countDocuments({ isActive: true }),
  ]);

  const statusMap = {
    Waiting: 0,
    Called: 0,
    Serving: 0,
    Completed: 0,
    Skipped: 0,
    Cancelled: 0,
  };
  for (const row of statusRows) {
    if (statusMap[row._id] !== undefined) statusMap[row._id] = row.count;
  }

  const waitRow = waitStatsRows[0] || {};
  const dailyMap = new Map(dailyRows.map((r) => [r._id, r]));
  const dailyVolume = [];
  const cursor = new Date(`${startDate}T00:00:00Z`);
  const endObj = new Date(`${endDate}T00:00:00Z`);
  while (cursor <= endObj) {
    const key = cursor.toISOString().slice(0, 10);
    const row = dailyMap.get(key);
    dailyVolume.push({
      date: key,
      total: row?.total || 0,
      completed: row?.completed || 0,
      cancelled: row?.cancelled || 0,
      skipped: row?.skipped || 0,
    });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  const serviceCodesSet = new Set();
  const hourBuckets = Array.from({ length: 24 }, (_, hour) => ({
    hour: `${String(hour).padStart(2, '0')}:00`,
    count: 0,
  }));
  for (const row of peakHourServiceRows) {
    const h = row._id.hour;
    const code = row._id.code;
    serviceCodesSet.add(code);
    hourBuckets[h][code] = (hourBuckets[h][code] || 0) + row.count;
    hourBuckets[h].count += row.count;
  }
  const peakHourServices = allServices
    .filter((s) => serviceCodesSet.has(s.code))
    .map((s) => ({ code: s.code, name: s.name }));

  // Ensure every hour bucket includes 0 for active codes cleanly
  for (const bucket of hourBuckets) {
    for (const svc of peakHourServices) {
      if (bucket[svc.code] === undefined) bucket[svc.code] = 0;
    }
  }

  const ratingRow = ratingStatsRows[0] || {};
  res.status(200).json({
    success: true,
    data: {
      summary: {
        totalAppointments,
        waiting: statusMap.Waiting,
        called: statusMap.Called,
        serving: statusMap.Serving,
        completed: statusMap.Completed,
        skipped: statusMap.Skipped,
        cancelled: statusMap.Cancelled,
        avgWaitMinutes: Math.round((waitRow.avgWaitMinutes || 0) * 10) / 10,
        avgServiceMinutes:
          Math.round((waitRow.avgServiceMinutes || 0) * 10) / 10,
        avgRating: Math.round((ratingRow.avgRating || 0) * 10) / 10,
        ratingCount: ratingRow.ratingCount || 0,
        totalCustomers,
        totalStaff,
        activeServices,
      },
      statusBreakdown: Object.entries(statusMap).map(([status, count]) => ({
        status,
        count,
      })),
      servicePerformance: serviceStatsRows,
      staffPerformance: staffPerformanceRows,
      dailyVolume,
      peakHours: hourBuckets,
      peakHourServices,
      range: { startDate, endDate, days },
    },
  });
});

export const getStaffRatings = asyncHandler(async (req, res) => {
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 25;
  const skip = (page - 1) * limit;

  const staffIdFilter = req.query.staffId ? new mongoose.Types.ObjectId(req.query.staffId) : null;
  const serviceIdFilter = req.query.serviceId ? new mongoose.Types.ObjectId(req.query.serviceId) : null;
  const ratingFilter = req.query.rating ? Number(req.query.rating) : null;

  const [staffMembers, svcAgg, recAgg, svcReviewsRaw, recReviewsRaw] = await Promise.all([
    User.find({ role: { $in: [ROLES.STAFF, ROLES.RECEPTIONIST] } })
      .select('name email role isActive assignedServices')
      .populate('assignedServices', 'name code')
      .sort({ role: 1, name: 1 })
      .lean(),
    Appointment.aggregate([
      { $match: { rating: { $ne: null } } },
      {
        $lookup: {
          from: 'queuetokens',
          localField: 'tokenId',
          foreignField: '_id',
          as: 'token',
        },
      },
      { $unwind: '$token' },
      { $match: { 'token.handledBy': { $ne: null } } },
      {
        $group: {
          _id: '$token.handledBy',
          avgRating: { $avg: '$rating' },
          ratingCount: { $sum: 1 },
          star5: { $sum: { $cond: [{ $eq: ['$rating', 5] }, 1, 0] } },
          star4: { $sum: { $cond: [{ $eq: ['$rating', 4] }, 1, 0] } },
          star3: { $sum: { $cond: [{ $eq: ['$rating', 3] }, 1, 0] } },
          star2: { $sum: { $cond: [{ $eq: ['$rating', 2] }, 1, 0] } },
          star1: { $sum: { $cond: [{ $eq: ['$rating', 1] }, 1, 0] } },
        },
      },
    ]),
    Appointment.aggregate([
      { $match: { bookedBy: { $ne: null }, receptionRating: { $ne: null } } },
      {
        $group: {
          _id: '$bookedBy',
          avgRating: { $avg: '$receptionRating' },
          ratingCount: { $sum: 1 },
          star5: { $sum: { $cond: [{ $eq: ['$receptionRating', 5] }, 1, 0] } },
          star4: { $sum: { $cond: [{ $eq: ['$receptionRating', 4] }, 1, 0] } },
          star3: { $sum: { $cond: [{ $eq: ['$receptionRating', 3] }, 1, 0] } },
          star2: { $sum: { $cond: [{ $eq: ['$receptionRating', 2] }, 1, 0] } },
          star1: { $sum: { $cond: [{ $eq: ['$receptionRating', 1] }, 1, 0] } },
        },
      },
    ]),
    Appointment.find({
      rating: ratingFilter ? ratingFilter : { $ne: null },
      ...(serviceIdFilter ? { serviceId: serviceIdFilter } : {}),
    })
      .sort({ ratedAt: -1, updatedAt: -1 })
      .limit(600)
      .populate('customerId', 'name email')
      .populate('serviceId', 'name code')
      .populate({
        path: 'tokenId',
        select: 'displayCode queueDate handledBy counterLabel',
        populate: { path: 'handledBy', select: 'name email role' },
      })
      .lean(),
    Appointment.find({
      bookedBy: { $ne: null },
      receptionRating: ratingFilter ? ratingFilter : { $ne: null },
      ...(serviceIdFilter ? { serviceId: serviceIdFilter } : {}),
      ...(staffIdFilter ? { bookedBy: staffIdFilter } : {}),
    })
      .sort({ receptionRatedAt: -1, updatedAt: -1 })
      .limit(600)
      .populate('customerId', 'name email')
      .populate('serviceId', 'name code')
      .populate('bookedBy', 'name email role')
      .populate('tokenId', 'displayCode queueDate')
      .lean(),
  ]);

  const aggMap = new Map();
  for (const r of svcAgg) aggMap.set(String(r._id), r);
  for (const r of recAgg) aggMap.set(String(r._id), r);

  const staffSummary = staffMembers.map((st) => {
    const agg = aggMap.get(String(st._id));
    return {
      staffId: st._id,
      name: st.name,
      email: st.email,
      role: st.role,
      isActive: st.isActive,
      services: st.assignedServices || [],
      avgRating: agg ? Math.round(agg.avgRating * 10) / 10 : 0,
      ratingCount: agg?.ratingCount || 0,
      stars: {
        5: agg?.star5 || 0,
        4: agg?.star4 || 0,
        3: agg?.star3 || 0,
        2: agg?.star2 || 0,
        1: agg?.star1 || 0,
      },
    };
  });

  const serviceReviews = svcReviewsRaw
    .filter((a) => !staffIdFilter || String(a.tokenId?.handledBy?._id || '') === String(staffIdFilter))
    .map((a) => ({
      _id: `svc-${a._id}`,
      reviewType: 'service',
      rating: a.rating,
      feedback: a.feedback || '',
      ratedAt: a.ratedAt || a.updatedAt,
      appointmentDate: a.appointmentDate,
      displayCode: a.tokenId?.displayCode || '—',
      counterLabel: a.tokenId?.counterLabel || '',
      customer: {
        name: a.customerId?.name || 'Customer',
        email: a.customerId?.email || '',
      },
      service: {
        name: a.serviceId?.name || 'Service',
        code: a.serviceId?.code || '',
      },
      staff: a.tokenId?.handledBy
        ? {
            _id: a.tokenId.handledBy._id,
            name: a.tokenId.handledBy.name,
            email: a.tokenId.handledBy.email,
            role: a.tokenId.handledBy.role || 'staff',
          }
        : null,
    }));

  const receptionReviews = recReviewsRaw.map((a) => ({
    _id: `rec-${a._id}`,
    reviewType: 'reception',
    rating: a.receptionRating,
    feedback: a.receptionFeedback || '',
    ratedAt: a.receptionRatedAt || a.updatedAt,
    appointmentDate: a.appointmentDate,
    displayCode: a.tokenId?.displayCode || '—',
    counterLabel: 'Front Desk (Walk-In)',
    customer: {
      name: a.customerId?.name || 'Customer',
      email: a.customerId?.email || '',
    },
    service: {
      name: a.serviceId?.name || 'Service',
      code: a.serviceId?.code || '',
    },
    staff: a.bookedBy
      ? {
          _id: a.bookedBy._id,
          name: a.bookedBy.name,
          email: a.bookedBy.email,
          role: a.bookedBy.role || 'receptionist',
        }
      : null,
  }));

  const combined = [...serviceReviews, ...receptionReviews].sort(
    (a, b) => new Date(b.ratedAt || 0) - new Date(a.ratedAt || 0)
  );
  const total = combined.length;
  const reviews = combined.slice(skip, skip + limit);

  res.status(200).json({
    success: true,
    data: {
      staffSummary,
      reviews,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
  });
});

/**
 * Returns live workload breakdown for every service staff member AND receptionist:
 * - Service staff: Completed, Ongoing (Called + Serving), Upcoming (Waiting), Skipped, Rating
 * - Receptionist: Walk-ins issued (total), Completed, Ongoing, Upcoming, Skipped, Reception Rating
 */
export const getStaffWorkload = asyncHandler(async (_req, res) => {
  const today = getTodayQueueDate();

  const [staffMembers, handledAgg, upcomingAgg, ratingAgg, walkInAgg, recRatingAgg] =
    await Promise.all([
      User.find({ role: { $in: [ROLES.STAFF, ROLES.RECEPTIONIST] } })
        .select('name email role isActive assignedServices')
        .populate('assignedServices', 'name code')
        .sort({ role: 1, name: 1 })
        .lean(),
      QueueToken.aggregate([
        { $match: { handledBy: { $ne: null } } },
        {
          $group: {
            _id: { staffId: '$handledBy', status: '$status' },
            count: { $sum: 1 },
          },
        },
      ]),
      QueueToken.aggregate([
        {
          $match: {
            status: QUEUE_STATUS.WAITING,
            queueDate: { $gte: today },
            preferredStaffId: { $ne: null },
          },
        },
        {
          $group: {
            _id: '$preferredStaffId',
            count: { $sum: 1 },
          },
        },
      ]),
      Appointment.aggregate([
        { $match: { rating: { $ne: null } } },
        {
          $lookup: {
            from: 'queuetokens',
            localField: 'tokenId',
            foreignField: '_id',
            as: 'token',
          },
        },
        { $unwind: '$token' },
        { $match: { 'token.handledBy': { $ne: null } } },
        {
          $group: {
            _id: '$token.handledBy',
            avgRating: { $avg: '$rating' },
            ratingCount: { $sum: 1 },
          },
        },
      ]),
      Appointment.aggregate([
        { $match: { bookedBy: { $ne: null } } },
        {
          $group: {
            _id: { bookedBy: '$bookedBy', status: '$status' },
            count: { $sum: 1 },
          },
        },
      ]),
      Appointment.aggregate([
        { $match: { bookedBy: { $ne: null }, receptionRating: { $ne: null } } },
        {
          $group: {
            _id: '$bookedBy',
            avgRating: { $avg: '$receptionRating' },
            ratingCount: { $sum: 1 },
          },
        },
      ]),
    ]);

  const handledMap = new Map();
  for (const row of handledAgg) {
    const key = String(row._id.staffId);
    if (!handledMap.has(key)) {
      handledMap.set(key, { Completed: 0, Called: 0, Serving: 0, Skipped: 0, Cancelled: 0 });
    }
    if (handledMap.get(key)[row._id.status] !== undefined) {
      handledMap.get(key)[row._id.status] = row.count;
    }
  }
  const upcomingMap = new Map(upcomingAgg.map((r) => [String(r._id), r.count]));
  const ratingMap = new Map(ratingAgg.map((r) => [String(r._id), r]));

  const walkInMap = new Map();
  for (const row of walkInAgg) {
    const key = String(row._id.bookedBy);
    if (!walkInMap.has(key)) {
      walkInMap.set(key, { Completed: 0, Called: 0, Serving: 0, Waiting: 0, Skipped: 0, Cancelled: 0 });
    }
    if (walkInMap.get(key)[row._id.status] !== undefined) {
      walkInMap.get(key)[row._id.status] = row.count;
    }
  }
  const recRatingMap = new Map(recRatingAgg.map((r) => [String(r._id), r]));

  const workload = staffMembers.map((st) => {
    const k = String(st._id);
    if (st.role === ROLES.RECEPTIONIST) {
      const w = walkInMap.get(k) || { Completed: 0, Called: 0, Serving: 0, Waiting: 0, Skipped: 0, Cancelled: 0 };
      const r = recRatingMap.get(k);
      const walkInsTotal = w.Completed + w.Called + w.Serving + w.Waiting + w.Skipped + w.Cancelled;
      return {
        staffId: st._id,
        name: st.name,
        email: st.email,
        role: st.role,
        isActive: st.isActive,
        services: [],
        walkInsTotal,
        completed: w.Completed,
        ongoing: w.Called + w.Serving,
        called: w.Called,
        serving: w.Serving,
        upcoming: w.Waiting,
        skipped: w.Skipped,
        cancelled: w.Cancelled,
        totalActiveAndPast: walkInsTotal,
        avgRating: r ? Math.round(r.avgRating * 10) / 10 : 0,
        ratingCount: r?.ratingCount || 0,
      };
    }

    const h = handledMap.get(k) || { Completed: 0, Called: 0, Serving: 0, Skipped: 0, Cancelled: 0 };
    const upcoming = upcomingMap.get(k) || 0;
    const ongoing = h.Called + h.Serving;
    const r = ratingMap.get(k);
    return {
      staffId: st._id,
      name: st.name,
      email: st.email,
      role: st.role,
      isActive: st.isActive,
      services: st.assignedServices || [],
      walkInsTotal: 0,
      completed: h.Completed,
      ongoing,
      called: h.Called,
      serving: h.Serving,
      upcoming,
      skipped: h.Skipped,
      cancelled: h.Cancelled,
      totalActiveAndPast: h.Completed + ongoing + upcoming + h.Skipped + h.Cancelled,
      avgRating: r ? Math.round(r.avgRating * 10) / 10 : 0,
      ratingCount: r?.ratingCount || 0,
    };
  });

  res.status(200).json({
    success: true,
    data: {
      today,
      workload,
    },
  });
});

/**
 * Unified 360° profile for a single service staff member OR receptionist:
 * personal info, workload, attendance, ratings & reviews, leaves, salaries, check-in requests, and recent tokens/walk-ins.
 */
export const getStaffOverview = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid staff ID');
  }

  const member = await User.findOne({
    _id: id,
    role: { $in: [ROLES.STAFF, ROLES.RECEPTIONIST] },
  })
    .populate('assignedServices', 'name code avgDurationMinutes isActive')
    .lean();

  if (!member) {
    throw new ApiError(404, 'Team member not found');
  }

  const today = getTodayQueueDate();
  const currentYear = today.slice(0, 4);
  const isReception = member.role === ROLES.RECEPTIONIST;
  const objId = new mongoose.Types.ObjectId(id);

  const [attendanceDocs, leaveDocs, salaryDocs, checkInReqDocs, workDocs, reviewsRaw] =
    await Promise.all([
      StaffAttendance.find({ staffId: objId })
        .sort({ date: -1 })
        .limit(400)
        .populate('markedBy', 'name role')
        .lean(),
      StaffLeave.find({ staffId: objId }).sort({ date: -1, createdAt: -1 }).limit(200).lean(),
      StaffSalary.find({ staffId: objId }).sort({ month: -1 }).limit(24).lean(),
      isReception
        ? CheckInRequest.find({ staffId: objId })
            .sort({ createdAt: -1 })
            .limit(350)
            .populate('reviewedBy', 'name')
            .lean()
        : Promise.resolve([]),
      isReception
        ? Appointment.find({ bookedBy: objId })
            .sort({ appointmentDate: -1, createdAt: -1 })
            .limit(200)
            .populate('customerId', 'name email phone')
            .populate('serviceId', 'name code')
            .populate('tokenId', 'displayCode status counterLabel')
            .lean()
        : QueueToken.find({
            $or: [{ handledBy: objId }, { preferredStaffId: objId, status: QUEUE_STATUS.WAITING }],
          })
            .sort({ queueDate: -1, tokenNumber: 1 })
            .limit(200)
            .populate('customerId', 'name email phone')
            .populate('serviceId', 'name code')
            .populate('appointmentId', 'timeSlot rating feedback appointmentDate')
            .lean(),
      isReception
        ? Appointment.find({ bookedBy: objId, receptionRating: { $ne: null } })
            .sort({ receptionRatedAt: -1, updatedAt: -1 })
            .limit(200)
            .populate('customerId', 'name email')
            .populate('serviceId', 'name code')
            .populate('tokenId', 'displayCode')
            .lean()
        : Appointment.find({ rating: { $ne: null } })
            .sort({ ratedAt: -1, updatedAt: -1 })
            .populate('customerId', 'name email')
            .populate('serviceId', 'name code')
            .populate({
              path: 'tokenId',
              select: 'displayCode handledBy counterLabel',
            })
            .lean(),
    ]);

  // Workload summary (real DB aggregates for complete lifetime accuracy)
  let workload = {
    walkInsTotal: 0,
    completed: 0,
    ongoing: 0,
    upcoming: 0,
    skipped: 0,
    cancelled: 0,
  };
  if (isReception) {
    const wAgg = await Appointment.aggregate([
      { $match: { bookedBy: objId } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);
    for (const row of wAgg) {
      workload.walkInsTotal += row.count;
      if (row._id === 'Completed') workload.completed = row.count;
      else if (row._id === 'Called' || row._id === 'Serving') workload.ongoing += row.count;
      else if (row._id === 'Waiting') workload.upcoming = row.count;
      else if (row._id === 'Skipped') workload.skipped = row.count;
      else if (row._id === 'Cancelled') workload.cancelled = row.count;
    }
  } else {
    const [hAgg, upCount] = await Promise.all([
      QueueToken.aggregate([
        { $match: { handledBy: objId } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      QueueToken.countDocuments({
        preferredStaffId: objId,
        status: QUEUE_STATUS.WAITING,
        queueDate: { $gte: today },
      }),
    ]);
    for (const row of hAgg) {
      if (row._id === 'Completed') workload.completed = row.count;
      else if (row._id === 'Called' || row._id === 'Serving') workload.ongoing += row.count;
      else if (row._id === 'Skipped') workload.skipped = row.count;
      else if (row._id === 'Cancelled') workload.cancelled = row.count;
    }
    workload.upcoming = upCount;
  }

  // Attendance summary
  const attendance = attendanceDocs.map((d) => ({
    ...d,
    missedCheckOut: Boolean(
      d.status === 'Present' &&
        d.checkInAt &&
        !d.checkOutAt &&
        Date.now() - new Date(d.checkInAt).getTime() > 24 * 3600000
    ),
  }));
  const presentDays = attendance.filter((a) => a.status === 'Present').length;
  const absentDays = attendance.filter((a) => a.status === 'Absent').length;
  const missedCheckOuts = attendance.filter((a) => a.missedCheckOut).length;
  const totalHours = Math.round(attendance.reduce((s, a) => s + (a.totalHours || 0), 0) * 100) / 100;
  const attDenom = presentDays + absentDays;
  const attendanceRate = attDenom > 0 ? Math.round((presentDays / attDenom) * 100) : 0;

  // Leaves summary
  const leaves = leaveDocs.map((lv) => ({
    ...lv,
    windowLabel: lv.isFullDay
      ? 'Full day'
      : `${formatSlotLabel(lv.startTime)} – ${formatSlotLabel(lv.endTime)}`,
  }));
  const usedLeaves = leaves
    .filter((lv) => lv.status === 'Active' && lv.date.startsWith(currentYear))
    .reduce((sum, lv) => sum + (lv.isFullDay ? 1 : 0.5), 0);
  const leaveSummary = {
    year: currentYear,
    totalQuota: ANNUAL_LEAVE_QUOTA,
    usedLeaves,
    remainingLeaves: Math.max(0, ANNUAL_LEAVE_QUOTA - usedLeaves),
    upcomingCount: leaves.filter((lv) => lv.status === 'Active' && lv.date >= today).length,
    cancelledCount: leaves.filter((lv) => lv.status === 'Cancelled').length,
  };

  // Salaries summary
  const creditedSalaries = salaryDocs.filter((s) => s.status === 'Credited');
  const salarySummary = {
    totalCredited: creditedSalaries.reduce((sum, s) => sum + (s.netSalary || 0), 0),
    pendingAmount: salaryDocs
      .filter((s) => s.status === 'Pending')
      .reduce((sum, s) => sum + (s.netSalary || 0), 0),
    creditedCount: creditedSalaries.length,
    pendingCount: salaryDocs.length - creditedSalaries.length,
  };

  // Reviews & star distribution
  const reviews = isReception
    ? reviewsRaw.map((a) => ({
        _id: a._id,
        reviewType: 'reception',
        rating: a.receptionRating,
        feedback: a.receptionFeedback || '',
        ratedAt: a.receptionRatedAt || a.updatedAt,
        appointmentDate: a.appointmentDate,
        displayCode: a.tokenId?.displayCode || '—',
        serviceName: a.serviceId?.name || 'Service',
        customerName: a.customerId?.name || 'Customer',
        customerEmail: a.customerId?.email || '',
      }))
    : reviewsRaw
        .filter((a) => String(a.tokenId?.handledBy || '') === String(objId))
        .slice(0, 200)
        .map((a) => ({
          _id: a._id,
          reviewType: 'service',
          rating: a.rating,
          feedback: a.feedback || '',
          ratedAt: a.ratedAt || a.updatedAt,
          appointmentDate: a.appointmentDate,
          displayCode: a.tokenId?.displayCode || '—',
          serviceName: a.serviceId?.name || 'Service',
          customerName: a.customerId?.name || 'Customer',
          customerEmail: a.customerId?.email || '',
        }));

  const stars = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let ratingSum = 0;
  for (const r of reviews) {
    if (stars[r.rating] !== undefined) stars[r.rating] += 1;
    ratingSum += r.rating;
  }
  const ratingSummary = {
    avgRating: reviews.length ? Math.round((ratingSum / reviews.length) * 10) / 10 : 0,
    ratingCount: reviews.length,
    stars,
  };

  // Normalize work items (tokens or walk-ins)
  const workItems = isReception
    ? workDocs.map((a) => ({
        _id: a._id,
        date: a.appointmentDate,
        timeSlot: a.timeSlot || '',
        displayCode: a.tokenId?.displayCode || '—',
        serviceName: a.serviceId?.name || '—',
        customerName: a.customerId?.name || 'Customer',
        customerContact: a.customerId?.phone || a.customerId?.email || '',
        status: a.status,
        counterLabel: 'Front Desk',
        rating: a.receptionRating ?? null,
      }))
    : workDocs.map((t) => ({
        _id: t._id,
        date: t.queueDate,
        timeSlot: t.appointmentId?.timeSlot || '',
        displayCode: t.displayCode,
        serviceName: t.serviceId?.name || '—',
        customerName: t.customerId?.name || 'Customer',
        customerContact: t.customerId?.phone || t.customerId?.email || '',
        status: t.status,
        counterLabel: t.counterLabel || '',
        rating: t.appointmentId?.rating ?? null,
      }));

  res.status(200).json({
    success: true,
    data: {
      member,
      workload,
      attendanceSummary: { presentDays, absentDays, missedCheckOuts, totalHours, attendanceRate },
      attendance,
      leaveSummary,
      leaves,
      salarySummary,
      salaries: salaryDocs,
      ratingSummary,
      reviews,
      checkInRequests: checkInReqDocs,
      workItems,
    },
  });
});

export const getPendingCounts = asyncHandler(async (_req, res) => {
  const [pendingCheckInRequests, pendingSalaries] = await Promise.all([
    CheckInRequest.countDocuments({ status: 'Pending' }),
    StaffSalary.countDocuments({ status: 'Pending' }),
  ]);

  res.status(200).json({
    success: true,
    data: {
      pendingCheckInRequests,
      pendingSalaries,
    },
  });
});

export const listCustomers = asyncHandler(async (req, res) => {
  const filter = { role: ROLES.CUSTOMER };
  if (req.query.isActive === 'true') filter.isActive = true;
  if (req.query.isActive === 'false') filter.isActive = false;
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    const escaped = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, 'i');
    filter.$or = [{ name: re }, { email: re }, { phone: re }];
  }

  const today = getTodayQueueDate();
  const [customers, statsAgg, activeAgg] = await Promise.all([
    User.find(filter).select('name email phone isActive createdAt').sort({ createdAt: -1 }).lean(),
    Appointment.aggregate([
      {
        $group: {
          _id: '$customerId',
          total: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'Completed'] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $eq: ['$status', 'Cancelled'] }, 1, 0] } },
          skipped: { $sum: { $cond: [{ $eq: ['$status', 'Skipped'] }, 1, 0] } },
          ratingsGiven: { $sum: { $cond: [{ $ne: ['$rating', null] }, 1, 0] } },
          lastVisitDate: { $max: '$appointmentDate' },
        },
      },
    ]),
    QueueToken.aggregate([
      {
        $match: {
          queueDate: { $gte: today },
          status: { $in: [QUEUE_STATUS.WAITING, QUEUE_STATUS.CALLED, QUEUE_STATUS.SERVING] },
        },
      },
      {
        $group: {
          _id: '$customerId',
          activeCount: { $sum: 1 },
          nextToken: { $first: '$displayCode' },
        },
      },
    ]),
  ]);

  const statsMap = new Map(statsAgg.map((r) => [String(r._id), r]));
  const activeMap = new Map(activeAgg.map((r) => [String(r._id), r]));

  const list = customers.map((c) => {
    const s = statsMap.get(String(c._id)) || {};
    const a = activeMap.get(String(c._id)) || {};
    return {
      ...c,
      stats: {
        total: s.total || 0,
        completed: s.completed || 0,
        cancelled: s.cancelled || 0,
        skipped: s.skipped || 0,
        ratingsGiven: s.ratingsGiven || 0,
        lastVisitDate: s.lastVisitDate || null,
        activeCount: a.activeCount || 0,
        nextToken: a.nextToken || null,
      },
    };
  });

  res.status(200).json({
    success: true,
    data: { customers: list },
  });
});

export const toggleCustomerStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { isActive } = req.body;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid customer ID');
  }

  const customer = await User.findOneAndUpdate(
    { _id: id, role: ROLES.CUSTOMER },
    { $set: { isActive: Boolean(isActive) } },
    { new: true }
  ).select('name email phone isActive createdAt');

  if (!customer) {
    throw new ApiError(404, 'Customer not found');
  }

  await logActivity({
    actor: req.user,
    action: customer.isActive ? 'customer.activated' : 'customer.deactivated',
    targetType: 'User',
    targetId: customer._id,
    summary: `${customer.isActive ? 'Activated' : 'Deactivated'} customer "${customer.name}"`,
  });

  res.status(200).json({
    success: true,
    message: `${customer.name} ${customer.isActive ? 'activated' : 'deactivated'}.`,
    data: { customer: customer.toJSON() },
  });
});
