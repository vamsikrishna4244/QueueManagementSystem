import crypto from 'node:crypto';
import { Appointment, Notification, QueueToken, User } from '../models/index.js';
import {
  bookAppointmentWithToken,
  cancelAppointmentWithToken,
  rescheduleAppointmentWithToken,
} from '../services/appointmentService.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { isStaffAssignedToService } from '../middleware/auth.js';
import { QUEUE_STATUS, ROLES } from '../utils/constants.js';
import { formatSlotLabel, getTodayQueueDate } from '../utils/dateHelper.js';
import { emitQueueUpdated } from '../sockets/socketServer.js';
import { logActivity } from '../utils/auditLogger.js';

export const createAppointment = asyncHandler(async (req, res) => {
  const {
    serviceId,
    appointmentDate = getTodayQueueDate(),
    timeSlot = '',
    notes = '',
    preferredStaffId = null,
  } = req.body;

  const data = await bookAppointmentWithToken({
    customerId: req.user._id,
    serviceId,
    appointmentDate,
    timeSlot,
    notes,
    preferredStaffId: preferredStaffId || null,
  });

  emitQueueUpdated({
    serviceId,
    queueDate: data.token.queueDate,
    action: 'booked',
    displayCode: data.token.displayCode,
    status: data.token.status,
  });

  Notification.create({
    userId: req.user._id,
    title: `Booking Confirmed: ${data.token.displayCode}`,
    message: `${data.service.name} on ${data.token.queueDate}${
      data.appointment.timeSlot ? ` at ${formatSlotLabel(data.appointment.timeSlot)}` : ''
    }.`,
    type: 'success',
  }).catch(() => {});

  res.status(201).json({
    success: true,
    message: `Appointment booked! Your token is ${data.token.displayCode}`,
    data,
  });
});

export const listMyAppointments = asyncHandler(async (req, res) => {
  const page = req.query.page || 1;
  const limit = req.query.limit || 20;
  const skip = (page - 1) * limit;

  const filter = { customerId: req.user._id };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.startDate || req.query.endDate) {
    filter.appointmentDate = {};
    if (req.query.startDate) filter.appointmentDate.$gte = req.query.startDate;
    if (req.query.endDate) filter.appointmentDate.$lte = req.query.endDate;
  } else if (req.query.date) {
    filter.appointmentDate = req.query.date;
  }
  if (req.query.serviceId) filter.serviceId = req.query.serviceId;
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    const safe = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = { $regex: safe, $options: 'i' };
    const matchedTokens = await QueueToken.find({
      customerId: req.user._id,
      displayCode: regex,
    })
      .select('_id')
      .lean();
    const matchedServices = await Appointment.model('Service')
      .find({ $or: [{ name: regex }, { code: regex }] })
      .select('_id')
      .lean();
    filter.$or = [
      ...(matchedTokens.length ? [{ tokenId: { $in: matchedTokens.map((t) => t._id) } }] : []),
      ...(matchedServices.length ? [{ serviceId: { $in: matchedServices.map((s) => s._id) } }] : []),
      { notes: regex },
    ];
    if (!filter.$or.length) {
      return res.status(200).json({
        success: true,
        data: { appointments: [], pagination: { page, limit, total: 0, totalPages: 1 } },
      });
    }
  }

  const [appointments, total] = await Promise.all([
    Appointment.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('serviceId', 'name code avgDurationMinutes isActive')
      .populate('preferredStaffId', 'name')
      .populate('bookedBy', 'name role')
      .populate(
        'tokenId',
        'tokenNumber displayCode status queueDate calledAt servingAt completedAt skippedAt cancelledAt'
      )
      .lean(),
    Appointment.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    data: {
      appointments,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
  });
});

