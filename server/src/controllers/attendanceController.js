import { StaffAttendance, StaffLeave, User } from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { ROLES } from '../utils/constants.js';
import {
  getTodayQueueDate,
  isValidQueueDate,
  isValidQueueMonth,
} from '../utils/dateHelper.js';
import { ALL_HOLIDAYS, getHolidayByDate } from '../utils/holidays.js';
import { logActivity } from '../utils/auditLogger.js';

const pad2 = (n) => String(n).padStart(2, '0');

/**
 * Admin / Reception marks a staff member Present or Absent.
 * Strictly blocks marking Present on public holidays or active full-day leave.
 */
export const markStaffAttendance = asyncHandler(async (req, res) => {
  const { staffId, date = getTodayQueueDate(), status, notes = '' } = req.body;

  if (!isValidQueueDate(date)) {
    throw new ApiError(400, 'date must be a valid YYYY-MM-DD date');
  }
  if (date > getTodayQueueDate()) {
    throw new ApiError(400, 'Cannot mark attendance for a future date');
  }
  if (!['Present', 'Absent'].includes(status)) {
    throw new ApiError(400, 'status must be Present or Absent');
  }

  const staff = await User.findOne({
    _id: staffId,
    role: { $in: [ROLES.STAFF, ROLES.RECEPTIONIST] },
  }).select('name email role isActive');
  if (!staff) {
    throw new ApiError(404, 'Staff member not found');
  }
  // Strictly forbid self check-in/absent marking for everyone
  if (String(staff._id) === String(req.user._id)) {
    throw new ApiError(403, 'You cannot mark your own attendance. Only Admin can mark receptionist attendance.');
  }
  // Receptionists can only mark service staff; only Admin can mark receptionists
  if (req.user.role === ROLES.RECEPTIONIST && staff.role !== ROLES.STAFF) {
    throw new ApiError(403, 'Only Admin can mark receptionist attendance.');
  }
  if (!staff.isActive && status === 'Present') {
    throw new ApiError(409, 'Cannot mark a deactivated staff member as Present');
  }

  const holiday = getHolidayByDate(date);
  if (holiday && status === 'Present') {
    throw new ApiError(
      409,
      `${date} is a holiday (${holiday.name}). Staff cannot be marked Present on a holiday.`
    );
  }

  if (status === 'Present') {
    const activeFullLeave = await StaffLeave.findOne({
      staffId: staff._id,
      date,
      isFullDay: true,
      status: 'Active',
    }).lean();

    if (activeFullLeave) {
      throw new ApiError(
        409,
        `${staff.name} is on full-day leave on ${date}. Revoke the leave before marking Present.`
      );
    }
  }

  const existing = await StaffAttendance.findOne({ staffId: staff._id, date });
  const update = {
    status,
    notes: String(notes || '').trim(),
    markedBy: req.user._id,
  };

  if (status === 'Present') {
    update.checkInAt = existing?.checkInAt || new Date();
  } else {
    update.checkInAt = null;
    update.checkOutAt = null;
    update.totalHours = 0;
  }

  const record = await StaffAttendance.findOneAndUpdate(
    { staffId: staff._id, date },
    { $set: update },
    { new: true, upsert: true }
  )
    .populate('staffId', 'name email')
    .populate('markedBy', 'name role');

  await logActivity({
    actor: req.user,
    action: 'attendance.marked',
    targetType: 'StaffAttendance',
    targetId: record._id,
    summary: `Marked ${staff.name} as ${status} on ${date}`,
  });

  res.status(200).json({
    success: true,
    message: `Marked ${staff.name} as ${status} for ${date}.`,
    data: { record: record.toJSON() },
  });
});

/**
 * Admin / Reception records check-out for a staff member marked Present.
 */
