import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import {
  Appointment,
  QueueCounter,
  QueueToken,
  Service,
  User,
} from '../models/index.js';
import { QUEUE_STATUS, ROLES } from './constants.js';
import { formatTokenDisplay, getTodayQueueDate } from './dateHelper.js';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run demo data seeder in production.');
  process.exit(1);
}

const DEMO_CUSTOMERS = [
  { name: 'Aarav Mehta', email: 'demo.aarav@queuepilot.local', phone: '9810000011' },
  { name: 'Ananya Nair', email: 'demo.ananya@queuepilot.local', phone: '9810000012' },
  { name: 'Kabir Joshi', email: 'demo.kabir@queuepilot.local', phone: '9810000013' },
  { name: 'Sneha Kulkarni', email: 'demo.sneha@queuepilot.local', phone: '9810000014' },
  { name: 'Rohan Das', email: 'demo.rohan@queuepilot.local', phone: '9810000015' },
  { name: 'Priya Iyer', email: 'demo.priya@queuepilot.local', phone: '9810000016' },
  { name: 'Vikram Singh', email: 'demo.vikram@queuepilot.local', phone: '9810000017' },
  { name: 'Neha Kapoor', email: 'demo.neha@queuepilot.local', phone: '9810000018' },
];

const dateOffsetKey = (daysAgo) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return getTodayQueueDate(d);
};

