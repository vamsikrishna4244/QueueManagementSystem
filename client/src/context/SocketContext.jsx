import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import api from '../services/api.js';
import { useAuth } from './AuthContext.jsx';

const SocketContext = createContext(null);
const SOUND_KEY = 'queuepilot_sound_enabled';

const getNotificationPerm = () => {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission;
};

const playCallChime = () => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
    return true;
  } catch {
    return false;
  }
};

export function SocketProvider({ children }) {
  const { token, user, isAuthenticated } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [lastCallAlert, setLastCallAlert] = useState(null);
  const [alertStatus, setAlertStatus] = useState('');
  const [notifications, setNotifications] = useState([]);
  const [notificationPermission, setNotificationPermission] = useState(getNotificationPerm);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    const saved = localStorage.getItem(SOUND_KEY);
    return saved === null ? true : saved === 'true';
  });

  const soundRef = useRef(soundEnabled);
  useEffect(() => {
    soundRef.current = soundEnabled;
    localStorage.setItem(SOUND_KEY, String(soundEnabled));
  }, [soundEnabled]);

  // Load persisted notifications from MongoDB (syncs across devices/tabs)
  const refreshNotifications = useCallback(async () => {
    if (!isAuthenticated || !token) {
      setNotifications([]);
      return;
    }
    try {
      const { data } = await api.get('/notifications');
      const items = (data.data.notifications || []).map((n) => ({
        id: n._id,
        title: n.title,
        message: n.message,
        type: n.type,
        read: n.read,
        timestamp: n.createdAt,
      }));
      setNotifications(items);
    } catch {
      // Keep current notifications if network momentarily fails
    }
  }, [isAuthenticated, token]);

  useEffect(() => {
    refreshNotifications();
  }, [refreshNotifications]);

  const pushNotification = useCallback(({ id, title, message, type = 'info' }) => {
    setNotifications((prev) => {
      if (id && prev.some((n) => n.id === id)) return prev;
      const entry = {
        id: id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title,
        message,
        type,
        read: false,
        timestamp: new Date().toISOString(),
      };
      return [entry, ...prev].slice(0, 30);
    });
  }, []);

  const markAllRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      await api.patch('/notifications/read-all');
    } catch {
      // Ignore transient failure
    }
  }, []);

  const clearNotifications = useCallback(async () => {
    setNotifications([]);
    try {
      await api.delete('/notifications');
    } catch {
      // Ignore transient failure
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !token) {
      setSocket(null);
      setConnected(false);
      setLastCallAlert(null);
      return undefined;
    }

    const socketUrl = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';
    const client = io(socketUrl, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 1500,
    });

    client.on('connect', () => setConnected(true));
    client.on('disconnect', () => setConnected(false));
    client.on('connect_error', () => setConnected(false));
    client.on('token:called', (payload) => {
      setLastCallAlert(payload);
      const where = payload.counterLabel || `the ${payload.serviceName} counter`;
      pushNotification({
        id: `called-${payload.displayCode}-${payload.timestamp}`,
        title: `Token ${payload.displayCode} Called!`,
        message: `Please proceed to ${where}.`,
        type: 'called',
      });
      if (soundRef.current) {
        playCallChime();
      }
      if (getNotificationPerm() === 'granted') {
        new Notification(`Token ${payload.displayCode} Called!`, {
          body: `Please proceed to ${where}.`,
        });
      }
    });

    setSocket(client);

    return () => {
      client.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [isAuthenticated, token, pushNotification]);

  const toggleSound = useCallback(async () => {
    const next = !soundRef.current;
    setSoundEnabled(next);
    if (next) {
      const played = playCallChime();
      let perm = getNotificationPerm();
      if (perm === 'default') {
        try {
          perm = await Notification.requestPermission();
          setNotificationPermission(perm);
        } catch {
          perm = getNotificationPerm();
        }
      }
      setAlertStatus(
        `${played ? 'Sound ON (chime played)' : 'Sound ON (click page to unlock audio)'} • Browser alerts: ${perm}`
      );
    } else {
      setAlertStatus('Sound muted.');
    }
  }, []);

  const testAlert = useCallback(async () => {
    const played = soundRef.current ? playCallChime() : false;
    let perm = getNotificationPerm();
    if (perm === 'default') {
      try {
        perm = await Notification.requestPermission();
        setNotificationPermission(perm);
      } catch {
        perm = getNotificationPerm();
      }
    }
    if (perm === 'granted') {
      new Notification('QueuePilot Test Notification', {
        body: 'Alerts are working! You will be notified when your token is called.',
      });
    }
    const soundPart = soundRef.current
      ? played
        ? 'Chime played!'
        : 'Audio blocked by browser — try clicking the page first.'
      : 'Sound is currently muted.';
    const notifPart =
      perm === 'granted'
        ? 'Desktop notification sent!'
        : perm === 'denied'
          ? 'Browser notifications are BLOCKED in browser site settings.'
          : perm === 'unsupported'
            ? 'Browser does not support desktop notifications.'
            : 'Notification permission not granted yet.';

    pushNotification({
      title: 'Test Notification Received',
      message: `${soundPart} ${notifPart}`,
      type: 'test',
    });
    setAlertStatus(`${soundPart} ${notifPart}`);
  }, [pushNotification]);

  const clearAlertStatus = useCallback(() => setAlertStatus(''), []);

  const joinServiceRoom = useCallback(
    (serviceId, queueDate) => {
      if (!socket || !serviceId || !queueDate) return;
      socket.emit('queue:join', { serviceId, queueDate });
    },
    [socket]
  );

  const leaveServiceRoom = useCallback(
    (serviceId, queueDate) => {
      if (!socket || !serviceId || !queueDate) return;
      socket.emit('queue:leave', { serviceId, queueDate });
    },
    [socket]
  );

  const dismissCallAlert = useCallback(() => setLastCallAlert(null), []);
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <SocketContext.Provider
      value={{
        socket,
        connected,
        lastCallAlert,
        dismissCallAlert,
        soundEnabled,
        toggleSound,
        testAlert,
        alertStatus,
        clearAlertStatus,
        notificationPermission,
        notifications,
        unreadCount,
        pushNotification,
        markAllRead,
        clearNotifications,
        refreshNotifications,
        joinServiceRoom,
        leaveServiceRoom,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) {
    throw new Error('useSocket must be used inside SocketProvider');
  }
  return ctx;
}
