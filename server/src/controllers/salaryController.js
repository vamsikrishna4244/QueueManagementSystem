import { Notification, StaffSalary, User } from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { ROLES } from '../utils/constants.js';
import { logActivity } from '../utils/auditLogger.js';

import { isValidQueueMonth } from '../utils/dateHelper.js';

export const getMySalaries = asyncHandler(async (req, res) => {
  const salaries = await StaffSalary.find({ staffId: req.user._id })
    .sort({ month: -1, createdAt: -1 })
    .lean();

  const credited = salaries.filter((s) => s.status === 'Credited');
  const totalCredited = credited.reduce((sum, s) => sum + (s.netSalary || 0), 0);
  const latestCredited = credited
    .slice()
    .sort((a, b) => new Date(b.creditedAt || 0) - new Date(a.creditedAt || 0))[0];

  res.status(200).json({
    success: true,
    data: {
      summary: {
        latestNetSalary: salaries[0]?.netSalary ?? 0,
        latestMonth: salaries[0]?.month || null,
        totalCredited,
        creditedCount: credited.length,
        pendingCount: salaries.length - credited.length,
        lastCreditedAt: latestCredited?.creditedAt || null,
      },
      salaries,
    },
  });
});

export const listAllSalaries = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.month) filter.month = req.query.month;
  if (req.query.staffId) filter.staffId = req.query.staffId;
  if (req.query.status) filter.status = req.query.status;

  const salaries = await StaffSalary.find(filter)
    .sort({ month: -1, createdAt: -1 })
    .populate('staffId', 'name email')
    .populate('processedBy', 'name')
    .lean();

  res.status(200).json({
    success: true,
    data: { salaries },
  });
});

export const upsertSalary = asyncHandler(async (req, res) => {
  const {
    staffId,
    month,
    baseSalary,
    bonus = 0,
    deductions = 0,
    notes = '',
    transactionRef = '',
    creditNow = false,
  } = req.body;

  if (!isValidQueueMonth(month)) {
    throw new ApiError(400, 'month must be a valid YYYY-MM month (01-12)');
  }

  const staff = await User.findOne({
    _id: staffId,
    role: { $in: [ROLES.STAFF, ROLES.RECEPTIONIST] },
  }).select('name email role');
  if (!staff) {
    throw new ApiError(404, 'Staff member not found');
  }

  const netSalary = Number(baseSalary) + Number(bonus) - Number(deductions);
  if (netSalary < 0) {
    throw new ApiError(400, 'Deductions cannot exceed base salary plus bonus');
  }

  const existing = await StaffSalary.findOne({ staffId: staff._id, month }).select('status').lean();
  if (existing?.status === 'Credited') {
    throw new ApiError(409, `Salary for ${staff.name} (${month}) is already credited and locked.`);
  }

  const willCredit = Boolean(creditNow);

  const updateFields = {
    baseSalary: Number(baseSalary),
    bonus: Number(bonus),
    deductions: Number(deductions),
    netSalary,
    notes: String(notes || '').trim(),
    processedBy: req.user._id,
  };

  if (willCredit) {
    updateFields.status = 'Credited';
    updateFields.creditedAt = new Date();
    updateFields.transactionRef =
      String(transactionRef || '').trim() || `TXN-${month.replace('-', '')}-${Date.now().toString().slice(-5)}`;
  } else {
    updateFields.status = 'Pending';
  }

  let salary;
  try {
    salary = await StaffSalary.findOneAndUpdate(
      { staffId: staff._id, month, status: { $ne: 'Credited' } },
      { $set: updateFields },
      { new: true, upsert: true, runValidators: true }
    ).populate('staffId', 'name email');
  } catch (err) {
    if (err.code === 11000) {
      throw new ApiError(
        409,
        `Salary for ${staff.name} (${month}) is already being processed or credited.`
      );
    }
    throw err;
  }

  if (willCredit) {
    Notification.create({
      userId: staff._id,
      title: `Salary Credited (${month})`,
      message: `Your net salary of ₹${netSalary.toLocaleString('en-IN')} has been credited (Ref: ${salary.transactionRef}).`,
      type: 'success',
    }).catch(() => {});
  }

  await logActivity({
    actor: req.user,
    action: willCredit ? 'salary.credited' : 'salary.updated',
    targetType: 'StaffSalary',
    targetId: salary._id,
    summary: `${willCredit ? 'Credited' : 'Saved'} ${month} salary for ${staff.name}: ₹${netSalary}`,
  });

  res.status(existing ? 200 : 201).json({
    success: true,
    message: willCredit
      ? `Salary for ${staff.name} (${month}) credited!`
      : `Salary record for ${staff.name} (${month}) saved as Pending.`,
    data: { salary: salary.toJSON() },
  });
});

