import mongoose from 'mongoose';
import {
  Appointment,
  QueueCounter,
  QueueToken,
  Service,
  StaffLeave,
  User,
} from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import {
  ACTIVE_QUEUE_STATUSES,
  CANCELLABLE_STATUSES,
  QUEUE_STATUS,
  ROLES,
} from '../utils/constants.js';
import {
  BOOKING_TIME_SLOTS,
  addDaysToDateKey,
  formatSlotLabel,
  formatTokenDisplay,
  getCurrentMinutesInQueueTz,
  getTodayQueueDate,
  isValidSlot,
} from '../utils/dateHelper.js';
import {
  doesLeaveCoverSlot,
  findNextAvailableSlots,
  formatLeaveWindow,
  isSlotPastForToday,
} from './availabilityService.js';

export const bookAppointmentWithToken = async ({
  customerId,
  serviceId,
  appointmentDate,
  timeSlot = '',
  notes = '',
  preferredStaffId = null,
  bookedBy = null,
}) => {
  const today = getTodayQueueDate();
  const nowMinutes = getCurrentMinutesInQueueTz();

  if (appointmentDate < today) {
    throw new ApiError(400, 'Cannot book an appointment in the past');
  }

  let resolvedSlot = String(timeSlot || '').trim();
  if (resolvedSlot && !isValidSlot(resolvedSlot)) {
    throw new ApiError(
      400,
      `Invalid time slot "${resolvedSlot}". Choose a slot between 9:00 AM and 4:30 PM.`
    );
  }

  // If no slot passed, auto-select earliest future slot for the date (or reject if closed today!)
  if (!resolvedSlot) {
    const firstOpen = BOOKING_TIME_SLOTS.find(
      (s) => !isSlotPastForToday(appointmentDate, s, today, nowMinutes)
    );
    if (!firstOpen) {
      const nextAvailable = await findNextAvailableSlots({
        serviceId,
        fromDate: addDaysToDateKey(appointmentDate, 1),
        preferredStaffId: preferredStaffId || null,
        limit: 4,
      });
      throw new ApiError(
        400,
        `Bookings for ${appointmentDate} are closed (service hours are 9:00 AM – 5:00 PM). Please pick an upcoming date and time.`,
        { reason: 'DAY_CLOSED', nextAvailable }
      );
    }
    resolvedSlot = firstOpen;
  } else if (isSlotPastForToday(appointmentDate, resolvedSlot, today, nowMinutes)) {
    const nextAvailable = await findNextAvailableSlots({
      serviceId,
      fromDate: appointmentDate,
      preferredStaffId: preferredStaffId || null,
      limit: 4,
    });
    throw new ApiError(
      400,
      `The selected time slot (${formatSlotLabel(resolvedSlot)}) on ${appointmentDate} has already passed. Please choose an upcoming time.`,
      { reason: 'PAST_SLOT', nextAvailable }
    );
  }

  const session = await mongoose.startSession();
  let result = null;

  try {
    await session.withTransaction(async () => {
      const service = await Service.findById(serviceId).session(session);
      if (!service) {
        throw new ApiError(404, 'Service not found');
      }
      if (!service.isActive) {
        throw new ApiError(400, 'This service is currently inactive');
      }

      let preferredStaff = null;
      if (preferredStaffId) {
        preferredStaff = await User.findOne({
          _id: preferredStaffId,
          role: ROLES.STAFF,
          isActive: true,
          assignedServices: serviceId,
        })
          .select('name email')
          .session(session);

        if (!preferredStaff) {
          throw new ApiError(
            400,
            'Preferred staff member is not active or not assigned to this service'
          );
        }

        const staffLeaves = await StaffLeave.find({
          staffId: preferredStaff._id,
          date: appointmentDate,
          status: 'Active',
        }).session(session);
        const coveringLeave = staffLeaves.find((l) => doesLeaveCoverSlot(l, resolvedSlot));
        if (coveringLeave) {
          const nextAvailable = await findNextAvailableSlots({
            serviceId,
            fromDate: appointmentDate,
            preferredStaffId: preferredStaff._id,
            limit: 4,
          });
          const windowLabel = formatLeaveWindow(coveringLeave);
          throw new ApiError(
            409,
            `${preferredStaff.name} is on leave on ${appointmentDate} (${windowLabel}). Please choose another staff member or time slot.`,
            {
              reason: 'STAFF_ON_LEAVE',
              staffName: preferredStaff.name,
              leaveWindow: windowLabel,
              nextAvailable,
            }
          );
        }

        const staffBusy = await Appointment.findOne({
          preferredStaffId: preferredStaff._id,
          appointmentDate,
          timeSlot: resolvedSlot,
          status: { $in: ACTIVE_QUEUE_STATUSES },
        }).session(session);

        if (staffBusy) {
          const nextAvailable = await findNextAvailableSlots({
            serviceId,
            fromDate: appointmentDate,
            preferredStaffId: preferredStaff._id,
            limit: 4,
          });
          throw new ApiError(
            409,
            `${preferredStaff.name} is not available on ${appointmentDate} at ${formatSlotLabel(resolvedSlot)}. Please choose another available slot below.`,
            {
              reason: 'STAFF_UNAVAILABLE',
              staffName: preferredStaff.name,
              nextAvailable,
            }
          );
        }
      }

      const existingActive = await QueueToken.findOne({
        customerId,
        serviceId,
        queueDate: appointmentDate,
        status: { $in: ACTIVE_QUEUE_STATUSES },
      }).session(session);

      if (existingActive) {
        throw new ApiError(
          409,
          `You already have active token ${existingActive.displayCode} for this service on ${appointmentDate}`
        );
      }

      const bookedCount = await Appointment.countDocuments({
        serviceId,
        appointmentDate,
        status: { $ne: QUEUE_STATUS.CANCELLED },
      }).session(session);

      if (bookedCount >= service.dailyCapacity) {
        const nextAvailable = await findNextAvailableSlots({
          serviceId,
          fromDate: addDaysToDateKey(appointmentDate, 1),
          preferredStaffId: preferredStaff?._id || null,
          limit: 4,
        });
        throw new ApiError(
          409,
          `Daily capacity (${service.dailyCapacity}) reached for ${service.name} on ${appointmentDate}`,
          { reason: 'CAPACITY_FULL', nextAvailable }
        );
      }

      // Atomic counter increment per (serviceId, queueDate)
      const counter = await QueueCounter.findOneAndUpdate(
        { serviceId, queueDate: appointmentDate },
        { $inc: { seq: 1 } },
        { new: true, upsert: true, session }
      );

      const tokenNumber = counter.seq;
      const displayCode = formatTokenDisplay(service.code, tokenNumber);

      const [appointment] = await Appointment.create(
        [
          {
            customerId,
            serviceId,
            appointmentDate,
            timeSlot: resolvedSlot,
            notes,
            preferredStaffId: preferredStaff?._id || null,
            assignedStaffId: preferredStaff?._id || null,
            bookedBy: bookedBy || null,
            status: QUEUE_STATUS.WAITING,
          },
        ],
        { session }
      );

      const [token] = await QueueToken.create(
        [
          {
            tokenNumber,
            displayCode,
            serviceId,
            customerId,
            appointmentId: appointment._id,
            queueDate: appointmentDate,
            preferredStaffId: preferredStaff?._id || null,
            status: QUEUE_STATUS.WAITING,
          },
        ],
        { session }
      );

      appointment.tokenId = token._id;
      await appointment.save({ session });

      const waitingAhead = await QueueToken.countDocuments({
        serviceId,
        queueDate: appointmentDate,
        status: QUEUE_STATUS.WAITING,
        tokenNumber: { $lt: tokenNumber },
      }).session(session);

      result = {
        appointment: appointment.toJSON(),
        token: token.toJSON(),
        service: {
          _id: service._id,
          name: service.name,
          code: service.code,
          avgDurationMinutes: service.avgDurationMinutes,
        },
        preferredStaff: preferredStaff
          ? { _id: preferredStaff._id, name: preferredStaff.name }
          : null,
        queuePosition: waitingAhead + 1,
        waitingAhead,
        estimatedWaitMinutes: waitingAhead * service.avgDurationMinutes,
      };
    });

    return result;
  } catch (err) {
    if (err.code === 11000) {
      const keyPattern = err.keyPattern || {};
      if (keyPattern.preferredStaffId) {
        const nextAvailable = await findNextAvailableSlots({
          serviceId,
          fromDate: appointmentDate,
          preferredStaffId,
          limit: 4,
        });
        throw new ApiError(
          409,
          'Your preferred staff member was just booked for that time slot. Please choose another available slot.',
          { reason: 'STAFF_UNAVAILABLE', nextAvailable }
        );
      }
      throw new ApiError(
        409,
        'You already have an active token for this service on the selected date'
      );
    }
    throw err;
  } finally {
    await session.endSession();
  }
};

