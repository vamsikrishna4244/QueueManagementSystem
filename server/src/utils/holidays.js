export let ANNUAL_LEAVE_QUOTA = Number(process.env.ANNUAL_LEAVE_QUOTA) || 20;

export const HOLIDAYS_2026 = Object.freeze([
  { date: '2026-01-01', name: "New Year's Day", type: 'Public Holiday' },
  { date: '2026-01-26', name: 'Republic Day', type: 'National Holiday' },
  { date: '2026-03-04', name: 'Holi', type: 'Festival Holiday' },
  { date: '2026-04-03', name: 'Good Friday', type: 'Public Holiday' },
  { date: '2026-05-01', name: 'Labour Day', type: 'Public Holiday' },
  { date: '2026-08-15', name: 'Independence Day', type: 'National Holiday' },
  { date: '2026-10-02', name: 'Gandhi Jayanti', type: 'National Holiday' },
  { date: '2026-11-08', name: 'Diwali', type: 'Festival Holiday' },
  { date: '2026-12-25', name: 'Christmas Day', type: 'Public Holiday' },
]);

export const HOLIDAYS_2027 = Object.freeze([
  { date: '2027-01-01', name: "New Year's Day", type: 'Public Holiday' },
  { date: '2027-01-26', name: 'Republic Day', type: 'National Holiday' },
  { date: '2027-03-22', name: 'Holi', type: 'Festival Holiday' },
  { date: '2027-03-26', name: 'Good Friday', type: 'Public Holiday' },
  { date: '2027-05-01', name: 'Labour Day', type: 'Public Holiday' },
  { date: '2027-08-15', name: 'Independence Day', type: 'National Holiday' },
  { date: '2027-10-02', name: 'Gandhi Jayanti', type: 'National Holiday' },
  { date: '2027-10-29', name: 'Diwali', type: 'Festival Holiday' },
  { date: '2027-12-25', name: 'Christmas Day', type: 'Public Holiday' },
]);

// Live mutable cache synced with MongoDB Holiday & OrgSetting collections
export let ALL_HOLIDAYS = [...HOLIDAYS_2026, ...HOLIDAYS_2027];

export const getHolidayByDate = (dateKey) =>
  ALL_HOLIDAYS.find((h) => h.date === dateKey) || null;

export const getAnnualLeaveQuota = () => ANNUAL_LEAVE_QUOTA;

export const refreshHolidayCache = async (HolidayModel, OrgSettingModel) => {
  if (HolidayModel) {
    const dbHolidays = await HolidayModel.find({})
      .sort({ date: 1 })
      .select('date name type')
      .lean();
    if (dbHolidays.length > 0) {
      ALL_HOLIDAYS = dbHolidays;
    }
  }
  if (OrgSettingModel) {
    const setting = await OrgSettingModel.findOne({ key: 'default' }).lean();
    if (setting?.annualLeaveQuota) {
      ANNUAL_LEAVE_QUOTA = Number(setting.annualLeaveQuota);
    }
  }
  return { holidayCount: ALL_HOLIDAYS.length, annualLeaveQuota: ANNUAL_LEAVE_QUOTA };
};

export const seedDefaultHolidaysAndSettings = async (HolidayModel, OrgSettingModel) => {
  const hCount = await HolidayModel.countDocuments();
  if (hCount === 0) {
    const defaults = [...HOLIDAYS_2026, ...HOLIDAYS_2027].map((h) => ({
      date: h.date,
      name: h.name,
      type: h.type,
    }));
    await HolidayModel.insertMany(defaults, { ordered: false }).catch(() => {});
  }

  const existingSetting = await OrgSettingModel.findOne({ key: 'default' }).lean();
  if (!existingSetting) {
    await OrgSettingModel.create({
      key: 'default',
      organizationName: 'QueuePilot Clinic',
      annualLeaveQuota: Number(process.env.ANNUAL_LEAVE_QUOTA) || 20,
      workStartHour: '09:00',
      workEndHour: '18:00',
      defaultSlotMinutes: 30,
    }).catch(() => {});
  }

  return refreshHolidayCache(HolidayModel, OrgSettingModel);
};