export const checkOutStaffAttendance = asyncHandler(async (req, res) => {
  const record = await StaffAttendance.findById(req.params.id).populate('staffId', 'name email role');
  if (!record) {
    throw new ApiError(404, 'Attendance record not found');
  }
  if (String(record.staffId?._id) === String(req.user._id)) {
    throw new ApiError(403, 'You cannot check yourself out. Only Admin can record receptionist check-out.');
  }
  if (req.user.role === ROLES.RECEPTIONIST && record.staffId?.role !== ROLES.STAFF) {
    throw new ApiError(403, 'Only Admin can check out a receptionist.');
  }
  if (record.status !== 'Present' || !record.checkInAt) {
    throw new ApiError(400, 'Staff member must be checked in (Present) before check-out');
  }
  if (record.checkOutAt) {
    throw new ApiError(409, 'Staff member is already checked out for this day');
  }

  const now = new Date();
  const rawHours = (now.getTime() - record.checkInAt.getTime()) / 3600000;
  if (rawHours > 24) {
    throw new ApiError(
      409,
      `Check-in from ${record.date} is over 24 hours old (${Math.round(rawHours)}h). Record a manual attendance correction instead of checking out now.`
    );
  }
  const diffHours = Math.max(0, Math.round(rawHours * 100) / 100);

  record.checkOutAt = now;
  record.totalHours = diffHours;
  record.markedBy = req.user._id;
  await record.save();

  await logActivity({
    actor: req.user,
    action: 'attendance.checkout',
    targetType: 'StaffAttendance',
    targetId: record._id,
    summary: `Checked out ${record.staffId?.name || 'staff'} on ${record.date} (${diffHours}h)`,
  });

  res.status(200).json({
    success: true,
    message: `Checked out ${record.staffId?.name || 'staff'} (${diffHours} hrs logged).`,
    data: { record: record.toJSON() },
  });
});

/**
 * Admin / Reception manually corrects a missed check-out (>24h old) using HH:MM on the attendance date.
 */
export const correctStaffCheckOut = asyncHandler(async (req, res) => {
  const { checkOutTime, notes = '' } = req.body;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(checkOutTime || ''))) {
    throw new ApiError(400, 'checkOutTime must be a valid HH:MM (24-hour) time');
  }

  const record = await StaffAttendance.findById(req.params.id).populate('staffId', 'name email role');
  if (!record) {
    throw new ApiError(404, 'Attendance record not found');
  }
  if (String(record.staffId?._id) === String(req.user._id)) {
    throw new ApiError(403, 'You cannot edit your own check-out time. Only Admin can correct receptionist attendance.');
  }
  if (req.user.role === ROLES.RECEPTIONIST && record.staffId?.role !== ROLES.STAFF) {
    throw new ApiError(403, 'Only Admin can correct receptionist check-out.');
  }
  if (record.status !== 'Present' || !record.checkInAt) {
    throw new ApiError(400, 'Staff member must be marked Present with a check-in time first');
  }

  // Interpret checkOutTime in the configured queue timezone offset (Asia/Kolkata = +05:30)
  const tzOffset = process.env.QUEUE_TZ_OFFSET || '+05:30';
  const corrected = new Date(`${record.date}T${checkOutTime}:00${tzOffset}`);
  if (Number.isNaN(corrected.getTime())) {
    throw new ApiError(400, 'Invalid check-out date/time');
  }

  const diffHours = (corrected.getTime() - record.checkInAt.getTime()) / 3600000;
  if (diffHours < 0) {
    throw new ApiError(400, 'Corrected check-out time must be after check-in time');
  }
  if (diffHours > 16) {
    throw new ApiError(400, 'Single-day shift duration cannot exceed 16 hours');
  }

  const roundedHours = Math.round(diffHours * 100) / 100;
  record.checkOutAt = corrected;
  record.totalHours = roundedHours;
  record.markedBy = req.user._id;
  if (String(notes || '').trim()) {
    record.notes = String(notes).trim().slice(0, 150);
  }
  await record.save();

  await logActivity({
    actor: req.user,
    action: 'attendance.checkout_corrected',
    targetType: 'StaffAttendance',
    targetId: record._id,
    summary: `Corrected check-out for ${record.staffId?.name || 'staff'} on ${record.date} to ${checkOutTime} (${roundedHours}h)`,
  });

  res.status(200).json({
    success: true,
    message: `Corrected check-out for ${record.staffId?.name || 'staff'} to ${checkOutTime} (${roundedHours} hrs).`,
    data: { record: record.toJSON() },
  });
});