export const listAllAppointments = asyncHandler(async (req, res) => {
  const page = req.query.page || 1;
  const limit = req.query.limit || 20;
  const skip = (page - 1) * limit;

  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.startDate || req.query.endDate) {
    filter.appointmentDate = {};
    if (req.query.startDate) filter.appointmentDate.$gte = req.query.startDate;
    if (req.query.endDate) filter.appointmentDate.$lte = req.query.endDate;
  } else if (req.query.date) {
    filter.appointmentDate = req.query.date;
  }
  if (req.query.serviceId) filter.serviceId = req.query.serviceId;

  if (req.query.search) {
    const safe = req.query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = { $regex: safe, $options: 'i' };
    const [matchedUsers, matchedTokens] = await Promise.all([
      User.find({ $or: [{ name: regex }, { email: regex }] })
        .select('_id')
        .lean(),
      QueueToken.find({ displayCode: regex }).select('appointmentId').lean(),
    ]);
    filter.$or = [
      { customerId: { $in: matchedUsers.map((u) => u._id) } },
      { _id: { $in: matchedTokens.map((t) => t.appointmentId) } },
    ];
  }

  const [appointments, total] = await Promise.all([
    Appointment.find(filter)
      .sort({ appointmentDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('customerId', 'name email phone')
      .populate('serviceId', 'name code avgDurationMinutes isActive')
      .populate('preferredStaffId', 'name')
      .populate('bookedBy', 'name role')
      .populate(
        'tokenId',
        'tokenNumber displayCode status queueDate calledAt servingAt completedAt skippedAt cancelledAt'
      )
      .lean(),
    Appointment.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    data: {
      appointments,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
  });
});

export const getAppointmentById = asyncHandler(async (req, res) => {
  const appointment = await Appointment.findById(req.params.id)
    .populate('customerId', 'name email phone')
    .populate('serviceId', 'name code avgDurationMinutes isActive')
    .populate(
      'tokenId',
      'tokenNumber displayCode status queueDate calledAt servingAt completedAt skippedAt cancelledAt'
    )
    .lean();

  if (!appointment) {
    throw new ApiError(404, 'Appointment not found');
  }

  const isOwner = String(appointment.customerId._id) === String(req.user._id);
  const isAdmin = req.user.role === ROLES.ADMIN;
  const isReception = req.user.role === ROLES.RECEPTIONIST;
  const isAssignedStaff = isStaffAssignedToService(
    req.user,
    appointment.serviceId._id
  );

  if (!isOwner && !isAdmin && !isReception && !isAssignedStaff) {
    throw new ApiError(403, 'You do not have access to this appointment');
  }

  res.status(200).json({
    success: true,
    data: { appointment },
  });
});

export const cancelAppointment = asyncHandler(async (req, res) => {
  const data = await cancelAppointmentWithToken({
    appointmentId: req.params.id,
    actor: req.user,
    cancelReason: req.body.cancelReason || '',
  });

  emitQueueUpdated({
    serviceId: data.token.serviceId,
    queueDate: data.token.queueDate,
    action: 'cancelled',
    displayCode: data.token.displayCode,
    status: data.token.status,
  });

  if (req.user.role === ROLES.ADMIN) {
    await logActivity({
      actor: req.user,
      action: 'appointment.cancelled',
      targetType: 'Appointment',
      targetId: data.appointment._id,
      summary: `Admin cancelled token ${data.token.displayCode}`,
    });
  }

  Notification.create({
    userId: data.appointment.customerId,
    title: `Appointment Cancelled: ${data.token.displayCode}`,
    message: `Your token for ${data.token.queueDate} was cancelled.`,
    type: 'warning',
  }).catch(() => {});

  res.status(200).json({
    success: true,
    message: `Appointment and token ${data.token.displayCode} cancelled`,
    data,
  });
});

export const rescheduleAppointment = asyncHandler(async (req, res) => {
  const data = await rescheduleAppointmentWithToken({
    appointmentId: req.params.id,
    actor: req.user,
    appointmentDate: req.body.appointmentDate,
    timeSlot: req.body.timeSlot,
    preferredStaffId: req.body.preferredStaffId || null,
    notes: req.body.notes,
  });

  if (data.oldDate !== data.token.queueDate) {
    emitQueueUpdated({
      serviceId: data.token.serviceId,
      queueDate: data.oldDate,
      action: 'rescheduled_out',
      displayCode: data.token.displayCode,
      status: data.token.status,
    });
  }
  emitQueueUpdated({
    serviceId: data.token.serviceId,
    queueDate: data.token.queueDate,
    action: 'rescheduled',
    displayCode: data.token.displayCode,
    status: data.token.status,
  });

  Notification.create({
    userId: data.appointment.customerId,
    title: `Appointment Rescheduled: ${data.token.displayCode}`,
    message: `Moved to ${data.token.queueDate} at ${formatSlotLabel(data.appointment.timeSlot)}.`,
    type: 'info',
  }).catch(() => {});

  res.status(200).json({
    success: true,
    message: `Rescheduled! Your token is ${data.token.displayCode} on ${data.token.queueDate}`,
    data,
  });
});

export const rateAppointment = asyncHandler(async (req, res) => {
  const {
    rating,
    feedback = '',
    receptionRating = null,
    receptionFeedback = '',
  } = req.body;
  const appointment = await Appointment.findById(req.params.id);
  if (!appointment) {
    throw new ApiError(404, 'Appointment not found');
  }
  if (String(appointment.customerId) !== String(req.user._id)) {
    throw new ApiError(403, 'You can only rate your own appointments');
  }
  if (appointment.status !== QUEUE_STATUS.COMPLETED) {
    throw new ApiError(409, 'Only Completed appointments can be rated');
  }

  appointment.rating = rating;
  appointment.feedback = feedback;
  appointment.ratedAt = new Date();

  if (receptionRating && appointment.bookedBy) {
    appointment.receptionRating = receptionRating;
    appointment.receptionFeedback = receptionFeedback;
    appointment.receptionRatedAt = new Date();
  }
  await appointment.save();

  res.status(200).json({
    success: true,
    message: 'Thank you for your feedback!',
    data: { appointment: appointment.toJSON() },
  });
});

export const lookupCustomers = asyncHandler(async (req, res) => {
  const search = String(req.query.search || '').trim();
  const filter = { role: ROLES.CUSTOMER, isActive: true };
  if (search) {
    const safe = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = { $regex: safe, $options: 'i' };
    filter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
  }
  const customers = await User.find(filter)
    .select('name email phone')
    .sort({ name: 1 })
    .limit(10)
    .lean();

  res.status(200).json({
    success: true,
    data: { customers },
  });
});

export const createWalkInAppointment = asyncHandler(async (req, res) => {
  const {
    customerId = null,
    customerName = '',
    customerEmail = '',
    customerPhone = '',
    serviceId,
    appointmentDate = getTodayQueueDate(),
    timeSlot = '',
    preferredStaffId = null,
    notes = '',
  } = req.body;

  let customer = null;
  if (customerId) {
    customer = await User.findOne({ _id: customerId, role: ROLES.CUSTOMER, isActive: true });
    if (!customer) {
      throw new ApiError(404, 'Selected customer account not found');
    }
  } else {
    const cleanEmail = String(customerEmail || '').trim().toLowerCase();
    const cleanName = String(customerName || '').trim();
    if (!cleanEmail || !cleanName) {
      throw new ApiError(400, 'Provide an existing customerId or both customerName and customerEmail');
    }
    customer = await User.findOne({ email: cleanEmail });
    if (customer && customer.role !== ROLES.CUSTOMER) {
      throw new ApiError(409, 'That email belongs to a staff or admin account');
    }
    if (!customer) {
      const tempPass = `${crypto.randomBytes(9).toString('base64url')}A1`;
      customer = await User.create({
        name: cleanName,
        email: cleanEmail,
        phone: String(customerPhone || '').trim(),
        password: tempPass,
        role: ROLES.CUSTOMER,
        isActive: true,
      });
    }
  }

  const walkInNote = notes
    ? `[Walk-in] ${notes}`
    : '[Walk-in] Booked at reception desk';

  const data = await bookAppointmentWithToken({
    customerId: customer._id,
    serviceId,
    appointmentDate,
    timeSlot,
    notes: walkInNote,
    preferredStaffId: preferredStaffId || null,
    bookedBy: req.user._id,
  });

  emitQueueUpdated({
    serviceId,
    queueDate: data.token.queueDate,
    action: 'booked',
    displayCode: data.token.displayCode,
    status: data.token.status,
  });

  Notification.create({
    userId: customer._id,
    title: `Walk-In Token Issued: ${data.token.displayCode}`,
    message: `${data.service.name} on ${data.token.queueDate}${
      data.appointment.timeSlot ? ` at ${formatSlotLabel(data.appointment.timeSlot)}` : ''
    }. Booked by Front Desk.`,
    type: 'success',
  }).catch(() => {});

  await logActivity({
    actor: req.user,
    action: 'appointment.walkin_booked',
    targetType: 'Appointment',
    targetId: data.appointment._id,
    summary: `Issued walk-in token ${data.token.displayCode} for ${customer.name}`,
  });

  res.status(201).json({
    success: true,
    message: `Walk-in token ${data.token.displayCode} issued for ${customer.name}!`,
    data: {
      ...data,
      customer: {
        _id: customer._id,
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
      },
    },
  });
});
