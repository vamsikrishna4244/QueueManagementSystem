import { Server } from 'socket.io';
import mongoose from 'mongoose';
import { Service, User } from '../models/index.js';
import { verifyToken } from '../utils/jwt.js';
import { isStaffAssignedToService } from '../middleware/auth.js';
import { ROLES } from '../utils/constants.js';
import { getTodayQueueDate, isValidQueueDate } from '../utils/dateHelper.js';

let ioInstance = null;
let displayNamespace = null;

export const getServiceRoom = (serviceId, queueDate) =>
  `service:${String(serviceId)}:${queueDate}`;

export const getUserRoom = (userId) => `user:${String(userId)}`;

export const initSocketServer = (httpServer) => {
  const allowedOrigin = process.env.CLIENT_URL || 'http://localhost:5173';

  const io = new Server(httpServer, {
    cors: {
      origin: allowedOrigin,
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  // Authenticate every WebSocket connection using JWT in handshake.auth.token
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) {
        return next(new Error('Authentication token required'));
      }
      const payload = verifyToken(token);
      const user = await User.findById(payload.sub);
      if (!user || !user.isActive) {
        return next(new Error('Account not found or deactivated'));
      }
      socket.user = user;
      return next();
    } catch {
      return next(new Error('Invalid or expired authentication token'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.user;

    // Personal room for targeted notifications (e.g., "Your token is called!")
    socket.join(getUserRoom(user._id));

    // Admins observe all live service updates cleanly
    if (user.role === ROLES.ADMIN) {
      socket.join('admin:monitor');
    }

    socket.on('queue:join', async (payload = {}, ack) => {
      try {
        const serviceId = payload.serviceId;
        const queueDate = payload.queueDate || getTodayQueueDate();

        if (!mongoose.Types.ObjectId.isValid(serviceId) || !isValidQueueDate(queueDate)) {
          if (typeof ack === 'function') ack({ ok: false, message: 'Invalid room parameters' });
          return;
        }

        if (user.role === ROLES.STAFF && !isStaffAssignedToService(user, serviceId)) {
          if (typeof ack === 'function') ack({ ok: false, message: 'Not assigned to this service' });
          return;
        }

        if (user.role === ROLES.CUSTOMER) {
          const service = await Service.findById(serviceId).select('isActive').lean();
          if (!service || !service.isActive) {
            if (typeof ack === 'function') ack({ ok: false, message: 'Service not available' });
            return;
          }
        }

        const room = getServiceRoom(serviceId, queueDate);
        await socket.join(room);
        if (typeof ack === 'function') ack({ ok: true, room });
      } catch {
        if (typeof ack === 'function') ack({ ok: false, message: 'Failed to join queue room' });
      }
    });

    socket.on('queue:leave', async (payload = {}) => {
      const { serviceId, queueDate = getTodayQueueDate() } = payload;
      if (serviceId && isValidQueueDate(queueDate)) {
        await socket.leave(getServiceRoom(serviceId, queueDate));
      }
    });
  });

  ioInstance = io;

  // Read-only public namespace for lobby TV display boards (non-PII signals only)
  displayNamespace = io.of('/display');
  displayNamespace.on('connection', () => {});

  return io;
};

/**
 * Broadcasts a non-PII queue change signal so scoped clients refresh their own REST view.
 */
export const emitQueueUpdated = ({
  serviceId,
  queueDate,
  action,
  displayCode = null,
  status = null,
}) => {
  if (!ioInstance) return;
  const payload = {
    serviceId: String(serviceId),
    queueDate,
    action,
    displayCode,
    status,
    timestamp: new Date().toISOString(),
  };

  ioInstance.to(getServiceRoom(serviceId, queueDate)).emit('queue:updated', payload);
  ioInstance.to('admin:monitor').emit('queue:updated', payload);
  if (displayNamespace) {
    displayNamespace.emit('display:updated', payload);
  }
};

/**
 * Sends a targeted notification only to the customer whose token was called.
 */
export const emitTokenCalled = ({
  customerId,
  serviceId,
  serviceName,
  queueDate,
  displayCode,
  counterLabel = '',
}) => {
  if (!ioInstance || !customerId) return;
  ioInstance.to(getUserRoom(customerId)).emit('token:called', {
    serviceId: String(serviceId),
    serviceName: serviceName || 'your service',
    queueDate,
    displayCode,
    counterLabel,
    timestamp: new Date().toISOString(),
  });
};