/**
 * Read-only attendance view for Staff (supports ?month=YYYY-MM OR ?startDate=&endDate= custom range).
 */
export const getMyAttendance = asyncHandler(async (req, res) => {
  const today = getTodayQueueDate();
  const { startDate: qStart, endDate: qEnd } = req.query;
  let startDate;
  let endDate;
  let month = today.slice(0, 7);

  if (qStart && qEnd) {
    if (!isValidQueueDate(qStart) || !isValidQueueDate(qEnd)) {
      throw new ApiError(400, 'startDate and endDate must be valid YYYY-MM-DD dates');
    }
    if (qStart > qEnd) {
      throw new ApiError(400, 'startDate cannot be after endDate');
    }
    const diffDays =
      Math.floor(
        (new Date(`${qEnd}T00:00:00Z`) - new Date(`${qStart}T00:00:00Z`)) /
          86400000
      ) + 1;
    if (diffDays > 366) {
      throw new ApiError(400, 'Custom date range cannot exceed 366 days');
    }
    startDate = qStart;
    endDate = qEnd;
    month = '';
  } else {
    if (req.query.month && !isValidQueueMonth(req.query.month)) {
      throw new ApiError(400, 'month must be a valid YYYY-MM month (01-12)');
    }
    month = req.query.month || today.slice(0, 7);
    const [year, monthNum] = month.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
    startDate = `${month}-01`;
    endDate = `${month}-${pad2(daysInMonth)}`;
  }

  const effectiveEnd = endDate < today ? endDate : today;

  const [attendanceDocs, leaveDocs] = await Promise.all([
    StaffAttendance.find({
      staffId: req.user._id,
      date: { $gte: startDate, $lte: endDate },
    }).lean(),
    StaffLeave.find({
      staffId: req.user._id,
      date: { $gte: startDate, $lte: endDate },
      status: 'Active',
    }).lean(),
  ]);

  const attMap = new Map(attendanceDocs.map((d) => [d.date, d]));
  const leaveMap = new Map(leaveDocs.map((lv) => [lv.date, lv]));

  const records = [];
  let presentDays = 0;
  let absentDays = 0;
  let leaveDays = 0;
  let holidayDays = 0;
  let totalHours = 0;

  if (startDate <= effectiveEnd) {
    const cursor = new Date(`${effectiveEnd}T00:00:00Z`);
    const startObj = new Date(`${startDate}T00:00:00Z`);
    let safety = 0;

    while (cursor >= startObj && safety < 370) {
      safety += 1;
      const dateKey = cursor.toISOString().slice(0, 10);
      const att = attMap.get(dateKey);
      const lv = leaveMap.get(dateKey);
      const holiday = getHolidayByDate(dateKey);

      let status = 'Absent';
      let note = '';
      if (holiday) {
        status = 'Holiday';
        holidayDays += 1;
        note = holiday.name;
      } else if (att && att.status === 'Present') {
        status = 'Present';
        presentDays += 1;
        totalHours += att.totalHours || 0;
        note = att.notes || '';
      } else if (att && att.status === 'Absent') {
        status = 'Absent';
        absentDays += 1;
        note = att.notes || '';
      } else if (lv && lv.isFullDay) {
        status = 'On Leave';
        leaveDays += 1;
        note = lv.reason || 'Full-day leave';
      } else if (lv && !lv.isFullDay) {
        status = 'Partial Leave';
        leaveDays += 0.5;
        note = lv.reason || `${lv.startTime}–${lv.endTime}`;
      } else if (dateKey === today) {
        status = 'Pending Reception';
      } else {
        status = 'Absent';
        absentDays += 1;
      }

      records.push({
        date: dateKey,
        status,
        checkInAt: att?.checkInAt || null,
        checkOutAt: att?.checkOutAt || null,
        missedCheckOut: Boolean(
          att?.status === 'Present' &&
            att?.checkInAt &&
            !att?.checkOutAt &&
            Date.now() - new Date(att.checkInAt).getTime() > 24 * 3600000
        ),
        totalHours: att?.totalHours || 0,
        note,
      });

      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
  }

  const rangeHolidays = ALL_HOLIDAYS.filter(
    (h) => h.date >= startDate && h.date <= endDate
  );

  res.status(200).json({
    success: true,
    data: {
      month,
      startDate,
      endDate,
      today,
      todayRecord: attMap.get(today) || null,
      todayHoliday: getHolidayByDate(today),
      summary: {
        presentDays,
        absentDays,
        leaveDays,
        holidayDays,
        totalHours: Math.round(totalHours * 100) / 100,
      },
      holidays: rangeHolidays,
      records,
    },
  });
});

/**
 * Admin / Reception daily roster showing all staff + holiday/leave status.
 */
export const listAllAttendance = asyncHandler(async (req, res) => {
  const date = req.query.date || getTodayQueueDate();
  if (!isValidQueueDate(date)) {
    throw new ApiError(400, 'date must be a valid YYYY-MM-DD date');
  }

  const isAdminViewer = req.user.role === ROLES.ADMIN;
  const targetRoles = isAdminViewer ? [ROLES.STAFF, ROLES.RECEPTIONIST] : [ROLES.STAFF];

  const [staffList, attendanceDocs, leaveDocs] = await Promise.all([
    User.find({ role: { $in: targetRoles }, isActive: true })
      .select('name email role assignedServices')
      .populate('assignedServices', 'name code')
      .sort({ role: 1, name: 1 })
      .lean(),
    StaffAttendance.find({ date }).populate('markedBy', 'name role').lean(),
    StaffLeave.find({ date, status: 'Active' }).lean(),
  ]);

  const holiday = getHolidayByDate(date);
  const attMap = new Map(attendanceDocs.map((a) => [String(a.staffId), a]));
  const leaveMap = new Map();
  for (const lv of leaveDocs) {
    const key = String(lv.staffId);
    if (!leaveMap.has(key)) leaveMap.set(key, []);
    leaveMap.get(key).push(lv);
  }

  const roster = staffList.map((staff) => {
    const key = String(staff._id);
    const record = attMap.get(key) || null;
    const leaves = leaveMap.get(key) || [];
    const onFullDayLeave = leaves.some((l) => l.isFullDay);
    const missedCheckOut = Boolean(
      record?.status === 'Present' &&
        record?.checkInAt &&
        !record?.checkOutAt &&
        Date.now() - new Date(record.checkInAt).getTime() > 24 * 3600000
    );
    return {
      staff,
      record,
      missedCheckOut,
      onFullDayLeave,
      leaves,
    };
  });

  res.status(200).json({
    success: true,
    data: {
      date,
      holiday,
      holidays: ALL_HOLIDAYS,
      roster,
    },
  });
});

/**
 * Admin / Reception bulk check-out for all remaining staff currently checked in today (<=24h).
 */
export const checkOutAllRemaining = asyncHandler(async (req, res) => {
  const date = req.body?.date || getTodayQueueDate();
  if (!isValidQueueDate(date)) {
    throw new ApiError(400, 'date must be a valid YYYY-MM-DD date');
  }

  const openRecords = await StaffAttendance.find({
    date,
    status: 'Present',
    checkInAt: { $ne: null },
    checkOutAt: null,
  }).populate('staffId', 'name role');

  const now = new Date();
  let checkedOutCount = 0;
  let skippedStaleCount = 0;

  for (const rec of openRecords) {
    // Receptionists only bulk check-out service staff (never themselves or fellow receptionists)
    if (
      String(rec.staffId?._id) === String(req.user._id) ||
      (req.user.role === ROLES.RECEPTIONIST && rec.staffId?.role !== ROLES.STAFF)
    ) {
      continue;
    }
    const rawHours = (now.getTime() - rec.checkInAt.getTime()) / 3600000;
    if (rawHours > 24) {
      skippedStaleCount += 1;
      continue;
    }
    rec.checkOutAt = now;
    rec.totalHours = Math.max(0, Math.round(rawHours * 100) / 100);
    rec.markedBy = req.user._id;
    await rec.save();
    checkedOutCount += 1;
  }

  if (checkedOutCount > 0) {
    await logActivity({
      actor: req.user,
      action: 'attendance.bulk_checkout',
      targetType: 'StaffAttendance',
      targetId: date,
      summary: `Bulk checked out ${checkedOutCount} staff member(s) for ${date}`,
    });
  }

  res.status(200).json({
    success: true,
    message:
      checkedOutCount > 0
        ? `Checked out ${checkedOutCount} staff member(s) for ${date}.${
            skippedStaleCount ? ` (${skippedStaleCount} stale check-in skipped for manual fix.)` : ''
          }`
        : skippedStaleCount
          ? `No current shifts to check out (${skippedStaleCount} stale >24h check-in requires manual correction).`
          : `All staff are already checked out for ${date}.`,
    data: { checkedOutCount, skippedStaleCount },
  });
});

/**
 * Admin / Reception full attendance history across a date range with filters & summary KPIs.
 */
export const getAttendanceHistory = asyncHandler(async (req, res) => {
  const today = getTodayQueueDate();
  const defaultStart = new Date(`${today}T00:00:00Z`);
  defaultStart.setUTCDate(defaultStart.getUTCDate() - 30);

  const startDate = req.query.startDate || defaultStart.toISOString().slice(0, 10);
  const endDate = req.query.endDate || today;

  if (!isValidQueueDate(startDate) || !isValidQueueDate(endDate)) {
    throw new ApiError(400, 'startDate and endDate must be valid YYYY-MM-DD dates');
  }
  if (startDate > endDate) {
    throw new ApiError(400, 'startDate cannot be after endDate');
  }
  const diffDays =
    Math.floor((new Date(`${endDate}T00:00:00Z`) - new Date(`${startDate}T00:00:00Z`)) / 86400000) + 1;
  if (diffDays > 366) {
    throw new ApiError(400, 'Date range cannot exceed 366 days');
  }

  const filter = { date: { $gte: startDate, $lte: endDate } };
  if (req.query.staffId) filter.staffId = req.query.staffId;
  if (req.query.status === 'Present' || req.query.status === 'Absent') {
    filter.status = req.query.status;
  }

  const isAdminViewer = req.user.role === ROLES.ADMIN;
  const targetRoles = isAdminViewer ? [ROLES.STAFF, ROLES.RECEPTIONIST] : [ROLES.STAFF];

  const [staffList, docs] = await Promise.all([
    User.find({ role: { $in: targetRoles } }).select('name email role isActive').sort({ name: 1 }).lean(),
    StaffAttendance.find(filter)
      .sort({ date: -1, createdAt: -1 })
      .populate('staffId', 'name email role')
      .populate('markedBy', 'name role')
      .lean(),
  ]);

  const scopedDocs = isAdminViewer
    ? docs
    : docs.filter((d) => d.staffId?.role === ROLES.STAFF);

  let records = scopedDocs.map((d) => {
    const missedCheckOut = Boolean(
      d.status === 'Present' &&
        d.checkInAt &&
        !d.checkOutAt &&
        Date.now() - new Date(d.checkInAt).getTime() > 24 * 3600000
    );
    return {
      _id: d._id,
      date: d.date,
      staff: d.staffId ? { _id: d.staffId._id, name: d.staffId.name, email: d.staffId.email } : null,
      markedBy: d.markedBy ? { name: d.markedBy.name, role: d.markedBy.role } : null,
      status: d.status,
      checkInAt: d.checkInAt || null,
      checkOutAt: d.checkOutAt || null,
      totalHours: d.totalHours || 0,
      missedCheckOut,
      notes: d.notes || '',
    };
  });

  if (req.query.status === 'Missed') {
    records = records.filter((r) => r.missedCheckOut);
  }

  const summary = records.reduce(
    (acc, r) => {
      acc.totalRecords += 1;
      if (r.status === 'Present') acc.presentCount += 1;
      if (r.status === 'Absent') acc.absentCount += 1;
      if (r.missedCheckOut) acc.missedCheckOuts += 1;
      acc.totalHours += r.totalHours || 0;
      return acc;
    },
    { totalRecords: 0, presentCount: 0, absentCount: 0, missedCheckOuts: 0, totalHours: 0 }
  );
  summary.totalHours = Math.round(summary.totalHours * 100) / 100;

  res.status(200).json({
    success: true,
    data: {
      startDate,
      endDate,
      summary,
      staffList,
      records,
    },
  });
});
