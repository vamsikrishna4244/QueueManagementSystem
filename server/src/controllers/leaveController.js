import {
  Appointment,
  Notification,
  QueueToken,
  StaffAttendance,
  StaffLeave,
  User,
} from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { ACTIVE_QUEUE_STATUSES, QUEUE_STATUS, ROLES } from '../utils/constants.js';
import {
  formatSlotLabel,
  getTodayQueueDate,
  slotToMinutes,
} from '../utils/dateHelper.js';
import { logActivity } from '../utils/auditLogger.js';
import {
  ANNUAL_LEAVE_QUOTA,
  ALL_HOLIDAYS,
  getHolidayByDate,
} from '../utils/holidays.js';

// Per-staff-date async mutex so concurrent double-clicks cannot bypass overlap checks
const leaveLocks = new Map();
const withStaffDateLock = async (key, fn) => {
  const prev = leaveLocks.get(key) || Promise.resolve();
  let release;
  const next = new Promise((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => next);
  leaveLocks.set(key, chained);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (leaveLocks.get(key) === chained) {
      leaveLocks.delete(key);
    }
  }
};

const formatLeaveWindow = (leave) =>
  leave.isFullDay
    ? 'Full day'
    : `${formatSlotLabel(leave.startTime)} – ${formatSlotLabel(leave.endTime)}`;

const doesLeaveCoverSlot = (leave, slot) => {
  if (leave.isFullDay) return true;
  if (!slot) return false;
  const s = slotToMinutes(slot);
  const start = slotToMinutes(leave.startTime);
  const end = slotToMinutes(leave.endTime);
  if (s === null || start === null || end === null) return false;
  return s >= start && s < end;
};