const createRecord = async ({
  customer,
  service,
  queueDate,
  status,
  staff = null,
  waitMins = 8,
  serveMins = 12,
  timeSlot = '10:30 AM',
  notes = '',
}) => {
  const counter = await QueueCounter.findOneAndUpdate(
    { serviceId: service._id, queueDate },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  const tokenNumber = counter.seq;
  const displayCode = formatTokenDisplay(service.code, tokenNumber);

  const baseTime = new Date(`${queueDate}T09:00:00Z`);
  // Adjust slightly if today so timestamps never appear in the future
  const createdAt =
    queueDate === getTodayQueueDate()
      ? new Date(Date.now() - (waitMins + serveMins + 10) * 60000)
      : new Date(baseTime.getTime() + tokenNumber * 12 * 60000);

  const calledAt =
    status === QUEUE_STATUS.WAITING || status === QUEUE_STATUS.CANCELLED
      ? null
      : new Date(createdAt.getTime() + waitMins * 60000);
  const servingAt =
    status === QUEUE_STATUS.SERVING || status === QUEUE_STATUS.COMPLETED
      ? new Date(calledAt.getTime() + 2 * 60000)
      : null;
  const completedAt =
    status === QUEUE_STATUS.COMPLETED
      ? new Date(servingAt.getTime() + serveMins * 60000)
      : null;
  const skippedAt =
    status === QUEUE_STATUS.SKIPPED
      ? new Date(calledAt.getTime() + 4 * 60000)
      : null;
  const cancelledAt =
    status === QUEUE_STATUS.CANCELLED
      ? new Date(createdAt.getTime() + 5 * 60000)
      : null;

  const appointment = await Appointment.create({
    customerId: customer._id,
    serviceId: service._id,
    appointmentDate: queueDate,
    timeSlot,
    notes,
    status,
    cancelledBy: status === QUEUE_STATUS.CANCELLED ? customer._id : null,
    cancelReason: status === QUEUE_STATUS.CANCELLED ? 'Schedule changed' : '',
  });

  const token = await QueueToken.create({
    tokenNumber,
    displayCode,
    serviceId: service._id,
    customerId: customer._id,
    appointmentId: appointment._id,
    queueDate,
    status,
    handledBy: staff ? staff._id : null,
    calledAt,
    servingAt,
    completedAt,
    skippedAt,
    cancelledAt,
  });

  // Backdate createdAt explicitly via native collection so analytics wait times are realistic
  await Promise.all([
    Appointment.updateOne({ _id: appointment._id }, { $set: { tokenId: token._id, createdAt } }),
    QueueToken.collection.updateOne({ _id: token._id }, { $set: { createdAt } }),
  ]);
};

const runDemoSeed = async () => {
  await connectDB();

  const existingDemoTokens = await User.findOne({ email: DEMO_CUSTOMERS[0].email });
  if (existingDemoTokens) {
    const count = await QueueToken.countDocuments({ customerId: existingDemoTokens._id });
    if (count > 0) {
      console.log('Demo bookings already exist — skipping to keep seed idempotent.');
      await mongoose.disconnect();
      return;
    }
  }

  const services = await Service.find({ code: { $in: ['GEN', 'DEN', 'BIL', 'LAB'] } });
  if (services.length < 4) {
    console.error('Run "npm run seed" first so base services and staff exist.');
    await mongoose.disconnect();
    process.exit(1);
  }
  const byCode = Object.fromEntries(services.map((s) => [s.code, s]));

  const staffClinic = await User.findOne({ email: 'staff.clinic@queuepilot.local' });
  const staffDental = await User.findOne({ email: 'staff.dental@queuepilot.local' });
  const staffDesk = await User.findOne({ email: 'staff.desk@queuepilot.local' });
  const mainCustomer = await User.findOne({ email: 'customer@queuepilot.local' });

  const customers = [];
  for (const data of DEMO_CUSTOMERS) {
    const existing = await User.findOne({ email: data.email });
    customers.push(
      existing ||
        (await User.create({
          ...data,
          password: 'Customer@1234',
          role: ROLES.CUSTOMER,
          isActive: true,
        }))
    );
  }

  let created = 0;

  // 1) Past 6 days of realistic history (feeds Recharts 7-day trend + avg wait/service KPIs)
  const historyPlan = [
    { daysAgo: 6, code: 'GEN', count: 3, statuses: ['Completed', 'Completed', 'Cancelled'] },
    { daysAgo: 6, code: 'BIL', count: 2, statuses: ['Completed', 'Skipped'] },
    { daysAgo: 5, code: 'DEN', count: 3, statuses: ['Completed', 'Completed', 'Completed'] },
    { daysAgo: 5, code: 'LAB', count: 2, statuses: ['Completed', 'Cancelled'] },
    { daysAgo: 4, code: 'GEN', count: 4, statuses: ['Completed', 'Completed', 'Skipped', 'Completed'] },
    { daysAgo: 4, code: 'BIL', count: 2, statuses: ['Completed', 'Completed'] },
    { daysAgo: 3, code: 'DEN', count: 3, statuses: ['Completed', 'Skipped', 'Completed'] },
    { daysAgo: 3, code: 'LAB', count: 3, statuses: ['Completed', 'Completed', 'Cancelled'] },
    { daysAgo: 2, code: 'GEN', count: 4, statuses: ['Completed', 'Completed', 'Completed', 'Cancelled'] },
    { daysAgo: 2, code: 'BIL', count: 3, statuses: ['Completed', 'Completed', 'Skipped'] },
    { daysAgo: 1, code: 'GEN', count: 4, statuses: ['Completed', 'Completed', 'Completed', 'Skipped'] },
    { daysAgo: 1, code: 'DEN', count: 2, statuses: ['Completed', 'Cancelled'] },
    { daysAgo: 1, code: 'LAB', count: 3, statuses: ['Completed', 'Completed', 'Completed'] },
  ];

  for (const row of historyPlan) {
    const service = byCode[row.code];
    const staff = ['GEN', 'DEN'].includes(row.code) ? staffClinic : staffDesk;
    const queueDate = dateOffsetKey(row.daysAgo);

    for (let i = 0; i < row.count; i++) {
      const status = row.statuses[i % row.statuses.length];
      const cust = customers[(row.daysAgo + i) % customers.length];
      await createRecord({
        customer: cust,
        service,
        queueDate,
        status,
        staff: status === QUEUE_STATUS.CANCELLED ? null : staff,
        waitMins: 6 + ((row.daysAgo + i * 3) % 14),
        serveMins: 8 + ((i * 4 + row.daysAgo) % 12),
        timeSlot: `${9 + i}:00 AM`,
      });
      created++;
    }
  }

  // Give the main demo login customer 1 past Completed visit (leaves today free for fresh booking!)
  if (mainCustomer) {
    await createRecord({
      customer: mainCustomer,
      service: byCode.GEN,
      queueDate: dateOffsetKey(1),
      status: QUEUE_STATUS.COMPLETED,
      staff: staffClinic,
      waitMins: 9,
      serveMins: 14,
      timeSlot: '11:00 AM',
      notes: 'Routine follow-up check-up',
    });
    created++;
  }

  // 2) Today's live queues across all 4 services (each customer gets at most 1 active token per service)
  const today = getTodayQueueDate();
  const todayPlan = [
    // General Consultation (GEN): 1 Completed, 1 Cancelled, 1 Serving (Maya), 4 Waiting
    { code: 'GEN', custIdx: 0, status: 'Completed', waitMins: 7, serveMins: 11, notes: 'Annual checkup' },
    { code: 'GEN', custIdx: 1, status: 'Cancelled', waitMins: 0, serveMins: 0, notes: 'Rescheduling' },
    { code: 'GEN', custIdx: 2, status: 'Serving', waitMins: 8, serveMins: 5, notes: 'Fever consultation' },
    { code: 'GEN', custIdx: 3, status: 'Waiting', waitMins: 0, serveMins: 0, notes: 'Prescription refill' },
    { code: 'GEN', custIdx: 4, status: 'Waiting', waitMins: 0, serveMins: 0, notes: 'General inquiry' },
    { code: 'GEN', custIdx: 5, status: 'Waiting', waitMins: 0, serveMins: 0, notes: 'Follow-up' },
    { code: 'GEN', custIdx: 6, status: 'Waiting', waitMins: 0, serveMins: 0, notes: 'Blood pressure check' },

    // Dental Care (DEN): 1 Completed, 1 Serving (Dr. Kabir Rao), 2 Waiting
    { code: 'DEN', custIdx: 0, status: 'Completed', waitMins: 12, serveMins: 22, notes: 'Cleaning' },
    { code: 'DEN', custIdx: 1, status: 'Serving', waitMins: 14, serveMins: 10, notes: 'Toothache check' },
    { code: 'DEN', custIdx: 2, status: 'Waiting', waitMins: 0, serveMins: 0, notes: 'Routine exam' },
    { code: 'DEN', custIdx: 7, status: 'Waiting', waitMins: 0, serveMins: 0, notes: 'Consultation' },

    // Billing & Accounts (BIL): 1 Skipped, 1 Called, 2 Waiting
    { code: 'BIL', custIdx: 3, status: 'Skipped', waitMins: 6, serveMins: 0, notes: 'Insurance query' },
    { code: 'BIL', custIdx: 4, status: 'Called', waitMins: 5, serveMins: 0, notes: 'Invoice receipt' },
    { code: 'BIL', custIdx: 5, status: 'Waiting', waitMins: 0, serveMins: 0, notes: 'Payment help' },
    { code: 'BIL', custIdx: 7, status: 'Waiting', waitMins: 0, serveMins: 0, notes: 'Claim status' },

    // Lab Diagnostics (LAB): 2 Completed, 2 Waiting
    { code: 'LAB', custIdx: 1, status: 'Completed', waitMins: 6, serveMins: 9, notes: 'Blood sample' },
    { code: 'LAB', custIdx: 6, status: 'Completed', waitMins: 8, serveMins: 10, notes: 'Report pickup' },
    { code: 'LAB', custIdx: 0, status: 'Waiting', waitMins: 0, serveMins: 0, notes: 'Lab test' },
    { code: 'LAB', custIdx: 4, status: 'Waiting', waitMins: 0, serveMins: 0, notes: 'Thyroid panel' },
  ];

  for (const item of todayPlan) {
    const service = byCode[item.code];
    const staff =
      item.code === 'GEN'
        ? staffClinic
        : item.code === 'DEN'
          ? staffDental || staffClinic
          : staffDesk;
    await createRecord({
      customer: customers[item.custIdx],
      service,
      queueDate: today,
      status: item.status,
      staff: ['Waiting', 'Cancelled'].includes(item.status) ? null : staff,
      waitMins: item.waitMins,
      serveMins: item.serveMins,
      notes: item.notes,
      timeSlot: 'Today',
    });
    created++;
  }

  console.log(`Demo seed complete: ${customers.length} demo customers, ${created} appointments & tokens created.`);
  await mongoose.disconnect();
};

runDemoSeed().catch(async (err) => {
  console.error('Demo seed failed:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
