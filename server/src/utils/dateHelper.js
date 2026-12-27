const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
const SLOT_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

// Standard clinic/service hours (09:00–17:00, 30-min slots, lunch break 13:00–13:30)
export const BOOKING_TIME_SLOTS = Object.freeze([
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '12:00',
  '12:30',
  '13:30',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
]);

export const getQueueTimezone = () =>
  process.env.QUEUE_TIMEZONE || 'Asia/Kolkata';

/**
 * Returns YYYY-MM-DD in the configured queue timezone (avoids UTC midnight drift).
 */
export const getTodayQueueDate = (date = new Date()) => {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: getQueueTimezone(),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
};

/**
 * Returns current minutes since midnight (0..1439) in the configured queue timezone.
 */
export const getCurrentMinutesInQueueTz = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: getQueueTimezone(),
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return hour * 60 + minute;
};

export const slotToMinutes = (slot) => {
  if (!SLOT_REGEX.test(String(slot || ''))) return null;
  const [h, m] = slot.split(':').map(Number);
  return h * 60 + m;
};

export const formatSlotLabel = (slot) => {
  if (!SLOT_REGEX.test(String(slot || ''))) return String(slot || '');
  const [h, m] = slot.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
};

export const isValidSlot = (slot) => BOOKING_TIME_SLOTS.includes(String(slot || ''));

export const addDaysToDateKey = (dateKey, days) => {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
};

/**
 * Validates that a string is a real calendar date in YYYY-MM-DD format.
 */
export const isValidQueueDate = (value) => {
  if (typeof value !== 'string' || !DATE_KEY_REGEX.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
};

/**
 * Validates that a string is a real calendar month in YYYY-MM format (01–12).
 */
export const isValidQueueMonth = (value) =>
  typeof value === 'string' && MONTH_KEY_REGEX.test(value);

export const formatTokenDisplay = (serviceCode, tokenNumber) => {
  const padded = String(tokenNumber).padStart(3, '0');
  return `${String(serviceCode).toUpperCase()}-${padded}`;
};