export const applyLeave = asyncHandler(async (req, res) => {
  const { date, isFullDay = true, startTime = '', endTime = '', reason = '' } = req.body;
  const today = getTodayQueueDate();

  if (date < today) {
    throw new ApiError(400, 'Cannot apply for leave on a past date');
  }

  let sTime = '';
  let eTime = '';
  if (!isFullDay) {
    const startMins = slotToMinutes(startTime);
    const endMins = slotToMinutes(endTime);
    if (startMins === null || endMins === null) {
      throw new ApiError(400, 'Please provide valid startTime and endTime (HH:MM)');
    }
    if (endMins <= startMins) {
      throw new ApiError(400, 'End time must be after start time');
    }
    sTime = startTime;
    eTime = endTime;
  }

  let leave;
  try {
    leave = await withStaffDateLock(`${req.user._id}:${date}`, async () => {
      if (isFullDay) {
        const activeHandledToken = await QueueToken.findOne({
          handledBy: req.user._id,
          queueDate: date,
          status: { $in: [QUEUE_STATUS.CALLED, QUEUE_STATUS.SERVING] },
        })
          .select('displayCode status')
          .lean();
        if (activeHandledToken) {
          throw new ApiError(
            409,
            `Cannot apply full-day leave while actively handling token ${activeHandledToken.displayCode} (${activeHandledToken.status}). Complete or skip it first.`
          );
        }

        const presentRecord = await StaffAttendance.findOne({
          staffId: req.user._id,
          date,
          status: 'Present',
        }).lean();
        if (presentRecord) {
          throw new ApiError(
            409,
            `You are already marked Present on ${date}. Ask reception to update attendance before applying full-day leave.`
          );
        }
      }

      const holiday = getHolidayByDate(date);
      if (holiday) {
        throw new ApiError(
          409,
          `${date} is already a public holiday (${holiday.name}). You do not need to apply for leave.`
        );
      }

      // Check existing active leaves on the same date to block duplicates/overlaps and prevent quota double-counting
      const existingLeaves = await StaffLeave.find({
        staffId: req.user._id,
        date,
        status: 'Active',
      });

      if (existingLeaves.some((l) => l.isFullDay)) {
        throw new ApiError(409, `You already have full-day leave recorded on ${date}`);
      }

      if (!isFullDay) {
        const newStart = slotToMinutes(sTime);
        const newEnd = slotToMinutes(eTime);
        const overlapping = existingLeaves.find((l) => {
          if (l.isFullDay) return true;
          const exStart = slotToMinutes(l.startTime);
          const exEnd = slotToMinutes(l.endTime);
          return newStart < exEnd && newEnd > exStart;
        });
        if (overlapping) {
          throw new ApiError(
            409,
            `This leave overlaps with your existing leave (${formatLeaveWindow(overlapping)}) on ${date}.`
          );
        }
      } else if (existingLeaves.length > 0) {
        // Full-day leave supersedes earlier partial-day leaves so quota counts exactly 1.0 (not 1.5!)
        await StaffLeave.updateMany(
          { _id: { $in: existingLeaves.map((l) => l._id) } },
          { $set: { status: 'Cancelled', cancelledBy: req.user._id } }
        );
      }

      return StaffLeave.create({
        staffId: req.user._id,
        date,
        isFullDay: Boolean(isFullDay),
        startTime: sTime,
        endTime: eTime,
        reason,
        status: 'Active',
      });
    });
  } catch (err) {
    if (err.code === 11000) {
      throw new ApiError(409, `You already have full-day leave recorded on ${date}`);
    }
    throw err;
  }

  const windowLabel = formatLeaveWindow(leave);

  // Notify customers who already have active bookings preferring this staff during the leave window
  const existingBookings = await Appointment.find({
    preferredStaffId: req.user._id,
    appointmentDate: date,
    status: { $in: ACTIVE_QUEUE_STATUSES },
  })
    .populate('serviceId', 'name')
    .populate('tokenId', 'displayCode')
    .lean();

  const affected = existingBookings.filter((b) => doesLeaveCoverSlot(leave, b.timeSlot));
  await Promise.all(
    affected.map((appt) =>
      Notification.create({
        userId: appt.customerId,
        title: `Staff Unavailable: ${req.user.name}`,
        message: `${req.user.name} is on leave on ${date} (${windowLabel}). Please reschedule ${
          appt.tokenId?.displayCode || 'your appointment'
        } or choose another available staff member.`,
        type: 'warning',
      }).catch(() => {})
    )
  );

  await logActivity({
    actor: req.user,
    action: 'staff.leave_applied',
    targetType: 'StaffLeave',
    targetId: leave._id,
    summary: `${req.user.name} added leave on ${date} (${windowLabel})${
      affected.length ? ` — notified ${affected.length} customer(s)` : ''
    }`,
  });

  const year = date.slice(0, 4);
  const yearLeaves = await StaffLeave.find({
    staffId: req.user._id,
    status: 'Active',
    date: { $regex: `^${year}-` },
  }).select('isFullDay').lean();
  const usedLeavesYear = yearLeaves.reduce((sum, lv) => sum + (lv.isFullDay ? 1 : 0.5), 0);
  const overQuota = usedLeavesYear > ANNUAL_LEAVE_QUOTA;

  res.status(201).json({
    success: true,
    message: affected.length
      ? `Leave applied for ${date} (${windowLabel}). Notified ${affected.length} affected customer(s).${overQuota ? ' Note: this exceeds your annual paid leave quota.' : ''}`
      : `Leave applied for ${date} (${windowLabel}).${overQuota ? ' Note: this exceeds your annual paid leave quota.' : ''}`,
    data: {
      leave: leave.toJSON(),
      affectedAppointmentsCount: affected.length,
      overQuota,
      usedLeavesYear,
    },
  });
});

export const listMyLeaves = asyncHandler(async (req, res) => {
  const year = String(req.query.year || getTodayQueueDate().slice(0, 4));
  const leaves = await StaffLeave.find({ staffId: req.user._id })
    .sort({ date: -1, createdAt: -1 })
    .limit(100)
    .lean();

  const usedLeaves = leaves.reduce((sum, lv) => {
    if (lv.status !== 'Active' || !lv.date.startsWith(year)) return sum;
    return sum + (lv.isFullDay ? 1 : 0.5);
  }, 0);

  const remainingLeaves = Math.max(0, ANNUAL_LEAVE_QUOTA - usedLeaves);

  res.status(200).json({
    success: true,
    data: {
      quota: {
        year,
        totalLeaves: ANNUAL_LEAVE_QUOTA,
        usedLeaves,
        remainingLeaves,
      },
      holidays: ALL_HOLIDAYS,
      leaves: leaves.map((l) => ({ ...l, windowLabel: formatLeaveWindow(l) })),
    },
  });
});