export const cancelAppointmentWithToken = async ({
  appointmentId,
  actor,
  cancelReason = '',
}) => {
  const session = await mongoose.startSession();
  let result = null;

  try {
    await session.withTransaction(async () => {
      const existing = await Appointment.findById(appointmentId).session(session);
      if (!existing) {
        throw new ApiError(404, 'Appointment not found');
      }

      const isOwner = String(existing.customerId) === String(actor._id);
      const isAdmin = actor.role === ROLES.ADMIN;
      if (!isOwner && !isAdmin) {
        throw new ApiError(403, 'You are not allowed to cancel this appointment');
      }

      if (!CANCELLABLE_STATUSES.includes(existing.status)) {
        throw new ApiError(
          409,
          `Cannot cancel appointment in "${existing.status}" status`
        );
      }

      const appointment = await Appointment.findOneAndUpdate(
        { _id: appointmentId, status: { $in: CANCELLABLE_STATUSES } },
        {
          $set: {
            status: QUEUE_STATUS.CANCELLED,
            cancelledBy: actor._id,
            cancelReason,
          },
        },
        { new: true, session }
      );

      if (!appointment) {
        throw new ApiError(
          409,
          'Appointment status changed concurrently and could not be cancelled'
        );
      }

      const token = await QueueToken.findOneAndUpdate(
        {
          appointmentId: appointment._id,
          status: { $in: CANCELLABLE_STATUSES },
        },
        {
          $set: {
            status: QUEUE_STATUS.CANCELLED,
            cancelledAt: new Date(),
          },
        },
        { new: true, session }
      );

      if (!token) {
        throw new ApiError(
          409,
          'Queue token status changed concurrently and could not be cancelled'
        );
      }

      result = {
        appointment: appointment.toJSON(),
        token: token.toJSON(),
      };
    });

    return result;
  } finally {
    await session.endSession();
  }
};

