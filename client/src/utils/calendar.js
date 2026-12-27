const pad = (n) => String(n).padStart(2, '0');

const toIcsDate = (dateStr, timeSlot, addMinutes = 0) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = (timeSlot && /^\d{2}:\d{2}$/.test(timeSlot) ? timeSlot : '09:00')
    .split(':')
    .map(Number);
  const total = hh * 60 + mm + addMinutes;
  const dt = new Date(y, m - 1, d, Math.floor(total / 60), total % 60, 0);
  return `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(
    dt.getHours()
  )}${pad(dt.getMinutes())}00`;
};

const escapeIcs = (str) =>
  String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');

export const downloadCalendarInvite = ({
  displayCode,
  serviceName,
  date,
  timeSlot = '09:00',
  durationMinutes = 30,
  staffName = '',
}) => {
  const dtStart = toIcsDate(date, timeSlot, 0);
  const dtEnd = toIcsDate(date, timeSlot, durationMinutes);
  const uid = `${displayCode}-${date}@queuepilot.local`;
  const description = [
    `Token: ${displayCode}`,
    `Service: ${serviceName}`,
    staffName ? `Staff: ${staffName}` : '',
    'Booked via QueuePilot',
  ]
    .filter(Boolean)
    .join('\\n');

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//QueuePilot//Appointment//EN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcs(`QueuePilot: ${serviceName} (${displayCode})`)}`,
    `DESCRIPTION:${description}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `queuepilot-${displayCode}-${date}.ics`;
  link.click();
  URL.revokeObjectURL(url);
};
