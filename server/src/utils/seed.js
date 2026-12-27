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
import { ROLES } from './constants.js';

if (process.env.NODE_ENV === 'production' && !process.env.SEED_ADMIN_PASSWORD) {
  console.error('Refusing to seed in production without SEED_ADMIN_PASSWORD');
  process.exit(1);
}

const seedServicesData = [
  {
    name: 'General Consultation',
    code: 'GEN',
    description: 'Primary check-ups, follow-ups, and general inquiries.',
    avgDurationMinutes: 15,
    dailyCapacity: 80,
  },
  {
    name: 'Dental Care',
    code: 'DEN',
    description: 'Dental check-ups, cleanings, and routine procedures.',
    avgDurationMinutes: 25,
    dailyCapacity: 40,
  },
  {
    name: 'Billing & Accounts',
    code: 'BIL',
    description: 'Invoices, insurance claims, and payment assistance.',
    avgDurationMinutes: 10,
    dailyCapacity: 100,
  },
  {
    name: 'Lab Diagnostics',
    code: 'LAB',
    description: 'Sample collection, test scheduling, and report pickup.',
    avgDurationMinutes: 12,
    dailyCapacity: 60,
  },
];

const ensureUser = async ({ name, email, password, phone, role, assignedServices = [] }) => {
  const existing = await User.findOne({ email });
  if (existing) {
    if (role === ROLES.STAFF && assignedServices.length > 0) {
      existing.assignedServices = assignedServices;
      await existing.save();
    }
    return existing;
  }
  return User.create({
    name,
    email,
    password,
    phone,
    role,
    assignedServices,
    isActive: true,
  });
};

const runSeed = async () => {
  await connectDB();

  for (const Model of [User, Service, Appointment, QueueToken, QueueCounter]) {
    await Model.syncIndexes();
  }

  const admin = await ensureUser({
    name: 'QueuePilot Admin',
    email: process.env.SEED_ADMIN_EMAIL || 'admin@queuepilot.local',
    password: process.env.SEED_ADMIN_PASSWORD || 'Admin@1234',
    phone: '9000000001',
    role: ROLES.ADMIN,
  });

  const serviceDocs = [];
  for (const item of seedServicesData) {
    const svc = await Service.findOneAndUpdate(
      { code: item.code },
      { $setOnInsert: { ...item, isActive: true, createdBy: admin._id } },
      { new: true, upsert: true }
    );
    serviceDocs.push(svc);
  }

  const byCode = Object.fromEntries(serviceDocs.map((s) => [s.code, s._id]));

  await ensureUser({
    name: 'Maya Patel',
    email: process.env.SEED_STAFF_CLINIC_EMAIL || 'staff.clinic@queuepilot.local',
    password: process.env.SEED_STAFF_PASSWORD || 'Staff@1234',
    phone: '9000000002',
    role: ROLES.STAFF,
    assignedServices: [byCode.GEN, byCode.DEN],
  });

  await ensureUser({
    name: 'Dr. Kabir Rao',
    email: process.env.SEED_STAFF_DENTAL_EMAIL || 'staff.dental@queuepilot.local',
    password: process.env.SEED_STAFF_PASSWORD || 'Staff@1234',
    phone: '9000000005',
    role: ROLES.STAFF,
    assignedServices: [byCode.DEN],
  });

  await ensureUser({
    name: 'Arjun Verma',
    email: process.env.SEED_STAFF_DESK_EMAIL || 'staff.desk@queuepilot.local',
    password: process.env.SEED_STAFF_PASSWORD || 'Staff@1234',
    phone: '9000000003',
    role: ROLES.STAFF,
    assignedServices: [byCode.BIL, byCode.LAB],
  });

  await ensureUser({
    name: 'Priya Nair',
    email: process.env.SEED_RECEPTION_EMAIL || 'reception@queuepilot.local',
    password: process.env.SEED_RECEPTION_PASSWORD || 'Reception@1234',
    phone: '9000000006',
    role: ROLES.RECEPTIONIST,
  });

  await ensureUser({
    name: 'Riya Sharma',
    email: process.env.SEED_CUSTOMER_EMAIL || 'customer@queuepilot.local',
    password: process.env.SEED_CUSTOMER_PASSWORD || 'Customer@1234',
    phone: '9000000004',
    role: ROLES.CUSTOMER,
  });

  console.log(`Seed complete: ${serviceDocs.length} services, 1 admin, 3 staff, 1 receptionist, 1 customer.`);
  await mongoose.disconnect();
};

runSeed().catch(async (err) => {
  console.error('Seed failed:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