export const creditSalary = asyncHandler(async (req, res) => {
  const existing = await StaffSalary.findById(req.params.id).select('month status').lean();
  if (!existing) {
    throw new ApiError(404, 'Salary record not found');
  }
  if (existing.status === 'Credited') {
    throw new ApiError(409, 'Salary is already credited');
  }

  const txRef =
    String(req.body?.transactionRef || '').trim() ||
    `TXN-${existing.month.replace('-', '')}-${Date.now().toString().slice(-5)}`;

  const salary = await StaffSalary.findOneAndUpdate(
    { _id: req.params.id, status: 'Pending' },
    {
      $set: {
        status: 'Credited',
        creditedAt: new Date(),
        processedBy: req.user._id,
        transactionRef: txRef,
      },
    },
    { new: true }
  ).populate('staffId', 'name email');

  if (!salary) {
    throw new ApiError(409, 'Salary is already credited');
  }

  Notification.create({
    userId: salary.staffId._id,
    title: `Salary Credited (${salary.month})`,
    message: `Your net salary of ₹${salary.netSalary.toLocaleString('en-IN')} has been credited (Ref: ${salary.transactionRef}).`,
    type: 'success',
  }).catch(() => {});

  await logActivity({
    actor: req.user,
    action: 'salary.credited',
    targetType: 'StaffSalary',
    targetId: salary._id,
    summary: `Credited ${salary.month} salary for ${salary.staffId.name}: ₹${salary.netSalary}`,
  });

  res.status(200).json({
    success: true,
    message: `Salary credited for ${salary.staffId.name} (${salary.month}).`,
    data: { salary: salary.toJSON() },
  });
});

export const generateMonthPayroll = asyncHandler(async (req, res) => {
  const { month } = req.body;
  if (!isValidQueueMonth(month)) {
    throw new ApiError(400, 'month must be a valid YYYY-MM month (01-12)');
  }

  const teamMembers = await User.find({
    role: { $in: [ROLES.STAFF, ROLES.RECEPTIONIST] },
    isActive: true,
  })
    .select('name role email')
    .lean();

  let created = 0;
  let skipped = 0;

  for (const member of teamMembers) {
    const exists = await StaffSalary.findOne({ staffId: member._id, month }).select('_id').lean();
    if (exists) {
      skipped += 1;
      continue;
    }

    const latest = await StaffSalary.findOne({ staffId: member._id })
      .sort({ month: -1 })
      .select('baseSalary')
      .lean();
    const baseSalary = latest?.baseSalary ?? (member.role === ROLES.RECEPTIONIST ? 28000 : 40000);

    await StaffSalary.create({
      staffId: member._id,
      month,
      baseSalary,
      bonus: 0,
      deductions: 0,
      netSalary: baseSalary,
      status: 'Pending',
      notes: 'Generated via bulk monthly payroll',
      processedBy: req.user._id,
    });
    created += 1;
  }

  await logActivity({
    actor: req.user,
    action: 'salary.bulk_generated',
    targetType: 'StaffSalary',
    targetId: month,
    summary: `Generated ${month} payroll: ${created} created, ${skipped} already existed`,
  });

  res.status(200).json({
    success: true,
    message: `Payroll for ${month}: ${created} created, ${skipped} already existed.`,
    data: { month, created, skipped },
  });
});

export const creditAllPendingSalaries = asyncHandler(async (req, res) => {
  const { month } = req.body;
  const filter = { status: 'Pending' };
  if (month) {
    if (!isValidQueueMonth(month)) {
      throw new ApiError(400, 'month must be a valid YYYY-MM month (01-12)');
    }
    filter.month = month;
  }

  const pendingList = await StaffSalary.find(filter)
    .populate('staffId', 'name email')
    .lean();

  if (pendingList.length === 0) {
    throw new ApiError(400, month ? `No pending salaries found for ${month}.` : 'No pending salaries to credit.');
  }

  let creditedCount = 0;
  let totalAmount = 0;
  const now = new Date();
  const suffix = Date.now().toString().slice(-4);

  for (const row of pendingList) {
    const txRef = `TXN-${row.month.replace('-', '')}-${suffix}-${creditedCount + 1}`;
    const updated = await StaffSalary.findOneAndUpdate(
      { _id: row._id, status: 'Pending' },
      {
        $set: {
          status: 'Credited',
          creditedAt: now,
          processedBy: req.user._id,
          transactionRef: txRef,
        },
      },
      { new: true }
    );
    if (!updated) continue;
    creditedCount += 1;
    totalAmount += updated.netSalary || 0;

    Notification.create({
      userId: row.staffId._id,
      title: `Salary Credited (${row.month})`,
      message: `Your net salary of ₹${(updated.netSalary || 0).toLocaleString('en-IN')} has been credited (Ref: ${txRef}).`,
      type: 'success',
    }).catch(() => {});
  }

  await logActivity({
    actor: req.user,
    action: 'salary.bulk_credited',
    targetType: 'StaffSalary',
    targetId: month || 'all',
    summary: `Bulk credited ${creditedCount} salaries (${month || 'all pending'}), total ₹${totalAmount.toLocaleString('en-IN')}`,
  });

  res.status(200).json({
    success: true,
    message: `Credited ${creditedCount} salaries totaling ₹${totalAmount.toLocaleString('en-IN')}.`,
    data: { creditedCount, totalAmount },
  });
});
