import { Notification } from '../models/index.js';
import asyncHandler from '../utils/asyncHandler.js';

export const listMyNotifications = asyncHandler(async (req, res) => {
  const notifications = await Notification.find({ userId: req.user._id })
    .sort({ createdAt: -1 })
    .limit(30)
    .lean();

  res.status(200).json({
    success: true,
    data: {
      notifications,
      unreadCount: notifications.filter((n) => !n.read).length,
    },
  });
});

export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  await Notification.updateMany(
    { userId: req.user._id, read: false },
    { $set: { read: true } }
  );
  res.status(200).json({
    success: true,
    message: 'All notifications marked as read',
  });
});

export const clearMyNotifications = asyncHandler(async (req, res) => {
  await Notification.deleteMany({ userId: req.user._id });
  res.status(200).json({
    success: true,
    message: 'Notifications cleared',
  });
});
