import {
  Appointment,
  QueueToken,
  Service,
  StaffLeave,
  User,
} from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import {
  ACTIVE_QUEUE_STATUSES,
  QUEUE_STATUS,
  ROLES,
} from '../utils/constants.js';
import {
  BOOKING_TIME_SLOTS,
  addDaysToDateKey,
  formatSlotLabel,
  getCurrentMinutesInQueueTz,
  getTodayQueueDate,
  slotToMinutes,
} from '../utils/dateHelper.js';

export const formatLeaveWindow = (leave) =>
  leave.isFullDay
    ? 'Full day'
    : `${formatSlotLabel(leave.startTime)} – ${formatSlotLabel(leave.endTime)}`;

export const doesLeaveCoverSlot = (leave, slot) => {
  if (!leave) return false;
  if (leave.isFullDay) return true;
  const s = slotToMinutes(slot);
  const start = slotToMinutes(leave.startTime);
  const end = slotToMinutes(leave.endTime);
  if (s === null || start === null || end === null) return false;
  return s >= start && s < end;
};

export const getAssignedActiveStaff = async (serviceId) => {
  return User.find({
    role: ROLES.STAFF,
    isActive: true,
    assignedServices: serviceId,
  })
    .select('name email')
    .sort({ name: 1 })
    .lean();
};

export const isSlotPastForToday = (
  dateKey,
  slot,
  nowDate = getTodayQueueDate(),
  nowMinutes = getCurrentMinutesInQueueTz()
) => {
  if (dateKey < nowDate) return true;
  if (dateKey > nowDate) return false;
  const startMins = slotToMinutes(slot);
  if (startMins === null) return true;
  return startMins <= nowMinutes;
};

/**
 * Finds staff IDs who previously completed visits for this customer on this service ("regular staff").
 */
const getRegularStaffIds = async (customerId, serviceId) => {
  if (!customerId) return new Set();
  const rows = await QueueToken.aggregate([
    {
      $match: {
        customerId,
        serviceId: (await Service.findById(serviceId).select('_id').lean())?._id,
        status: QUEUE_STATUS.COMPLETED,
        handledBy: { $ne: null },
      },
    },
    { $group: { _id: '$handledBy', count: { $sum: 1 } } },
  ]);
  return new Set(rows.map((r) => String(r._id)));
};

/**
 * Returns slot-by-slot availability for a service & date, including staff leaves,
 * regular-staff indicator, and alternative available staff options.
 */
export const getAvailabilityForDate = async ({
  serviceId,
  date,
  preferredStaffId = null,
  customerId = null,
}) => {
  const service = await Service.findById(serviceId).lean();
  if (!service || !service.isActive) {
    throw new ApiError(404, 'Service not found or inactive');
  }

  const today = getTodayQueueDate();
  const nowMinutes = getCurrentMinutesInQueueTz();
  const staffList = await getAssignedActiveStaff(serviceId);
  const staffIds = staffList.map((s) => s._id);

  const [leavesOnDate, allStaffBookings, totalBookedCount, regularIds, staffRatingRows] =
    await Promise.all([
      staffIds.length > 0
        ? StaffLeave.find({
            staffId: { $in: staffIds },
            date,
            status: 'Active',
          }).lean()
        : Promise.resolve([]),
      staffIds.length > 0
        ? Appointment.find({
            preferredStaffId: { $in: staffIds },
            appointmentDate: date,
            status: { $in: ACTIVE_QUEUE_STATUSES },
            timeSlot: { $in: BOOKING_TIME_SLOTS },
          })
            .select('preferredStaffId timeSlot')
            .lean()
        : Promise.resolve([]),
      Appointment.countDocuments({
        serviceId,
        appointmentDate: date,
        status: { $in: ACTIVE_QUEUE_STATUSES },
      }),
      getRegularStaffIds(customerId, serviceId),
      staffIds.length > 0
        ? Appointment.aggregate([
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
            { $match: { 'token.handledBy': { $in: staffIds } } },
            {
              $group: {
                _id: '$token.handledBy',
                avgRating: { $avg: '$rating' },
                ratingCount: { $sum: 1 },
              },
            },
          ])
        : Promise.resolve([]),
    ]);

  const staffRatingMap = new Map(staffRatingRows.map((r) => [String(r._id), r]));

  const capacityFull = totalBookedCount >= service.dailyCapacity;

  const leavesByStaff = new Map();
  for (const lv of leavesOnDate) {
    const key = String(lv.staffId);
    if (!leavesByStaff.has(key)) leavesByStaff.set(key, []);
    leavesByStaff.get(key).push(lv);
  }

  const bookedByStaff = new Map();
  for (const b of allStaffBookings) {
    const key = String(b.preferredStaffId);
    if (!bookedByStaff.has(key)) bookedByStaff.set(key, new Set());
    bookedByStaff.get(key).add(b.timeSlot);
  }

  const enrichedStaff = staffList.map((s) => {
    const key = String(s._id);
    const leaves = leavesByStaff.get(key) || [];
    const booked = bookedByStaff.get(key) || new Set();
    const onFullDayLeave = leaves.some((l) => l.isFullDay);
    const openSlotsCount = BOOKING_TIME_SLOTS.filter((slot) => {
      if (date < today || isSlotPastForToday(date, slot, today, nowMinutes)) return false;
      if (capacityFull) return false;
      if (leaves.some((l) => doesLeaveCoverSlot(l, slot))) return false;
      if (booked.has(slot)) return false;
      return true;
    }).length;

    const sr = staffRatingMap.get(key);
    return {
      _id: s._id,
      name: s.name,
      email: s.email,
      isRegularStaff: regularIds.has(key),
      onFullDayLeave,
      hasPartialLeave: !onFullDayLeave && leaves.length > 0,
      leaveWindows: leaves.map(formatLeaveWindow),
      openSlotsCount,
      avgRating: sr ? Math.round(sr.avgRating * 10) / 10 : 0,
      ratingCount: sr?.ratingCount || 0,
    };
  });

  let selectedStaff = null;
  let selectedLeaves = [];
  let selectedBookedSlots = new Set();

  if (preferredStaffId) {
    selectedStaff = enrichedStaff.find((s) => String(s._id) === String(preferredStaffId));
    if (!selectedStaff) {
      throw new ApiError(400, 'Selected staff member is not available for this service');
    }
    selectedLeaves = leavesByStaff.get(String(selectedStaff._id)) || [];
    selectedBookedSlots = bookedByStaff.get(String(selectedStaff._id)) || new Set();
  }

  const slots = BOOKING_TIME_SLOTS.map((slot) => {
    const label = formatSlotLabel(slot);
    if (date < today || isSlotPastForToday(date, slot, today, nowMinutes)) {
      return { slot, label, available: false, reason: 'Past time', onLeave: false };
    }
    if (capacityFull) {
      return { slot, label, available: false, reason: 'Daily capacity full', onLeave: false };
    }
    if (selectedStaff) {
      const coveringLeave = selectedLeaves.find((l) => doesLeaveCoverSlot(l, slot));
      if (coveringLeave) {
        return {
          slot,
          label,
          available: false,
          onLeave: true,
          reason: `${selectedStaff.name} is on leave (${formatLeaveWindow(coveringLeave)})`,
        };
      }
      if (selectedBookedSlots.has(slot)) {
        return {
          slot,
          label,
          available: false,
          onLeave: false,
          reason: `${selectedStaff.name} is already booked`,
        };
      }
    }
    return { slot, label, available: true, reason: '', onLeave: false };
  });

  const hasOpenToday = slots.some((s) => s.available);
  const nextAvailable = hasOpenToday
    ? []
    : await findNextAvailableSlots({
        serviceId,
        fromDate: date >= today ? addDaysToDateKey(date, 1) : today,
        preferredStaffId,
        limit: 5,
      });

  const alternativeStaff = enrichedStaff.filter(
    (s) =>
      (!selectedStaff || String(s._id) !== String(selectedStaff._id)) &&
      s.openSlotsCount > 0
  );

  const regularStaffOnLeave = enrichedStaff.filter(
    (s) => s.isRegularStaff && (s.onFullDayLeave || s.hasPartialLeave)
  );

  return {
    service: {
      _id: service._id,
      name: service.name,
      code: service.code,
      dailyCapacity: service.dailyCapacity,
    },
    date,
    today,
    closedOrFull: !hasOpenToday,
    staff: enrichedStaff,
    selectedStaff,
    alternativeStaff,
    regularStaffOnLeave,
    slots,
    nextAvailable,
  };
};

