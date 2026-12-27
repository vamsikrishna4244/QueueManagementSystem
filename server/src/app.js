import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import authRoutes from './routes/authRoutes.js';
import serviceRoutes from './routes/serviceRoutes.js';
import appointmentRoutes from './routes/appointmentRoutes.js';
import queueRoutes from './routes/queueRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import leaveRoutes from './routes/leaveRoutes.js';
import attendanceRoutes from './routes/attendanceRoutes.js';
import salaryRoutes from './routes/salaryRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import checkInRequestRoutes from './routes/checkInRequestRoutes.js';
import holidayRoutes from './routes/holidayRoutes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

const app = express();

const allowedOrigin = process.env.CLIENT_URL || 'http://localhost:5173';

// Security HTTP headers (disable CSP here since this is a pure JSON API)
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: false }));

app.use(
  cors({
    origin: allowedOrigin,
    credentials: true,
  })
);
app.use(express.json({ limit: '100kb' }));

// Defense-in-depth: reject MongoDB operator / bracket-notation keys in query params or JSON bodies
const hasUnsafeKey = (obj) => {
  if (!obj || typeof obj !== 'object') return false;
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('[$')) return true;
    if (typeof obj[key] === 'object' && hasUnsafeKey(obj[key])) return true;
  }
  return false;
};
app.use((req, res, next) => {
  if (hasUnsafeKey(req.query) || hasUnsafeKey(req.body)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid query or request key syntax',
    });
  }
  return next();
});

// Gentle brute-force guard for auth endpoints only (skipped during local automated test runs if DISABLE_AUTH_RATE_LIMIT=true)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.DISABLE_AUTH_RATE_LIMIT === 'true',
  message: {
    success: false,
    message: 'Too many authentication attempts. Please try again shortly.',
  },
});

app.get('/api/health', (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    success: dbReady,
    service: 'QueuePilot API',
    status: dbReady ? 'ok' : 'degraded',
    database: dbReady ? 'connected' : 'disconnected',
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/forgot-password', authLimiter);
app.use('/api/auth/reset-password', authLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/services', serviceRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/queue', queueRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/leaves', leaveRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/salaries', salaryRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/check-in-requests', checkInRequestRoutes);
app.use('/api/holidays', holidayRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