export const listAllLeaves = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.staffId) filter.staffId = req.query.staffId;
  if (req.query.status) filter.status = req.query.status;

  if (req.query.startDate || req.query.endDate) {
    filter.date = {};
    if (req.query.startDate) filter.date.$gte = req.query.startDate;
    if (req.query.endDate) filter.date.$lte = req.query.endDate;
  } else if (req.query.date) {
    filter.date = req.query.date;
  }

  const isAdminViewer = req.user.role === ROLES.ADMIN;
  const teamRoles = isAdminViewer ? [ROLES.STAFF, ROLES.RECEPTIONIST] : [ROLES.STAFF];

  const [staffMembers, allActiveYearLeaves, leavesRaw] = await Promise.all([
    User.find({ role: { $in: teamRoles } })
      .select('name email role isActive assignedServices')
      .populate('assignedServices', 'name code')
      .sort({ name: 1 })
      .lean(),
    StaffLeave.find().lean(),
    StaffLeave.find(filter)
      .sort({ date: -1, createdAt: -1 })
      .limit(300)
      .populate('staffId', 'name email role')
      .lean(),
  ]);

  const leaves = isAdminViewer
    ? leavesRaw
    : leavesRaw.filter((l) => l.staffId?.role === ROLES.STAFF || !l.staffId?.role);

  const currentYear = getTodayQueueDate().slice(0, 4);
  const staffSummary = staffMembers.map((st) => {
    const mine = allActiveYearLeaves.filter((lv) => String(lv.staffId) === String(st._id));
    const activeMine = mine.filter((lv) => lv.status === 'Active');
    const usedThisYear = activeMine
      .filter((lv) => lv.date.startsWith(currentYear))
      .reduce((sum, lv) => sum + (lv.isFullDay ? 1 : 0.5), 0);
    const totalUsedAll = activeMine.reduce((sum, lv) => sum + (lv.isFullDay ? 1 : 0.5), 0);
    const upcomingCount = activeMine.filter((lv) => lv.date >= getTodayQueueDate()).length;

    return {
      staffId: st._id,
      name: st.name,
      email: st.email,
      role: st.role,
      isActive: st.isActive,
      services: st.assignedServices || [],
      totalQuota: ANNUAL_LEAVE_QUOTA,
      usedThisYear,
      remainingThisYear: Math.max(0, ANNUAL_LEAVE_QUOTA - usedThisYear),
      totalUsedAll,
      activeCount: activeMine.length,
      cancelledCount: mine.filter((lv) => lv.status === 'Cancelled').length,
      fullDayCount: activeMine.filter((lv) => lv.isFullDay).length,
      partialDayCount: activeMine.filter((lv) => !lv.isFullDay).length,
      upcomingCount,
    };
  });

  res.status(200).json({
    success: true,
    data: {
      year: currentYear,
      annualQuota: ANNUAL_LEAVE_QUOTA,
      staffSummary,
      leaves: leaves.map((l) => ({ ...l, windowLabel: formatLeaveWindow(l) })),
    },
  });
});

export const cancelLeave = asyncHandler(async (req, res) => {
  const leave = await StaffLeave.findById(req.params.id).populate('staffId', 'name');
  if (!leave) {
    throw new ApiError(404, 'Leave record not found');
  }

  const isOwner = String(leave.staffId._id || leave.staffId) === String(req.user._id);
  const isAdmin = req.user.role === ROLES.ADMIN;
  if (!isOwner && !isAdmin) {
    throw new ApiError(403, 'You are not allowed to cancel this leave');
  }
  if (leave.status === 'Cancelled') {
    throw new ApiError(409, 'Leave is already cancelled');
  }
  if (leave.date < getTodayQueueDate()) {
    throw new ApiError(409, 'Cannot cancel a past leave');
  }

  const updated = await StaffLeave.findOneAndUpdate(
    { _id: leave._id, status: 'Active' },
    { $set: { status: 'Cancelled', cancelledBy: req.user._id } },
    { new: true }
  );
  if (!updated) {
    throw new ApiError(409, 'Leave is already cancelled');
  }

  await logActivity({
    actor: req.user,
    action: 'staff.leave_cancelled',
    targetType: 'StaffLeave',
    targetId: updated._id,
    summary: `Cancelled leave for ${leave.staffId?.name || 'staff'} on ${updated.date}`,
  });

  res.status(200).json({
    success: true,
    message: 'Leave cancelled successfully',
    data: { leave: updated.toJSON() },
  });
});
