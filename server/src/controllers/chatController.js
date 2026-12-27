import { Appointment, QueueToken, Service, StaffLeave, User } from '../models/index.js';
import { getCustomerActiveTokens } from '../services/queueService.js';
import asyncHandler from '../utils/asyncHandler.js';
import { QUEUE_STATUS, ROLES } from '../utils/constants.js';
import {
  BOOKING_TIME_SLOTS,
  formatSlotLabel,
  getCurrentMinutesInQueueTz,
  getTodayQueueDate,
  slotToMinutes,
} from '../utils/dateHelper.js';
import { HOLIDAYS_2026, getHolidayByDate } from '../utils/holidays.js';

const DEFAULT_SUGGESTIONS = [
  'My active token',
  'Available services',
  'Clinic hours & holidays',
  'Check staff availability',
  'How to reschedule?',
];

const hasAny = (text, words) => words.some((w) => text.includes(w));

export const handleCustomerChat = asyncHandler(async (req, res) => {
  const rawMessage = String(req.body.message || '').trim();
  const q = rawMessage.toLowerCase();
  const today = getTodayQueueDate();
  const nowMinutes = getCurrentMinutesInQueueTz();

  let reply = '';
  let suggestions = DEFAULT_SUGGESTIONS;
  let link = null;

  // 1. Greeting
  if (/^(hi|hello|hey|good morning|good afternoon|good evening|hola)\b/.test(q)) {
    const firstName = (req.user.name || 'there').split(' ')[0];
    reply = `Hi ${firstName}! I'm the QueuePilot Assistant. I can check your live token position, estimated wait time, available services, staff leave status, clinic hours, or past appointments. What would you like to know?`;
    suggestions = ['My active token', 'Available services', 'Clinic hours & holidays', 'My history'];
  }
  // 2. Thanks
  else if (hasAny(q, ['thank', 'thanks', 'awesome', 'great', 'bye'])) {
    reply = `You're welcome! Let me know anytime if you need to check your token, wait time, or booking options.`;
    suggestions = ['My active token', 'Available services'];
  }
  // 3. Cancel / Reschedule / Rate instructions
  else if (hasAny(q, ['cancel', 'reschedule', 'move', 'postpone', 'change date', 'change time', 'change slot'])) {
    reply = `To cancel or reschedule an eligible booking (Waiting or Called status):\n1. Open **My Appointments** from the left sidebar.\n2. Click **Reschedule** to pick a new date/time slot or **Cancel** (with an optional reason).\n\nTokens that are already Serving or Completed cannot be cancelled or rescheduled.`;
    link = { label: 'Open My Appointments', to: '/customer/appointments' };
    suggestions = ['My active token', 'Available services', 'My history'];
  }
  else if (hasAny(q, ['rate', 'rating', 'review', 'feedback', 'star'])) {
    reply = `Once your appointment is marked **Completed**, go to **My Appointments** and click **Rate** next to that visit to leave a 1–5 star rating and optional feedback comment.`;
    link = { label: 'Open My Appointments', to: '/customer/appointments' };
    suggestions = ['My history', 'Available services'];
  }
  // 4. Notifications / Sound / Alerts
  else if (hasAny(q, ['notif', 'sound', 'alert', 'bell', 'chime', 'mute', 'ring', 'speaker'])) {
    reply = `You get real-time alerts the moment your token is called:\n• Click the **Bell icon** in the top bar to view your notification history or send a **Test** alert.\n• Click **Sound ON / Muted** to control the chime.\n• Keep browser notifications allowed when prompted so you hear/see alerts even if you switch tabs.`;
    suggestions = ['My active token', 'Clinic hours & holidays'];
  }
  // 5. Password / Profile
  else if (hasAny(q, ['password', 'forgot', 'reset', 'profile', 'phone', 'email', 'account'])) {
    reply = `You can update your name, phone number, and password anytime inside **Profile** in the sidebar. If you ever get locked out, use the **Forgot password?** link on the login screen to receive a single-use 15-minute reset link.`;
    link = { label: 'Go to Profile', to: '/customer/profile' };
    suggestions = ['My active token', 'Available services'];
  }
  // 6. Lobby display
  else if (hasAny(q, ['display', 'tv', 'lobby', 'board', 'screen'])) {
    reply = `The **Live Lobby Display Board** shows currently serving tokens, counters, and handling staff names in real time — with zero personal customer data exposed. You can open it from the **Lobby Display** button in the top bar.`;
    link = { label: 'Open Lobby Display', to: '/display' };
    suggestions = ['My active token', 'Available services'];
  }
  // 7. Customer's active token / queue position / wait time / counter
  else if (
    hasAny(q, ['token', 'position', 'my turn', 'queue status', 'where am i', 'counter', 'wait', 'eta', 'how long', 'serving'])
  ) {
    const tokens = await getCustomerActiveTokens(req.user._id);
    if (tokens.length === 0) {
      reply = `You don't have any active queue tokens right now.\n\nWould you like to view available services and book an appointment?`;
      link = { label: 'Book a Service', to: '/customer/services' };
      suggestions = ['Available services', 'Clinic hours & holidays', 'My history'];
    } else {
      const lines = tokens.map((t) => {
        const svcName = t.serviceId?.name || 'Service';
        const staffName = t.handledBy?.name ? ` • Staff: ${t.handledBy.name}` : '';
        const counter = t.counterLabel ? ` • ${t.counterLabel}` : '';
        if (t.status === QUEUE_STATUS.CALLED) {
          return `• **${t.displayCode}** (${svcName}, ${t.queueDate}) — **CALLED NOW!** Please proceed${counter}${staffName}.`;
        }
        if (t.status === QUEUE_STATUS.SERVING) {
          return `• **${t.displayCode}** (${svcName}, ${t.queueDate}) — Currently being served${counter}${staffName}.`;
        }
        return `• **${t.displayCode}** (${svcName}, ${t.queueDate}) — Waiting • Position **#${t.queuePosition}** (${t.waitingAhead} ahead) • Est. wait: **~${t.estimatedWaitMinutes} min**${
          t.currentlyServing ? ` • Now serving: ${t.currentlyServing}` : ''
        }`;
      });
      reply = `Here are your live active token(s):\n${lines.join('\n')}`;
      link = { label: 'View Live Dashboard', to: '/customer/dashboard' };
      suggestions = ['How to reschedule?', 'Check staff availability', 'Available services'];
    }
  }
  // 8. Staff availability & leaves today
  else if (hasAny(q, ['staff', 'doctor', 'leave', 'who is', 'maya', 'kabir', 'arjun', 'preferred'])) {
    const [staffUsers, leavesToday] = await Promise.all([
      User.find({ role: ROLES.STAFF, isActive: true })
        .select('name assignedServices')
        .populate('assignedServices', 'name code')
        .sort({ name: 1 })
        .lean(),
      StaffLeave.find({ date: today, status: 'Active' }).lean(),
    ]);

    if (staffUsers.length === 0) {
      reply = 'No active staff records are available right now.';
    } else {
      const leaveByStaff = new Map();
      for (const lv of leavesToday) {
        const k = String(lv.staffId);
        if (!leaveByStaff.has(k)) leaveByStaff.set(k, []);
        leaveByStaff.get(k).push(lv);
      }
      const lines = staffUsers.map((st) => {
        const svcs = (st.assignedServices || []).map((s) => s.name).join(', ') || 'No service assigned';
        const lvs = leaveByStaff.get(String(st._id)) || [];
        const full = lvs.some((l) => l.isFullDay);
        const status = full
          ? 'On full-day leave today'
          : lvs.length > 0
            ? `Partial leave (${lvs.map((l) => `${formatSlotLabel(l.startTime)}–${formatSlotLabel(l.endTime)}`).join(', ')})`
            : 'Available today';
        return `• **${st.name}** (${svcs}) — ${status}`;
      });
      reply = `Here is today's staff status (${today}):\n${lines.join('\n')}\n\nWhen booking, you can pick a preferred staff member and we'll automatically suggest alternatives if they're unavailable or on leave.`;
      link = { label: 'Book a Service', to: '/customer/services' };
      suggestions = ['Available services', 'My active token'];
    }
  }
  // 9. Clinic hours & holidays
  else if (hasAny(q, ['hour', 'open', 'close', 'timing', 'lunch', 'holiday', 'weekend', 'schedule', 'closed'])) {
    const todayHoliday = getHolidayByDate(today);
    const openSlotsLeft = BOOKING_TIME_SLOTS.filter((s) => slotToMinutes(s) > nowMinutes).length;
    const upcomingHolidays = HOLIDAYS_2026.filter((h) => h.date >= today).slice(0, 3);
    const holidayText = todayHoliday
      ? `\n\n⚠️ **Today (${today}) is a public holiday:** ${todayHoliday.name} (${todayHoliday.type}).`
      : openSlotsLeft > 0
        ? `\n\nToday (${today}) still has **${openSlotsLeft}** time slot window(s) remaining.`
        : `\n\nToday's booking hours have ended — please choose the next available date when booking.`;
    const upcomingText = upcomingHolidays.length
      ? `\n\nUpcoming holidays:\n${upcomingHolidays.map((h) => `• ${h.date} — ${h.name}`).join('\n')}`
      : `\n\nNo remaining public holidays scheduled for 2026.`;

    reply = `**Service Hours:** 09:00 AM – 05:00 PM (30-minute slots)\n**Lunch Break:** 01:00 PM – 01:30 PM${holidayText}${upcomingText}`;
    link = { label: 'Book Next Available Slot', to: '/customer/services' };
    suggestions = ['Available services', 'My active token', 'Check staff availability'];
  }
  // 10. Available services & live queue load
  else if (hasAny(q, ['service', 'department', 'book', 'available', 'clinic', 'dental', 'billing', 'lab', 'list'])) {
    const services = await Service.find({ isActive: true }).sort({ name: 1 }).lean();
    if (services.length === 0) {
      reply = 'There are no active services available right now.';
    } else {
      const waitRows = await QueueToken.aggregate([
        {
          $match: {
            serviceId: { $in: services.map((s) => s._id) },
            queueDate: today,
            status: QUEUE_STATUS.WAITING,
          },
        },
        { $group: { _id: '$serviceId', count: { $sum: 1 } } },
      ]);
      const waitMap = new Map(waitRows.map((r) => [String(r._id), r.count]));
      const lines = services.map((s) => {
        const waiting = waitMap.get(String(s._id)) || 0;
        const est = waiting * s.avgDurationMinutes;
        return `• **${s.name} (${s.code})** — ~${s.avgDurationMinutes} min/visit • ${waiting} waiting today (~${est} min est. wait)`;
      });
      reply = `Here are our active services right now:\n${lines.join('\n')}`;
      link = { label: 'Book a Service', to: '/customer/services' };
      suggestions = ['My active token', 'Check staff availability', 'Clinic hours & holidays'];
    }
  }
  // 11. Past appointments / history
  else if (hasAny(q, ['history', 'past', 'previous', 'appointment', 'booking', 'my visit', 'completed'])) {
    const appts = await Appointment.find({ customerId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(5)
      .populate('serviceId', 'name code')
      .populate('tokenId', 'displayCode')
      .lean();
    if (appts.length === 0) {
      reply = `You don't have any appointments yet. Click **Book Service** to get your first digital queue token!`;
      link = { label: 'Book a Service', to: '/customer/services' };
    } else {
      const lines = appts.map(
        (a) =>
          `• **${a.tokenId?.displayCode || '—'}** — ${a.serviceId?.name || 'Service'} • ${a.appointmentDate}${
            a.timeSlot ? ` (${formatSlotLabel(a.timeSlot)})` : ''
          } • **${a.status}**${a.rating ? ` • ${a.rating}★` : ''}`
      );
      reply = `Here are your last ${appts.length} appointment(s):\n${lines.join('\n')}`;
      link = { label: 'View All Appointments', to: '/customer/appointments' };
    }
    suggestions = ['My active token', 'How to reschedule?', 'Available services'];
  }
  // 12. Fallback / help
  else {
    reply = `I didn't quite catch "${rawMessage.slice(0, 60)}". Here's what I can help you with using live queue data:\n• Check your **active token, position & estimated wait**\n• List **available services & current queue load**\n• Check **staff availability & today's leaves**\n• View **clinic hours & holidays**\n• Check your **appointment history**\n• Guide you through **rescheduling, cancelling, ratings, or notifications**`;
    suggestions = DEFAULT_SUGGESTIONS;
  }

  res.status(200).json({
    success: true,
    data: {
      reply,
      suggestions,
      link,
      timestamp: new Date().toISOString(),
    },
  });
});
