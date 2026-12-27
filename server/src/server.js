import 'dotenv/config';
import http from 'node:http';
import mongoose from 'mongoose';
import app from './app.js';
import { connectDB } from './config/db.js';
import { initSocketServer } from './sockets/socketServer.js';
import { Holiday, OrgSetting } from './models/index.js';
import { seedDefaultHolidaysAndSettings } from './utils/holidays.js';

const PORT = Number(process.env.PORT) || 5000;
const server = http.createServer(app);
const io = initSocketServer(server);

let shuttingDown = false;
const gracefulShutdown = (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${signal} received — shutting down QueuePilot API gracefully...`);

  io.close(() => {
    server.close(async () => {
      try {
        await mongoose.disconnect();
        console.log('MongoDB disconnected. Goodbye.');
        process.exit(0);
      } catch (err) {
        console.error('Error during MongoDB disconnect:', err.message);
        process.exit(1);
      }
    });
  });

  // Safety timeout if open sockets stall shutdown
  setTimeout(() => {
    console.error('Forced shutdown after timeout.');
    process.exit(1);
  }, 8000).unref();
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

const startServer = async () => {
  try {
    await connectDB();
    await seedDefaultHolidaysAndSettings(Holiday, OrgSetting);
    server.listen(PORT, () => {
      console.log(`QueuePilot API listening on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error(`Failed to start server: ${error.message}`);
    process.exit(1);
  }
};

startServer();