/**
 * Scans forward up to 14 days to find real open date + time slots (respecting staff leaves!).
 */
export const findNextAvailableSlots = async ({
  serviceId,
  fromDate = getTodayQueueDate(),
  preferredStaffId = null,
  limit = 5,
}) => {
  const today = getTodayQueueDate();
  const nowMinutes = getCurrentMinutesInQueueTz();
  const service = await Service.findById(serviceId).select('dailyCapacity isActive').lean();
  if (!service || !service.isActive) return [];

  const start = fromDate < today ? today : fromDate;
  const end = addDaysToDateKey(start, 13);

  const [staffBookings, staffLeaves, serviceBookings] = await Promise.all([
    preferredStaffId
      ? Appointment.find({
          preferredStaffId,
          appointmentDate: { $gte: start, $lte: end },
          status: { $in: ACTIVE_QUEUE_STATUSES },
          timeSlot: { $in: BOOKING_TIME_SLOTS },
        })
          .select('appointmentDate timeSlot')
          .lean()
      : Promise.resolve([]),
    preferredStaffId
      ? StaffLeave.find({
          staffId: preferredStaffId,
          date: { $gte: start, $lte: end },
          status: 'Active',
        }).lean()
      : Promise.resolve([]),
    Appointment.aggregate([
      {
        $match: {
          serviceId: service._id,
          appointmentDate: { $gte: start, $lte: end },
          status: { $in: ACTIVE_QUEUE_STATUSES },
        },
      },
      { $group: { _id: '$appointmentDate', count: { $sum: 1 } } },
    ]),
  ]);

  const busyKeys = new Set(staffBookings.map((b) => `${b.appointmentDate}|${b.timeSlot}`));
  const leavesByDate = new Map();
  for (const lv of staffLeaves) {
    if (!leavesByDate.has(lv.date)) leavesByDate.set(lv.date, []);
    leavesByDate.get(lv.date).push(lv);
  }
  const capacityByDate = new Map(serviceBookings.map((r) => [r._id, r.count]));
  const suggestions = [];

  for (let i = 0; i < 14 && suggestions.length < limit; i++) {
    const dateKey = addDaysToDateKey(start, i);
    if ((capacityByDate.get(dateKey) || 0) >= service.dailyCapacity) continue;
    const dayLeaves = leavesByDate.get(dateKey) || [];

    for (const slot of BOOKING_TIME_SLOTS) {
      if (isSlotPastForToday(dateKey, slot, today, nowMinutes)) continue;
      if (preferredStaffId && busyKeys.has(`${dateKey}|${slot}`)) continue;
      if (preferredStaffId && dayLeaves.some((l) => doesLeaveCoverSlot(l, slot))) continue;
      suggestions.push({
        date: dateKey,
        slot,
        label: formatSlotLabel(slot),
      });
      if (suggestions.length >= limit) break;
    }
  }

  return suggestions;
};
