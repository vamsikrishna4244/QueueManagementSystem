import 'dotenv/config';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB } from '../src/config/db.js';
import { initSocketServer } from '../src/sockets/socketServer.js';
import {
  ActivityLog,
  Appointment,
  AuthorizedDevice,
  CheckInRequest,
  Notification,
  QueueCounter,
  QueueToken,
  Service,
  StaffAttendance,
  StaffLeave,
  StaffSalary,
  User,
} from '../src/models/index.js';
import { addDaysToDateKey, getTodayQueueDate } from '../src/utils/dateHelper.js';
import { HOLIDAYS_2026, getHolidayByDate } from '../src/utils/holidays.js';

const TEST_PORT = 5055;
const API = `http://localhost:${TEST_PORT}/api`;
const PREFIX = 'autotest.qp';
const today = getTodayQueueDate();
const tomorrow = addDaysToDateKey(today, 1);

const getNonHolidayPastDate = () => {
  for (let offset = -1; offset >= -14; offset -= 1) {
    const d = addDaysToDateKey(today, offset);
    if (!getHolidayByDate(d)) return d;
  }
  return addDaysToDateKey(today, -1);
};
const nonHolidayPast = getNonHolidayPastDate();

let server;
let io;
const createdUserIds = [];
const createdServiceIds = [];

const req = async (path, { method = 'GET', token, body, headers = {} } = {}) => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, headers: res.headers, data: await res.json().catch(() => ({})) };
};

let adminToken;
let staff1Token;
let staff2Token;
let cust1Token;
let cust2Token;
let svcId;
let staff1Id;
let firstTokenId;
let firstApptId;

before(async () => {
  process.env.DISABLE_AUTH_RATE_LIMIT = 'true';
  await connectDB();
  await User.deleteMany({ email: new RegExp(`^${PREFIX}`) });
  await Service.deleteMany({ code: 'TST' });

  server = http.createServer(app);
  io = initSocketServer(server);
  await new Promise((resolve) => server.listen(TEST_PORT, resolve));

  const admin = await User.create({
    name: 'Test Admin',
    email: `${PREFIX}.admin@example.com`,
    password: 'Password123',
    role: 'admin',
  });
  createdUserIds.push(admin._id);
  adminToken = (
    await req('/auth/login', {
      method: 'POST',
      body: { email: `${PREFIX}.admin@example.com`, password: 'Password123' },
    })
  ).data.data.token;

  const svcRes = await req('/services', {
    method: 'POST',
    token: adminToken,
    body: { name: 'Automated Test Queue', code: 'TST', avgDurationMinutes: 10, dailyCapacity: 50 },
  });
  svcId = svcRes.data.data.service._id;
  createdServiceIds.push(svcId);

  const s1 = await req('/admin/staff', {
    method: 'POST',
    token: adminToken,
    body: { name: 'Staff One', email: `${PREFIX}.s1@example.com`, password: 'Password123', assignedServices: [svcId] },
  });
  const s2 = await req('/admin/staff', {
    method: 'POST',
    token: adminToken,
    body: { name: 'Staff Two', email: `${PREFIX}.s2@example.com`, password: 'Password123', assignedServices: [svcId] },
  });
  staff1Id = s1.data.data.staff._id;
  createdUserIds.push(staff1Id, s2.data.data.staff._id);

  staff1Token = (
    await req('/auth/login', { method: 'POST', body: { email: `${PREFIX}.s1@example.com`, password: 'Password123' } })
  ).data.data.token;
  staff2Token = (
    await req('/auth/login', { method: 'POST', body: { email: `${PREFIX}.s2@example.com`, password: 'Password123' } })
  ).data.data.token;

  const c1 = await req('/auth/register', {
    method: 'POST',
    body: { name: 'Cust One', email: `${PREFIX}.c1@example.com`, password: 'Password123', role: 'admin' },
  });
  const c2 = await req('/auth/register', {
    method: 'POST',
    body: { name: 'Cust Two', email: `${PREFIX}.c2@example.com`, password: 'Password123' },
  });
  assert.equal(c1.data.data.user.role, 'customer', 'Public registration must ignore role spoofing');
  createdUserIds.push(c1.data.data.user._id, c2.data.data.user._id);
  cust1Token = c1.data.data.token;
  cust2Token = c2.data.data.token;
});

after(async () => {
  if (createdServiceIds.length > 0) {
    await Appointment.deleteMany({ serviceId: { $in: createdServiceIds } });
    await QueueToken.deleteMany({ serviceId: { $in: createdServiceIds } });
    await QueueCounter.deleteMany({ serviceId: { $in: createdServiceIds } });
    await Service.deleteMany({ _id: { $in: createdServiceIds } });
  }
  await ActivityLog.deleteMany({ actorId: { $in: createdUserIds } });
  await Notification.deleteMany({ userId: { $in: createdUserIds } });
  await StaffLeave.deleteMany({ staffId: { $in: createdUserIds } });
  await StaffAttendance.deleteMany({ staffId: { $in: createdUserIds } });
  await StaffSalary.deleteMany({ staffId: { $in: createdUserIds } });
  await User.deleteMany({ _id: { $in: createdUserIds } });
  await User.deleteMany({ email: new RegExp(`^${PREFIX}`) });
  await new Promise((resolve) => io.close(() => server.close(resolve)));
  await mongoose.disconnect();
});