export const rescheduleAppointmentWithToken = async ({
  appointmentId,
  actor,
  appointmentDate,
  timeSlot,
  preferredStaffId = null,
  notes,
}) => {
  const today = getTodayQueueDate();
  const nowMinutes = getCurrentMinutesInQueueTz();

  if (appointmentDate < today) {
    throw new ApiError(400, 'Cannot reschedule to a past date');
  }
  if (!isValidSlot(timeSlot)) {
    throw new ApiError(
      400,
      `Invalid time slot "${timeSlot}". Choose a slot between 9:00 AM and 4:30 PM.`
    );
  }
  if (isSlotPastForToday(appointmentDate, timeSlot, today, nowMinutes)) {
    const existingForHint = await Appointment.findById(appointmentId).select('serviceId').lean();
    const nextAvailable = existingForHint
      ? await findNextAvailableSlots({
          serviceId: existingForHint.serviceId,
          fromDate: appointmentDate,
          preferredStaffId: preferredStaffId || null,
          limit: 4,
        })
      : [];
    throw new ApiError(
      400,
      `The selected time slot (${formatSlotLabel(timeSlot)}) on ${appointmentDate} has already passed.`,
      { reason: 'PAST_SLOT', nextAvailable }
    );
  }

  const session = await mongoose.startSession();
  let result = null;

  try {
    await session.withTransaction(async () => {
      const existing = await Appointment.findById(appointmentId).session(session);
      if (!existing) {
        throw new ApiError(404, 'Appointment not found');
      }

      const isOwner = String(existing.customerId) === String(actor._id);
      const isAdmin = actor.role === ROLES.ADMIN;
      if (!isOwner && !isAdmin) {
        throw new ApiError(403, 'You are not allowed to reschedule this appointment');
      }

      if (existing.status !== QUEUE_STATUS.WAITING) {
        throw new ApiError(
          409,
          `Only Waiting appointments can be rescheduled (current status: "${existing.status}")`
        );
      }

      const service = await Service.findById(existing.serviceId).session(session);
      if (!service || !service.isActive) {
        throw new ApiError(400, 'This service is no longer active');
      }

      const oldDate = existing.appointmentDate;
      const dateChanged = oldDate !== appointmentDate;

      let preferredStaff = null;
      if (preferredStaffId) {
        preferredStaff = await User.findOne({
          _id: preferredStaffId,
          role: ROLES.STAFF,
          isActive: true,
          assignedServices: service._id,
        })
          .select('name email')
          .session(session);

        if (!preferredStaff) {
          throw new ApiError(400, 'Preferred staff member is not available for this service');
        }

        const staffLeaves = await StaffLeave.find({
          staffId: preferredStaff._id,
          date: appointmentDate,
          status: 'Active',
        }).session(session);
        const coveringLeave = staffLeaves.find((l) => doesLeaveCoverSlot(l, timeSlot));
        if (coveringLeave) {
          const nextAvailable = await findNextAvailableSlots({
            serviceId: service._id,
            fromDate: appointmentDate,
            preferredStaffId: preferredStaff._id,
            limit: 4,
          });
          const windowLabel = formatLeaveWindow(coveringLeave);
          throw new ApiError(
            409,
            `${preferredStaff.name} is on leave on ${appointmentDate} (${windowLabel}). Please choose another staff member or time slot.`,
            {
              reason: 'STAFF_ON_LEAVE',
              staffName: preferredStaff.name,
              leaveWindow: windowLabel,
              nextAvailable,
            }
          );
        }

        const staffBusy = await Appointment.findOne({
          _id: { $ne: existing._id },
          preferredStaffId: preferredStaff._id,
          appointmentDate,
          timeSlot,
          status: { $in: ACTIVE_QUEUE_STATUSES },
        }).session(session);

        if (staffBusy) {
          const nextAvailable = await findNextAvailableSlots({
            serviceId: service._id,
            fromDate: appointmentDate,
            preferredStaffId: preferredStaff._id,
            limit: 4,
          });
          throw new ApiError(
            409,
            `${preferredStaff.name} is not available on ${appointmentDate} at ${formatSlotLabel(timeSlot)}.`,
            { reason: 'STAFF_UNAVAILABLE', staffName: preferredStaff.name, nextAvailable }
          );
        }
      }

      if (dateChanged) {
        const conflict = await QueueToken.findOne({
          customerId: existing.customerId,
          serviceId: service._id,
          queueDate: appointmentDate,
          status: { $in: ACTIVE_QUEUE_STATUSES },
        }).session(session);

        if (conflict) {
          throw new ApiError(
            409,
            `You already have active token ${conflict.displayCode} for ${service.name} on ${appointmentDate}`
          );
        }

        const bookedCount = await Appointment.countDocuments({
          serviceId: service._id,
          appointmentDate,
          status: { $ne: QUEUE_STATUS.CANCELLED },
        }).session(session);

        if (bookedCount >= service.dailyCapacity) {
          throw new ApiError(409, `Daily capacity reached for ${service.name} on ${appointmentDate}`);
        }
      }

      const tokenDoc = await QueueToken.findById(existing.tokenId).session(session);
      if (!tokenDoc || tokenDoc.status !== QUEUE_STATUS.WAITING) {
        throw new ApiError(409, 'Token status changed concurrently. Please refresh.');
      }

      if (dateChanged) {
        const counter = await QueueCounter.findOneAndUpdate(
          { serviceId: service._id, queueDate: appointmentDate },
          { $inc: { seq: 1 } },
          { new: true, upsert: true, session }
        );
        tokenDoc.queueDate = appointmentDate;
        tokenDoc.tokenNumber = counter.seq;
        tokenDoc.displayCode = formatTokenDisplay(service.code, counter.seq);
      }
      tokenDoc.preferredStaffId = preferredStaff?._id || null;
      await tokenDoc.save({ session });

      existing.appointmentDate = appointmentDate;
      existing.timeSlot = timeSlot;
      existing.preferredStaffId = preferredStaff?._id || null;
      existing.assignedStaffId = preferredStaff?._id || null;
      if (notes !== undefined) existing.notes = notes;
      await existing.save({ session });

      result = {
        oldDate,
        appointment: existing.toJSON(),
        token: tokenDoc.toJSON(),
        preferredStaff: preferredStaff
          ? { _id: preferredStaff._id, name: preferredStaff.name }
          : null,
      };
    });

    return result;
  } catch (err) {
    if (err.code === 11000) {
      throw new ApiError(409, 'Selected slot or date conflicts with an existing booking');
    }
    throw err;
  } finally {
    await session.endSession();
  }
};
