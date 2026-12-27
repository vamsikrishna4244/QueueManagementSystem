import { Holiday, OrgSetting } from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { logActivity } from '../utils/auditLogger.js';
import { refreshHolidayCache } from '../utils/holidays.js';

export const listHolidaysAndSettings = asyncHandler(async (req, res) => {
  const yearFilter = typeof req.query.year === 'string' && /^\d{4}$/.test(req.query.year)
    ? req.query.year
    : '';
  const query = yearFilter ? { date: { $regex: `^${yearFilter}-` } } : {};

  const [holidays, settings] = await Promise.all([
    Holiday.find(query).sort({ date: 1 }).lean(),
    OrgSetting.findOne({ key: 'default' }).lean(),
  ]);

  res.status(200).json({
    success: true,
    data: {
      holidays,
      settings: settings || {
        key: 'default',
        organizationName: 'QueuePilot Clinic',
        annualLeaveQuota: 20,
        workStartHour: '09:00',
        workEndHour: '18:00',
        defaultSlotMinutes: 30,
      },
    },
  });
});

export const createHoliday = asyncHandler(async (req, res) => {
  const { date, name, type = 'Public Holiday' } = req.body;

  const existing = await Holiday.findOne({ date }).lean();
  if (existing) {
    throw new ApiError(409, `A holiday already exists on ${date} (${existing.name}).`);
  }

  const holiday = await Holiday.create({
    date,
    name: String(name).trim(),
    type,
    createdBy: req.user._id,
  });

  await refreshHolidayCache(Holiday, OrgSetting);

  await logActivity({
    actor: req.user,
    action: 'holiday.created',
    targetType: 'Holiday',
    targetId: holiday._id,
    summary: `Added holiday "${holiday.name}" on ${holiday.date}`,
  });

  res.status(201).json({
    success: true,
    message: `Added "${holiday.name}" on ${holiday.date}.`,
    data: { holiday: holiday.toJSON() },
  });
});

export const deleteHoliday = asyncHandler(async (req, res) => {
  const holiday = await Holiday.findByIdAndDelete(req.params.id);
  if (!holiday) {
    throw new ApiError(404, 'Holiday not found');
  }

  await refreshHolidayCache(Holiday, OrgSetting);

  await logActivity({
    actor: req.user,
    action: 'holiday.deleted',
    targetType: 'Holiday',
    targetId: holiday._id,
    summary: `Removed holiday "${holiday.name}" (${holiday.date})`,
  });

  res.status(200).json({
    success: true,
    message: `Removed "${holiday.name}" (${holiday.date}).`,
  });
});

export const updateOrgSettings = asyncHandler(async (req, res) => {
  const {
    organizationName,
    annualLeaveQuota,
    workStartHour,
    workEndHour,
    defaultSlotMinutes,
  } = req.body;

  if (workStartHour && workEndHour && workStartHour >= workEndHour) {
    throw new ApiError(400, 'Work end hour must be after work start hour.');
  }

  const update = { updatedBy: req.user._id };
  if (organizationName !== undefined) update.organizationName = String(organizationName).trim();
  if (annualLeaveQuota !== undefined) update.annualLeaveQuota = Number(annualLeaveQuota);
  if (workStartHour !== undefined) update.workStartHour = workStartHour;
  if (workEndHour !== undefined) update.workEndHour = workEndHour;
  if (defaultSlotMinutes !== undefined) update.defaultSlotMinutes = Number(defaultSlotMinutes);

  const settings = await OrgSetting.findOneAndUpdate(
    { key: 'default' },
    { $set: update },
    { new: true, upsert: true, runValidators: true }
  );

  await refreshHolidayCache(Holiday, OrgSetting);

  await logActivity({
    actor: req.user,
    action: 'settings.updated',
    targetType: 'OrgSetting',
    targetId: settings._id,
    summary: `Updated organization settings (Quota: ${settings.annualLeaveQuota}/yr, Hours: ${settings.workStartHour}–${settings.workEndHour})`,
  });

  res.status(200).json({
    success: true,
    message: 'Organization settings updated.',
    data: { settings: settings.toJSON() },
  });
});