describe('QueuePilot API — Core, Security & Concurrency', () => {
  it('sets Helmet security headers and DB readiness on /api/health', async () => {
    const res = await req('/health');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.data.database, 'connected');
    assert.equal(typeof res.data.uptimeSeconds, 'number');
  });

  it('rejects unauthenticated protected requests', async () => {
    const res = await req('/auth/me');
    assert.equal(res.status, 401);
  });

  it('supports user password change and blocks wrong current password', async () => {
    const bad = await req('/auth/password', {
      method: 'PATCH',
      token: cust1Token,
      body: { currentPassword: 'WrongPassword1', newPassword: 'NewPassword1' },
    });
    assert.equal(bad.status, 401);

    const ok = await req('/auth/password', {
      method: 'PATCH',
      token: cust1Token,
      body: { currentPassword: 'Password123', newPassword: 'NewPassword1' },
    });
    assert.equal(ok.status, 200);

    const loginNew = await req('/auth/login', {
      method: 'POST',
      body: { email: `${PREFIX}.c1@example.com`, password: 'NewPassword1' },
    });
    assert.equal(loginNew.status, 200);
    cust1Token = loginNew.data.data.token;
  });

  it('supports single-use forgot/reset password flow without leaking email existence', async () => {
    const unknown = await req('/auth/forgot-password', {
      method: 'POST',
      body: { email: 'no.such.user@example.com' },
    });
    assert.equal(unknown.status, 200);
    assert.equal(unknown.data.data, undefined);

    const reqReset = await req('/auth/forgot-password', {
      method: 'POST',
      body: { email: `${PREFIX}.c2@example.com` },
    });
    assert.equal(reqReset.status, 200);
    const rawToken = reqReset.data?.data?.devResetToken;
    assert.ok(rawToken);

    const badToken = await req('/auth/reset-password', {
      method: 'POST',
      body: { token: 'invalid-token', newPassword: 'ForgotPass1' },
    });
    assert.equal(badToken.status, 400);

    const okReset = await req('/auth/reset-password', {
      method: 'POST',
      body: { token: rawToken, newPassword: 'ForgotPass1' },
    });
    assert.equal(okReset.status, 200);

    // Token must be single-use
    const reuse = await req('/auth/reset-password', {
      method: 'POST',
      body: { token: rawToken, newPassword: 'AnotherPass1' },
    });
    assert.equal(reuse.status, 400);

    const loginNew = await req('/auth/login', {
      method: 'POST',
      body: { email: `${PREFIX}.c2@example.com`, password: 'ForgotPass1' },
    });
    assert.equal(loginNew.status, 200);
    cust2Token = loginNew.data.data.token;
  });

  it('allows admin to reset a staff password', async () => {
    const denied = await req(`/admin/staff/${staff1Id}/password`, {
      method: 'PATCH',
      token: cust1Token,
      body: { newPassword: 'ResetPass123' },
    });
    assert.equal(denied.status, 403);

    const ok = await req(`/admin/staff/${staff1Id}/password`, {
      method: 'PATCH',
      token: adminToken,
      body: { newPassword: 'ResetPass123' },
    });
    assert.equal(ok.status, 200);

    const login = await req('/auth/login', {
      method: 'POST',
      body: { email: `${PREFIX}.s1@example.com`, password: 'ResetPass123' },
    });
    assert.equal(login.status, 200);
    staff1Token = login.data.data.token;
  });

  it('prevents duplicate active bookings and assigns sequential unique tokens in parallel', async () => {
    const parallel = await Promise.all([
      req('/appointments', { method: 'POST', token: cust1Token, body: { serviceId: svcId, appointmentDate: tomorrow, timeSlot: '10:00' } }),
      req('/appointments', { method: 'POST', token: cust2Token, body: { serviceId: svcId, appointmentDate: tomorrow, timeSlot: '10:30' } }),
    ]);
    assert.equal(parallel[0].status, 201);
    assert.equal(parallel[1].status, 201);
    const nums = parallel.map((r) => r.data.data.token.tokenNumber).sort((a, b) => a - b);
    assert.deepEqual(nums, [1, 2]);

    const first = parallel.find((r) => r.data.data.token.tokenNumber === 1);
    firstTokenId = first.data.data.token._id;
    firstApptId = first.data.data.appointment._id;

    const dup = await req('/appointments', {
      method: 'POST',
      token: cust1Token,
      body: { serviceId: svcId, appointmentDate: tomorrow, timeSlot: '11:00' },
    });
    assert.equal(dup.status, 409);
  });

  it('rejects out-of-hours slots and checks preferred staff availability with suggestions', async () => {
    // Evening / out-of-hours slot rejected
    const outOfHours = await req('/appointments', {
      method: 'POST',
      token: cust1Token,
      body: { serviceId: svcId, appointmentDate: tomorrow, timeSlot: '21:00' },
    });
    assert.equal(outOfHours.status, 400);

    const dayAfter = addDaysToDateKey(today, 2);
    const avail = await req(`/services/${svcId}/availability?date=${dayAfter}&staffId=${staff1Id}`, { token: cust1Token });
    assert.equal(avail.status, 200);
    assert.equal(avail.data.data.selectedStaff.name, 'Staff One');

    // Cust 1 books Staff One at 10:00 on dayAfter
    const booked = await req('/appointments', {
      method: 'POST',
      token: cust1Token,
      body: { serviceId: svcId, appointmentDate: dayAfter, timeSlot: '10:00', preferredStaffId: staff1Id },
    });
    assert.equal(booked.status, 201);
    assert.equal(booked.data.data.preferredStaff.name, 'Staff One');

    // Cust 2 tries the same staff & slot -> 409 with nextAvailable suggestions!
    const busy = await req('/appointments', {
      method: 'POST',
      token: cust2Token,
      body: { serviceId: svcId, appointmentDate: dayAfter, timeSlot: '10:00', preferredStaffId: staff1Id },
    });
    assert.equal(busy.status, 409);
    assert.equal(busy.data.details.reason, 'STAFF_UNAVAILABLE');
    assert.ok(Array.isArray(busy.data.details.nextAvailable) && busy.data.details.nextAvailable.length > 0);

    // Reschedule Cust 1's dayAfter appointment to another slot cleanly
    const resched = await req(`/appointments/${booked.data.data.appointment._id}/reschedule`, {
      method: 'PATCH',
      token: cust1Token,
      body: { appointmentDate: dayAfter, timeSlot: '14:00', preferredStaffId: staff1Id },
    });
    assert.equal(resched.status, 200);
    assert.equal(resched.data.data.appointment.timeSlot, '14:00');
  });

  it('assigns distinct FIFO tokens when two staff call-next simultaneously, prevents hijacking, and blocks future/leave calls', async () => {
    const workDate = nonHolidayPast;

    // Future date call-next blocked (400)
    const futureCallBlocked = await req(`/queue/staff/${svcId}/call-next`, {
      method: 'POST',
      token: staff1Token,
      body: { queueDate: tomorrow },
    });
    assert.equal(futureCallBlocked.status, 400);

    // Move the two tomorrow test tokens to a guaranteed non-future, non-holiday date
    await QueueToken.updateMany({ serviceId: svcId, queueDate: tomorrow }, { $set: { queueDate: workDate } });
    await Appointment.updateMany({ serviceId: svcId, appointmentDate: tomorrow }, { $set: { appointmentDate: workDate } });

    const [a, b] = await Promise.all([
      req(`/queue/staff/${svcId}/call-next`, { method: 'POST', token: staff1Token, body: { queueDate: workDate, counterLabel: 'Counter 1' } }),
      req(`/queue/staff/${svcId}/call-next`, { method: 'POST', token: staff2Token, body: { queueDate: workDate, counterLabel: 'Counter 2' } }),
    ]);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    const codes = [a.data.data.token.displayCode, b.data.data.token.displayCode].sort();
    assert.deepEqual(codes, ['TST-001', 'TST-002']);
    assert.ok(['Counter 1', 'Counter 2'].includes(a.data.data.token.counterLabel));

    // Same staff cannot call a second active token while already handling one
    const secondCallBlocked = await req(`/queue/staff/${svcId}/call-next`, {
      method: 'POST',
      token: staff1Token,
      body: { queueDate: workDate },
    });
    assert.equal(secondCallBlocked.status, 409);

    // Colleague (Staff 2) CANNOT hijack or re-announce Staff 1's Called token!
    const hijackServe = await req(`/queue/tokens/${firstTokenId}/serve`, { method: 'PATCH', token: staff2Token });
    assert.equal(hijackServe.status, 403);
    const hijackReann = await req(`/queue/tokens/${firstTokenId}/reannounce`, { method: 'PATCH', token: staff2Token });
    assert.equal(hijackReann.status, 403);
  });

  it('supports skip, recall back to Waiting, serve, complete, and blocks invalid jumps', async () => {
    const workDate = nonHolidayPast;
    const badJump = await req(`/queue/tokens/${firstTokenId}/complete`, { method: 'PATCH', token: staff1Token });
    assert.equal(badJump.status, 409);

    // Re-announce Called token works & sends DB reminder notification
    const reann = await req(`/queue/tokens/${firstTokenId}/reannounce`, { method: 'PATCH', token: staff1Token });
    assert.equal(reann.status, 200);

    // Staff stats expose currentActiveToken
    const stStats = await req(`/queue/staff/stats?date=${workDate}`, { token: staff1Token });
    assert.equal(stStats.status, 200);
    assert.equal(stStats.data.data.currentActiveToken._id, firstTokenId);

    const skipped = await req(`/queue/tokens/${firstTokenId}/skip`, { method: 'PATCH', token: staff1Token });
    assert.equal(skipped.status, 200);
    assert.equal(skipped.data.data.token.status, 'Skipped');

    const recalled = await req(`/queue/tokens/${firstTokenId}/recall`, { method: 'PATCH', token: staff1Token });
    assert.equal(recalled.status, 200);
    assert.equal(recalled.data.data.token.status, 'Waiting');

    const calledAgain = await req(`/queue/staff/${svcId}/call-next`, { method: 'POST', token: staff1Token, body: { queueDate: workDate } });
    assert.equal(calledAgain.data.data.token._id, firstTokenId);

    const serving = await req(`/queue/tokens/${firstTokenId}/serve`, { method: 'PATCH', token: staff1Token });
    assert.equal(serving.status, 200);

    const cancelBlocked = await req(`/appointments/${firstApptId}/cancel`, { method: 'PATCH', token: adminToken });
    assert.equal(cancelBlocked.status, 409);

    const completed = await req(`/queue/tokens/${firstTokenId}/complete`, { method: 'PATCH', token: staff1Token });
    assert.equal(completed.status, 200);

    // Rating allowed only on Completed appointment owned by customer
    const rateDenied = await req(`/appointments/${firstApptId}/rate`, {
      method: 'PATCH',
      token: cust2Token,
      body: { rating: 5 },
    });
    assert.equal(rateDenied.status, 403);

    const rated = await req(`/appointments/${firstApptId}/rate`, {
      method: 'PATCH',
      token: cust1Token,
      body: { rating: 5, feedback: 'Smooth and fast!' },
    });
    assert.equal(rated.status, 200);
    assert.equal(rated.data.data.appointment.rating, 5);

    // Persistent DB notifications populated and mark-read works
    const notifs = await req('/notifications', { token: cust1Token });
    assert.equal(notifs.status, 200);
    assert.ok(notifs.data.data.notifications.length >= 2);
    const readRes = await req('/notifications/read-all', { method: 'PATCH', token: cust1Token });
    assert.equal(readRes.status, 200);
  });

  it('exposes non-PII public display board with handling staff name', async () => {
    const res = await req(`/queue/display?date=${tomorrow}`);
    assert.equal(res.status, 200);
    const text = JSON.stringify(res.data);
    assert.equal(text.includes('@example.com'), false, 'Public display must never leak emails');
    assert.ok(res.data.data.services.some((s) => s.code === 'TST'));
  });

  it('supports admin appointment search, custom date range, peakHourServices, staffPerformance, and audit logs', async () => {
    const searchRes = await req(`/appointments?search=TST-001&date=${nonHolidayPast}`, { token: adminToken });
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.data.data.appointments.length, 1);

    const badRange = await req('/admin/analytics?startDate=2026-12-31&endDate=2026-12-01', { token: adminToken });
    assert.equal(badRange.status, 400);

    const ana = await req(`/admin/analytics?startDate=${nonHolidayPast}&endDate=${tomorrow}`, { token: adminToken });
    assert.equal(ana.status, 200);
    const expectedDays = Math.floor((new Date(`${tomorrow}T00:00:00Z`) - new Date(`${nonHolidayPast}T00:00:00Z`)) / 86400000) + 1;
    assert.equal(ana.data.data.dailyVolume.length, expectedDays);
    assert.equal(ana.data.data.peakHours.length, 24);
    assert.ok(Array.isArray(ana.data.data.peakHourServices));
    assert.ok(Array.isArray(ana.data.data.staffPerformance));

    const audit = await req('/admin/audit-logs?limit=10', { token: adminToken });
    assert.equal(audit.status, 200);
    assert.ok(audit.data.data.logs.length > 0);

    // Partial custom range rejected (400)
    const partialAna = await req(`/admin/analytics?startDate=${today}`, { token: adminToken });
    assert.equal(partialAna.status, 400);

    // NoSQL operator injection & invalid pagination rejected (400)
    const injAudit = await req('/admin/audit-logs?action[$ne]=x', { token: adminToken });
    assert.equal(injAudit.status, 400);
    const badAuditPage = await req('/admin/audit-logs?limit=9999&page=abc', { token: adminToken });
    assert.equal(badAuditPage.status, 400);
    const injLeaves = await req('/leaves?status[$ne]=Cancelled', { token: adminToken });
    assert.equal(injLeaves.status, 400);
    const injSalaries = await req('/salaries?month[$ne]=2020-01', { token: adminToken });
    assert.equal(injSalaries.status, 400);

    // monitorQueues exposes servingTokens array
    const mon = await req(`/admin/queues?date=${today}`, { token: adminToken });
    assert.equal(mon.status, 200);
    assert.ok(Array.isArray(mon.data.data.queues[0].servingTokens));
  });

  it('supports partial-day & full-day staff leave, blocks booking, suggests alternatives, and notifies affected customers', async () => {
    const leaveDate = addDaysToDateKey(today, 3);

    // Staff 1 applies for partial-day leave 10:00–12:00 on leaveDate
    const applyRes = await req('/leaves', {
      method: 'POST',
      token: staff1Token,
      body: { date: leaveDate, isFullDay: false, startTime: '10:00', endTime: '12:00', reason: 'Medical checkup' },
    });
    assert.equal(applyRes.status, 201);
    const leaveId = applyRes.data.data.leave._id;

    // Overlapping partial-day leave blocked (409)
    const overlapRes = await req('/leaves', {
      method: 'POST',
      token: staff1Token,
      body: { date: leaveDate, isFullDay: false, startTime: '11:00', endTime: '13:00', reason: 'Overlap' },
    });
    assert.equal(overlapRes.status, 409);

    // Customer checks availability for Staff 1 -> 10:30 is blocked onLeave, 14:00 is open, alternativeStaff includes Staff 2
    const avail = await req(`/services/${svcId}/availability?date=${leaveDate}&staffId=${staff1Id}`, { token: cust1Token });
    assert.equal(avail.status, 200);
    const slot1030 = avail.data.data.slots.find((s) => s.slot === '10:30');
    const slot1400 = avail.data.data.slots.find((s) => s.slot === '14:00');
    assert.equal(slot1030.available, false);
    assert.equal(slot1030.onLeave, true);
    assert.equal(slot1400.available, true);
    assert.ok(avail.data.data.alternativeStaff.some((a) => a.name === 'Staff Two'));

    // Customer tries booking Staff 1 at 10:30 -> 409 STAFF_ON_LEAVE with nextAvailable!
    const blockedBook = await req('/appointments', {
      method: 'POST',
      token: cust1Token,
      body: { serviceId: svcId, appointmentDate: leaveDate, timeSlot: '10:30', preferredStaffId: staff1Id },
    });
    assert.equal(blockedBook.status, 409);
    assert.equal(blockedBook.data.details.reason, 'STAFF_ON_LEAVE');
    assert.ok(blockedBook.data.details.nextAvailable.length > 0);

    // Booking Staff 1 at 14:00 (outside partial leave window!) succeeds
    const outsideLeave = await req('/appointments', {
      method: 'POST',
      token: cust1Token,
      body: { serviceId: svcId, appointmentDate: leaveDate, timeSlot: '14:00', preferredStaffId: staff1Id },
    });
    assert.equal(outsideLeave.status, 201);

    // Staff 1 applies full-day leave covering that existing booking -> supersedes partial leave & notifies customer!
    const fullLeave = await req('/leaves', {
      method: 'POST',
      token: staff1Token,
      body: { date: leaveDate, isFullDay: true, reason: 'Emergency' },
    });
    assert.equal(fullLeave.status, 201);
    assert.equal(fullLeave.data.data.affectedAppointmentsCount, 1);

    // Cancel active full-day leave reopens slots & quota stays exact (0 used!)
    const cancelRes = await req(`/leaves/${fullLeave.data.data.leave._id}/cancel`, { method: 'PATCH', token: staff1Token });
    assert.equal(cancelRes.status, 200);

    // Leave quota & holidays returned
    const myLeaves = await req('/leaves/my', { token: staff1Token });
    assert.equal(myLeaves.status, 200);
    assert.equal(myLeaves.data.data.quota.totalLeaves, 20);
    assert.equal(myLeaves.data.data.quota.usedLeaves, 0);
    assert.equal(myLeaves.data.data.quota.remainingLeaves, 20);
    assert.ok(myLeaves.data.data.holidays.length > 0);
    // Keep leaveId referenced cleanly (already superseded)
    assert.ok(leaveId);
  });

  it('blocks staff self check-in, blocks Present on holidays, lets Admin/Reception mark & check-out, and supports custom reports', async () => {
    // Staff cannot mark their own attendance
    const selfAttempt = await req('/attendance/mark', {
      method: 'POST',
      token: staff1Token,
      body: { staffId: staff1Id, date: nonHolidayPast, status: 'Present' },
    });
    assert.equal(selfAttempt.status, 403);

    // Holiday (2026-12-25 Christmas Day) cannot be marked Present even by Admin/Reception
    const holidayBlocked = await req('/attendance/mark', {
      method: 'POST',
      token: adminToken,
      body: { staffId: staff1Id, date: '2026-12-25', status: 'Present' },
    });
    assert.equal(holidayBlocked.status, 409);

    // Future date cannot be marked Present
    const futureBlocked = await req('/attendance/mark', {
      method: 'POST',
      token: adminToken,
      body: { staffId: staff1Id, date: addDaysToDateKey(today, 2), status: 'Present' },
    });
    assert.equal(futureBlocked.status, 400);

    // Admin/Reception marks Staff 1 Present on a valid non-holiday date and checks out
    const markOk = await req('/attendance/mark', {
      method: 'POST',
      token: adminToken,
      body: { staffId: staff1Id, date: nonHolidayPast, status: 'Present' },
    });
    assert.equal(markOk.status, 200);
    const attId = markOk.data.data.record._id;

    const co = await req(`/attendance/${attId}/check-out`, { method: 'PATCH', token: adminToken });
    assert.equal(co.status, 200);
    assert.ok(co.data.data.record.checkOutAt);

    // Staff read-only custom range sees Christmas Day as Holiday
    const myAtt = await req('/attendance/my?startDate=2026-12-24&endDate=2026-12-25', { token: staff1Token });
    assert.equal(myAtt.status, 200);
    assert.equal(myAtt.data.data.summary.holidayDays, 1);

    // >366-day custom range rejected cleanly
    const tooWide = await req('/attendance/my?startDate=2020-01-01&endDate=2030-12-31', { token: staff1Token });
    assert.equal(tooWide.status, 400);

    // Invalid calendar date & invalid month rejected properly
    const badReport = await req('/queue/staff/report?period=custom&startDate=2026-02-31&endDate=2026-12-26', { token: staff1Token });
    assert.equal(badReport.status, 400);
    const badReportMonth = await req('/queue/staff/report?period=monthly&month=2026-13', { token: staff1Token });
    assert.equal(badReportMonth.status, 400);
    const badAttMonth = await req('/attendance/my?month=2026-13', { token: staff1Token });
    assert.equal(badAttMonth.status, 400);

    // Custom handled-customers report works
    const report = await req(
      `/queue/staff/report?period=custom&startDate=${nonHolidayPast}&endDate=${nonHolidayPast}`,
      { token: staff1Token }
    );
    assert.equal(report.status, 200);
    assert.ok(report.data.data.rows.length >= 1);
    assert.ok(report.data.data.rows[0].counterLabel);
  });

  it('supports admin salary creation, crediting with timestamp, locking credited payroll, and staff salary history', async () => {
    // Staff cannot create or credit salaries
    const staffDeny = await req('/salaries', {
      method: 'POST',
      token: staff1Token,
      body: { staffId: staff1Id, month: '2026-12', baseSalary: 50000 },
    });
    assert.equal(staffDeny.status, 403);

    // Admin adds Pending salary
    const created = await req('/salaries', {
      method: 'POST',
      token: adminToken,
      body: { staffId: staff1Id, month: '2026-12', baseSalary: 40000, bonus: 5000, deductions: 2000 },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.data.salary.netSalary, 43000);
    assert.equal(created.data.data.salary.status, 'Pending');
    const salId = created.data.data.salary._id;

    // Admin credits salary -> exact timestamp recorded
    const credited = await req(`/salaries/${salId}/credit`, {
      method: 'PATCH',
      token: adminToken,
      body: { transactionRef: 'TEST-TXN-001' },
    });
    assert.equal(credited.status, 200);
    assert.equal(credited.data.data.salary.status, 'Credited');
    assert.ok(credited.data.data.salary.creditedAt);

    // Double credit blocked
    const dupCredit = await req(`/salaries/${salId}/credit`, { method: 'PATCH', token: adminToken });
    assert.equal(dupCredit.status, 409);

    // Staff views salary history & summary
    const mySal = await req('/salaries/my', { token: staff1Token });
    assert.equal(mySal.status, 200);
    assert.equal(mySal.data.data.summary.totalCredited, 43000);
    assert.ok(mySal.data.data.summary.lastCreditedAt);

    // Invalid month rejected
    const badMonthSal = await req('/salaries', {
      method: 'POST',
      token: adminToken,
      body: { staffId: staff1Id, month: '2026-13', baseSalary: 40000 },
    });
    assert.equal(badMonthSal.status, 400);

    // Concurrent credit race -> strictly 1x200 + 1x409
    const raceCreated = await req('/salaries', {
      method: 'POST',
      token: adminToken,
      body: { staffId: staff1Id, month: '2026-10', baseSalary: 35000 },
    });
    assert.equal(raceCreated.status, 201);
    const raceCredit = await Promise.all([
      req(`/salaries/${raceCreated.data.data.salary._id}/credit`, { method: 'PATCH', token: adminToken }),
      req(`/salaries/${raceCreated.data.data.salary._id}/credit`, { method: 'PATCH', token: adminToken }),
    ]);
    assert.deepEqual(raceCredit.map((r) => r.status).sort(), [200, 409]);

    // Holiday leave blocked (if upcoming holiday exists in 2026 list; otherwise past holiday returns 400)
    const upcomingHoliday = HOLIDAYS_2026.find((h) => h.date >= today);
    const holidayLeave = await req('/leaves', {
      method: 'POST',
      token: staff1Token,
      body: { date: upcomingHoliday ? upcomingHoliday.date : '2026-12-25', isFullDay: true, reason: 'Xmas' },
    });
    assert.equal(holidayLeave.status, upcomingHoliday ? 409 : 400);

    const raceDate = addDaysToDateKey(today, 9);
    const leaveRace = await Promise.all([
      req('/leaves', { method: 'POST', token: staff1Token, body: { date: raceDate, isFullDay: true } }),
      req('/leaves', { method: 'POST', token: staff1Token, body: { date: raceDate, isFullDay: true } }),
    ]);
    assert.deepEqual(leaveRace.map((r) => r.status).sort(), [201, 409]);

    const raceLeaveId = leaveRace.find((r) => r.status === 201).data.data.leave._id;
    const cancelRace = await Promise.all([
      req(`/leaves/${raceLeaveId}/cancel`, { method: 'PATCH', token: staff1Token }),
      req(`/leaves/${raceLeaveId}/cancel`, { method: 'PATCH', token: staff1Token }),
    ]);
    assert.deepEqual(cancelRace.map((r) => r.status).sort(), [200, 409]);

    // Invalid body.queueDate on call-next returns 400
    const badCallDate = await req(`/queue/staff/${svcId}/call-next`, {
      method: 'POST',
      token: staff1Token,
      body: { queueDate: '2026-02-31' },
    });
    assert.equal(badCallDate.status, 400);
  });

  it('supports shift handover token release, myLeavesToday awareness, and admin missed check-out correction', async () => {
    // 1. Seed a Waiting token on nonHolidayPast, call it, verify myLeavesToday field, then release it back to Waiting
    const [appt] = await Appointment.create([{
      customerId: (await User.findOne({ email: `${PREFIX}.c1@example.com` }))._id,
      serviceId: svcId,
      appointmentDate: nonHolidayPast,
      timeSlot: '11:00',
      status: 'Waiting',
    }]);
    const [tok] = await QueueToken.create([{
      tokenNumber: 99,
      displayCode: 'TST-099',
      serviceId: svcId,
      customerId: appt.customerId,
      appointmentId: appt._id,
      queueDate: nonHolidayPast,
      status: 'Waiting',
    }]);
    appt.tokenId = tok._id;
    await appt.save();

    const qBoard = await req(`/queue/staff/${svcId}?date=${nonHolidayPast}`, { token: staff1Token });
    assert.equal(qBoard.status, 200);
    assert.ok(Array.isArray(qBoard.data.data.myLeavesToday));

    const called = await req(`/queue/staff/${svcId}/call-next`, {
      method: 'POST',
      token: staff1Token,
      body: { queueDate: nonHolidayPast, counterLabel: 'Counter 7' },
    });
    assert.equal(called.status, 200);

    // Colleague cannot release someone else's token (403)
    const hijackRel = await req(`/queue/tokens/${tok._id}/release`, { method: 'PATCH', token: staff2Token });
    assert.equal(hijackRel.status, 403);

    // Owner releases token back to Waiting cleanly
    const rel = await req(`/queue/tokens/${tok._id}/release`, { method: 'PATCH', token: staff1Token });
    assert.equal(rel.status, 200);
    assert.equal(rel.data.data.token.status, 'Waiting');
    assert.equal(rel.data.data.token.handledBy, null);
    assert.equal(rel.data.data.token.counterLabel, '');

    // 2. Missed check-out (>24h) flagged & Admin can correct check-out time cleanly
    const staleDate = addDaysToDateKey(today, -3);
    const staleCheckIn = new Date(`${staleDate}T09:00:00+05:30`);
    const staleAtt = await StaffAttendance.create({
      staffId: staff1Id,
      date: staleDate,
      status: 'Present',
      checkInAt: staleCheckIn,
    });

    const roster = await req(`/attendance?date=${staleDate}`, { token: adminToken });
    assert.equal(roster.status, 200);
    const st1Row = roster.data.data.roster.find((r) => String(r.staff._id) === String(staff1Id));
    assert.equal(st1Row.missedCheckOut, true);

    const normalCo = await req(`/attendance/${staleAtt._id}/check-out`, { method: 'PATCH', token: adminToken });
    assert.equal(normalCo.status, 409);

    const badFix = await req(`/attendance/${staleAtt._id}/correct-checkout`, {
      method: 'PATCH',
      token: adminToken,
      body: { checkOutTime: '08:00' },
    });
    assert.equal(badFix.status, 400);

    const okFix = await req(`/attendance/${staleAtt._id}/correct-checkout`, {
      method: 'PATCH',
      token: adminToken,
      body: { checkOutTime: '17:00', notes: 'Verified with desk log' },
    });
    assert.equal(okFix.status, 200);
    assert.equal(okFix.data.data.record.totalHours, 8);
  });

  it('enforces receptionist portal permissions and serves live customer chatbot queries', async () => {
    const recUser = await User.create({
      name: 'Test Receptionist',
      email: `${PREFIX}.reception@example.com`,
      password: 'Password123',
      role: 'receptionist',
      isActive: true,
    });
    createdUserIds.push(recUser._id);
    const recToken = (
      await req('/auth/login', {
        method: 'POST',
        body: { email: `${PREFIX}.reception@example.com`, password: 'Password123' },
      })
    ).data.data.token;

    // Receptionist can view attendance roster & leaves read-only
    const recAtt = await req(`/attendance?date=${nonHolidayPast}`, { token: recToken });
    assert.equal(recAtt.status, 200);
    const recLeaves = await req('/leaves', { token: recToken });
    assert.equal(recLeaves.status, 200);

    // Receptionist CANNOT mark herself Present (403 — strictly Admin only!)
    const selfMark = await req('/attendance/mark', {
      method: 'POST',
      token: recToken,
      body: { staffId: recUser._id, date: nonHolidayPast, status: 'Present' },
    });
    assert.equal(selfMark.status, 403);

    // Admin CAN mark Receptionist Present & Receptionist CANNOT check herself out (403)
    const adminMarkRec = await req('/attendance/mark', {
      method: 'POST',
      token: adminToken,
      body: { staffId: recUser._id, date: nonHolidayPast, status: 'Present' },
    });
    assert.equal(adminMarkRec.status, 200);
    const selfCo = await req(`/attendance/${adminMarkRec.data.data.record._id}/check-out`, {
      method: 'PATCH',
      token: recToken,
    });
    assert.equal(selfCo.status, 403);

    // Receptionist CAN view her own attendance, apply/view leave, and view salary history
    const recMyAtt = await req('/attendance/my', { token: recToken });
    assert.equal(recMyAtt.status, 200);
    const recLeaveDate = addDaysToDateKey(today, 11);
    const recApplyLv = await req('/leaves', {
      method: 'POST',
      token: recToken,
      body: { date: recLeaveDate, isFullDay: true, reason: 'Personal' },
    });
    assert.equal(recApplyLv.status, 201);
    const recMyLv = await req(`/leaves/my?year=${recLeaveDate.slice(0, 4)}`, { token: recToken });
    assert.equal(recMyLv.status, 200);
    assert.equal(recMyLv.data.data.quota.usedLeaves, 1);
    const recMySal = await req('/salaries/my', { token: recToken });
    assert.equal(recMySal.status, 200);

    // Receptionist strictly blocked from admin/salary/queue/chatbot endpoints (403)
    const recBlocks = await Promise.all([
      req('/admin/analytics', { token: recToken }),
      req('/salaries', { token: recToken }),
      req(`/queue/staff/${svcId}/call-next`, { method: 'POST', token: recToken, body: { queueDate: nonHolidayPast } }),
      req('/chat', { method: 'POST', token: recToken, body: { message: 'hi' } }),
    ]);
    assert.deepEqual(recBlocks.map((r) => r.status), [403, 403, 403, 403]);

    // Customer chatbot returns live service & hours responses; blank message rejected 400
    const badChat = await req('/chat', { method: 'POST', token: cust1Token, body: { message: '   ' } });
    assert.equal(badChat.status, 400);

    const svcChat = await req('/chat', { method: 'POST', token: cust1Token, body: { message: 'What services are available?' } });
    assert.equal(svcChat.status, 200);
    assert.ok(svcChat.data.data.reply.includes('Automated Test Queue'));

    const hrsChat = await req('/chat', { method: 'POST', token: cust1Token, body: { message: 'What are your clinic hours?' } });
    assert.equal(hrsChat.status, 200);
    assert.ok(hrsChat.data.data.reply.includes('09:00 AM'));

    // Admin sees both service staff and receptionist via role=team
    const teamRes = await req('/admin/users?role=team&limit=50', { token: adminToken });
    assert.equal(teamRes.status, 200);
    assert.ok(teamRes.data.data.users.some((u) => u.role === 'receptionist'));
    assert.ok(teamRes.data.data.users.some((u) => u.role === 'staff'));

    // Admin can fetch staff ratings summary + individual customer feedback reasons
    const ratingsRes = await req('/admin/ratings', { token: adminToken });
    assert.equal(ratingsRes.status, 200);
    assert.ok(Array.isArray(ratingsRes.data.data.staffSummary));
    assert.ok(ratingsRes.data.data.reviews.length >= 1);
    assert.ok(ratingsRes.data.data.reviews[0].feedback.length > 0);
    const badRatingFilter = await req('/admin/ratings?rating=9', { token: adminToken });
    assert.equal(badRatingFilter.status, 400);
    const recDeniedRatings = await req('/admin/ratings', { token: recToken });
    assert.equal(recDeniedRatings.status, 403);

    // 2027 holiday (Republic Day 2027-01-26) blocks leave applications (409)
    const hol2027Leave = await req('/leaves', {
      method: 'POST',
      token: staff1Token,
      body: { date: '2027-01-26', isFullDay: true, reason: 'Republic Day' },
    });
    assert.equal(hol2027Leave.status, 409);

    // Receptionist lookup, walk-in booking (new visitor), attendance history with markedBy, and bulk check-out
    const lookupRes = await req('/appointments/lookup-customers?search=autotest', { token: recToken });
    assert.equal(lookupRes.status, 200);
    assert.ok(lookupRes.data.data.customers.length >= 1);

    const walkInDate = addDaysToDateKey(today, 5);
    const walkInEmail = `${PREFIX}.walkin@example.com`;
    const walkIn = await req('/appointments/walk-in', {
      method: 'POST',
      token: recToken,
      body: {
        customerName: 'Walk In Guest',
        customerEmail: walkInEmail,
        customerPhone: '9999988888',
        serviceId: svcId,
        appointmentDate: walkInDate,
        timeSlot: '11:00',
        notes: 'Senior citizen',
      },
    });
    assert.equal(walkIn.status, 201);
    assert.ok(walkIn.data.data.token.displayCode.startsWith('TST-'));
    createdUserIds.push(walkIn.data.data.customer._id);

    const recAppts = await req(`/appointments?search=${encodeURIComponent(walkInEmail)}`, { token: recToken });
    assert.equal(recAppts.status, 200);
    assert.equal(recAppts.data.data.appointments.length, 1);

    const hist = await req(`/attendance/history?startDate=${nonHolidayPast}&endDate=${today}`, { token: recToken });
    assert.equal(hist.status, 200);
    assert.ok(Array.isArray(hist.data.data.records));

    // Bulk check-out checks out open today shift safely
    await req('/attendance/mark', {
      method: 'POST',
      token: recToken,
      body: { staffId: staff1Id, date: today, status: 'Present', notes: 'Front desk note' },
    });
    const bulkCo = await req('/attendance/check-out-all', {
      method: 'POST',
      token: recToken,
      body: { date: today },
    });
    assert.equal(bulkCo.status, 200);
    assert.ok(bulkCo.data.data.checkedOutCount >= 1);
  });

  it('restricts receptionist check-in requests strictly to authorized Front Desk devices with Admin approval', async () => {
    const rec2 = await User.create({
      name: 'Desk Priya Test',
      email: `${PREFIX}.deskpriya@example.com`,
      password: 'Password123',
      role: 'receptionist',
      isActive: true,
    });
    createdUserIds.push(rec2._id);
    const rec2Token = (
      await req('/auth/login', {
        method: 'POST',
        body: { email: `${PREFIX}.deskpriya@example.com`, password: 'Password123' },
      })
    ).data.data.token;

    try {
      // 1. No device token -> 403 blocked
      const noDev = await req('/check-in-requests', { method: 'POST', token: rec2Token, body: { note: 'From phone' } });
      assert.equal(noDev.status, 403);
      assert.equal(noDev.data.details.reason, 'DEVICE_NOT_AUTHORIZED');

      // 2. Forged device token -> 403 blocked
      const forged = await req('/check-in-requests', {
        method: 'POST',
        token: rec2Token,
        headers: { 'X-Desk-Device-Token': 'forged-token-123' },
        body: {},
      });
      assert.equal(forged.status, 403);

      // 3. Admin generates one-time enrollment code
      const enrollRes = await req('/check-in-requests/devices', {
        method: 'POST',
        token: adminToken,
        body: { label: 'Autotest Desk PC' },
      });
      assert.equal(enrollRes.status, 201);
      const { enrollCode, device } = enrollRes.data.data;

      // 4. Bind Front Desk browser once
      const bindRes = await req('/check-in-requests/bind-device', {
        method: 'POST',
        token: rec2Token,
        body: { enrollCode },
      });
      assert.equal(bindRes.status, 200);
      const deskToken = bindRes.data.data.deviceToken;
      assert.ok(deskToken.length >= 32);

      // 5. Reusing enrollment code on a second device fails (400)
      const reuse = await req('/check-in-requests/bind-device', {
        method: 'POST',
        token: rec2Token,
        body: { enrollCode },
      });
      assert.equal(reuse.status, 400);

      // 6. Authorized device status is true
      const devStatus = await req('/check-in-requests/device-status', {
        token: rec2Token,
        headers: { 'X-Desk-Device-Token': deskToken },
      });
      assert.equal(devStatus.data.data.authorized, true);

      // 7. Request from authorized Front Desk device succeeds (201)
      const sent = await req('/check-in-requests', {
        method: 'POST',
        token: rec2Token,
        headers: { 'X-Desk-Device-Token': deskToken },
        body: { note: 'Arrived on time' },
      });
      assert.equal(sent.status, 201);
      const reqId = sent.data.data.request._id;

      // 8. Duplicate request same day blocked (409)
      const dup = await req('/check-in-requests', {
        method: 'POST',
        token: rec2Token,
        headers: { 'X-Desk-Device-Token': deskToken },
        body: {},
      });
      assert.equal(dup.status, 409);

      // 9. Concurrent Admin double-approve -> 1x200 + 1x409 & Present attendance saved!
      const race = await Promise.all([
        req(`/check-in-requests/${reqId}/review`, { method: 'PATCH', token: adminToken, body: { decision: 'Approved' } }),
        req(`/check-in-requests/${reqId}/review`, { method: 'PATCH', token: adminToken, body: { decision: 'Approved' } }),
      ]);
      assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);

      const attSaved = await StaffAttendance.findOne({ staffId: rec2._id, date: today }).lean();
      assert.equal(attSaved.status, 'Present');

      // 10. Revoking device immediately disables it
      const rev = await req(`/check-in-requests/devices/${device._id}/revoke`, {
        method: 'PATCH',
        token: adminToken,
      });
      assert.equal(rev.status, 200);
      const afterRev = await req('/check-in-requests/device-status', {
        token: rec2Token,
        headers: { 'X-Desk-Device-Token': deskToken },
      });
      assert.equal(afterRev.data.data.authorized, false);
    } finally {
      await CheckInRequest.deleteMany({ staffId: rec2._id });
      await AuthorizedDevice.deleteMany({ label: 'Autotest Desk PC' });
    }
  });
});
