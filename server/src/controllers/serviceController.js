import { Appointment, QueueToken, Service } from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { isStaffAssignedToService } from '../middleware/auth.js';
import { QUEUE_STATUS, ROLES } from '../utils/constants.js';
import { getTodayQueueDate, isValidQueueDate, BOOKING_TIME_SLOTS, getCurrentMinutesInQueueTz } from '../utils/dateHelper.js';
import { getAvailabilityForDate, isSlotPastForToday } from '../services/availabilityService.js';
import { logActivity } from '../utils/auditLogger.js';

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const listServices = asyncHandler(async (req, res) => {
  const filter = {};

  if (req.user.role === ROLES.CUSTOMER || req.user.role === ROLES.RECEPTIONIST) {
    filter.isActive = true;
  } else if (req.user.role === ROLES.STAFF) {
    filter._id = { $in: req.user.assignedServices || [] };
  } else if (req.query.isActive !== undefined) {
    filter.isActive = req.query.isActive === 'true';
  }

  if (req.query.search) {
    const safe = escapeRegex(req.query.search);
    filter.$or = [
      { name: { $regex: safe, $options: 'i' } },
      { code: { $regex: safe, $options: 'i' } },
    ];
  }

  const services = await Service.find(filter).sort({ name: 1 }).lean();

  // Attach real today waiting count & currently serving token with one aggregation
  const today = getTodayQueueDate();
  const serviceIds = services.map((s) => s._id);

  const statsMap = new Map();
  const ratingsMap = new Map();
  if (serviceIds.length > 0) {
    const [stats, ratingRows] = await Promise.all([
      QueueToken.aggregate([
        {
          $match: {
            serviceId: { $in: serviceIds },
            queueDate: today,
            status: {
              $in: [
                QUEUE_STATUS.WAITING,
                QUEUE_STATUS.CALLED,
                QUEUE_STATUS.SERVING,
              ],
            },
          },
        },
        {
          $group: {
            _id: '$serviceId',
            waitingCount: {
              $sum: {
                $cond: [{ $eq: ['$status', QUEUE_STATUS.WAITING] }, 1, 0],
              },
            },
            activeCount: { $sum: 1 },
          },
        },
      ]),
      Appointment.aggregate([
        { $match: { serviceId: { $in: serviceIds }, rating: { $ne: null } } },
        {
          $group: {
            _id: '$serviceId',
            avgRating: { $avg: '$rating' },
            ratingCount: { $sum: 1 },
          },
        },
      ]),
    ]);

    for (const row of stats) {
      statsMap.set(String(row._id), row);
    }
    for (const r of ratingRows) {
      ratingsMap.set(String(r._id), r);
    }
  }

  const nowMinutes = getCurrentMinutesInQueueTz();
  const hasFutureSlotToday = BOOKING_TIME_SLOTS.some(
    (slot) => !isSlotPastForToday(today, slot, today, nowMinutes)
  );

  const data = services.map((service) => {
    const stat = statsMap.get(String(service._id));
    const rStat = ratingsMap.get(String(service._id));
    const waitingCount = stat?.waitingCount || 0;
    const activeCount = stat?.activeCount || 0;
    const remainingCapacityToday = Math.max(0, service.dailyCapacity - activeCount);
    return {
      ...service,
      todayDate: today,
      waitingCount,
      remainingCapacityToday,
      closedForToday: !hasFutureSlotToday || remainingCapacityToday === 0,
      estimatedWaitMinutes: waitingCount * service.avgDurationMinutes,
      avgRating: rStat ? Math.round(rStat.avgRating * 10) / 10 : 0,
      ratingCount: rStat?.ratingCount || 0,
    };
  });

  res.status(200).json({
    success: true,
    data: { services: data },
  });
});

export const getServiceAvailability = asyncHandler(async (req, res) => {
  const date = req.query.date || getTodayQueueDate();
  if (!isValidQueueDate(date)) {
    throw new ApiError(400, 'date must be a valid YYYY-MM-DD date');
  }
  const preferredStaffId = req.query.staffId || null;
  const data = await getAvailabilityForDate({
    serviceId: req.params.id,
    date,
    preferredStaffId,
    customerId: req.user.role === ROLES.CUSTOMER ? req.user._id : null,
  });

  res.status(200).json({
    success: true,
    data,
  });
});

export const getServiceById = asyncHandler(async (req, res) => {
  const service = await Service.findById(req.params.id).lean();
  if (!service) {
    throw new ApiError(404, 'Service not found');
  }

  if (req.user.role === ROLES.CUSTOMER && !service.isActive) {
    throw new ApiError(404, 'Service not found');
  }

  if (
    req.user.role === ROLES.STAFF &&
    !isStaffAssignedToService(req.user, service._id)
  ) {
    throw new ApiError(403, 'You are not assigned to this service');
  }

  res.status(200).json({
    success: true,
    data: { service },
  });
});

export const createService = asyncHandler(async (req, res) => {
  const {
    name,
    code,
    description = '',
    avgDurationMinutes,
    dailyCapacity,
  } = req.body;

  const service = await Service.create({
    name,
    code,
    description,
    avgDurationMinutes,
    dailyCapacity,
    isActive: true,
    createdBy: req.user._id,
  });

  await logActivity({
    actor: req.user,
    action: 'service.created',
    targetType: 'Service',
    targetId: service._id,
    summary: `Created service "${service.name}" (${service.code})`,
  });

  res.status(201).json({
    success: true,
    message: 'Service created successfully',
    data: { service: service.toJSON() },
  });
});

export const updateService = asyncHandler(async (req, res) => {
  const allowedFields = [
    'name',
    'code',
    'description',
    'avgDurationMinutes',
    'dailyCapacity',
  ];
  const updates = {};
  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      updates[field] = req.body[field];
    }
  }

  if (Object.keys(updates).length === 0) {
    throw new ApiError(400, 'No valid service fields provided to update');
  }

  const service = await Service.findByIdAndUpdate(
    req.params.id,
    { $set: updates },
    { new: true, runValidators: true }
  );

  if (!service) {
    throw new ApiError(404, 'Service not found');
  }

  await logActivity({
    actor: req.user,
    action: 'service.updated',
    targetType: 'Service',
    targetId: service._id,
    summary: `Updated service "${service.name}" (${service.code})`,
  });

  res.status(200).json({
    success: true,
    message: 'Service updated successfully',
    data: { service: service.toJSON() },
  });
});

export const toggleServiceStatus = asyncHandler(async (req, res) => {
  const service = await Service.findByIdAndUpdate(
    req.params.id,
    { $set: { isActive: req.body.isActive } },
    { new: true, runValidators: true }
  );

  if (!service) {
    throw new ApiError(404, 'Service not found');
  }

  await logActivity({
    actor: req.user,
    action: service.isActive ? 'service.activated' : 'service.deactivated',
    targetType: 'Service',
    targetId: service._id,
    summary: `${service.isActive ? 'Activated' : 'Deactivated'} service "${service.name}" (${service.code})`,
  });

  res.status(200).json({
    success: true,
    message: `Service ${service.isActive ? 'activated' : 'deactivated'} successfully`,
    data: { service: service.toJSON() },
  });
});
