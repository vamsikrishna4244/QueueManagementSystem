import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  BellRing,
  Briefcase,
  CalendarCheck,
  CalendarDays,
  CalendarOff,
  CheckCheck,
  Clock,
  History,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Monitor,
  Settings,
  ShieldCheck,
  Star,
  Trash2,
  UserCheck,
  UserCircle,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket } from '../context/SocketContext.jsx';
import { formatDateTime, getDashboardPath } from '../utils/format.js';
import CustomerChatWidget from '../components/CustomerChatWidget.jsx';

const NAV_BY_ROLE = {
  customer: [
    { to: '/customer/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/customer/services', label: 'Book Service', icon: CalendarDays },
    { to: '/customer/appointments', label: 'My Appointments', icon: History },
    { to: '/customer/profile', label: 'Profile', icon: UserCircle },
  ],
  staff: [
    { to: '/staff/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/staff/queue', label: 'Live Queue', icon: ListChecks },
    { to: '/staff/history', label: 'Completed / Skipped', icon: History },
    { to: '/staff/leave', label: 'Leave Schedule', icon: CalendarOff },
    { to: '/staff/attendance', label: 'Attendance', icon: CalendarCheck },
    { to: '/staff/salary', label: 'My Salary', icon: Wallet },
    { to: '/staff/ratings', label: 'My Ratings', icon: Star },
    { to: '/staff/profile', label: 'Profile', icon: UserCircle },
  ],
  receptionist: [
    { to: '/reception/dashboard', label: 'Front Desk', icon: LayoutDashboard },
    { to: '/reception/visitors', label: 'Walk-In / Lookup', icon: UserPlus },
    { to: '/reception/attendance', label: 'Staff Attendance', icon: CalendarCheck },
    { to: '/reception/leaves', label: 'Staff Leaves', icon: CalendarOff },
    { to: '/reception/my-leave', label: 'My Leave', icon: CalendarDays },
    { to: '/reception/my-attendance', label: 'My Attendance', icon: Clock },
    { to: '/reception/my-salary', label: 'My Salary', icon: Wallet },
    { to: '/reception/ratings', label: 'My Ratings', icon: Star },
    { to: '/reception/profile', label: 'Profile', icon: UserCircle },
  ],
  admin: [
    { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/admin/services', label: 'Services', icon: Briefcase },
    { to: '/admin/staff', label: 'Staff', icon: Users },
    { to: '/admin/customers', label: 'Customers', icon: UserCheck },
    { to: '/admin/attendance', label: 'Attendance', icon: CalendarCheck, badgeKey: 'pendingCheckInRequests' },
    { to: '/admin/salaries', label: 'Salaries', icon: Wallet, badgeKey: 'pendingSalaries' },
    { to: '/admin/appointments', label: 'Appointments', icon: CalendarDays },
    { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
    { to: '/admin/ratings', label: 'Staff Ratings', icon: Star },
    { to: '/admin/settings', label: 'Holidays & Settings', icon: Settings },
    { to: '/admin/audit', label: 'Audit Log', icon: ShieldCheck },
    { to: '/admin/profile', label: 'Profile', icon: UserCircle },
  ],
};

const ROLE_LABEL = {
  customer: 'Customer Portal',
  staff: 'Staff Console',
  receptionist: 'Reception Desk',
  admin: 'Admin Console',
};

export default function AppLayout() {
  const { user, logout } = useAuth();
  const {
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
    markAllRead,
    clearNotifications,
  } = useSocket();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [pendingBadges, setPendingBadges] = useState({});
  const bellRef = useRef(null);

  const navItems = NAV_BY_ROLE[user?.role] || [];

  useEffect(() => {
    if (user?.role !== 'admin') {
      setPendingBadges({});
      return undefined;
    }
    let active = true;
    const fetchCounts = () => {
      api
        .get('/admin/pending-counts')
        .then((res) => {
          if (active) setPendingBadges(res.data?.data || {});
        })
        .catch(() => {});
    };
    fetchCounts();
    window.addEventListener('focus', fetchCounts);
    return () => {
      active = false;
      window.removeEventListener('focus', fetchCounts);
    };
  }, [user?.role, location.pathname]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (bellRef.current && !bellRef.current.contains(e.target)) {
        setBellOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleToggleBell = () => {
    setBellOpen((open) => {
      const next = !open;
      if (next && unreadCount > 0) {
        markAllRead();
      }
      return next;
    });
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="qp-shell">
      {sidebarOpen && (
        <div
          className="qp-backdrop d-lg-none"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={`qp-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="d-flex align-items-center justify-content-between px-3 py-3 border-bottom">
          <Link
            to={getDashboardPath(user?.role)}
            onClick={() => setSidebarOpen(false)}
            className="d-flex align-items-center gap-2 text-decoration-none text-dark"
          >
            <div className="qp-brand-mark">
              <Clock size={20} />
            </div>
            <div>
              <div className="fw-bold lh-sm">QueuePilot</div>
              <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
                {ROLE_LABEL[user?.role] || 'Workspace'}
              </div>
            </div>
          </Link>
          <button
            type="button"
            className="btn btn-sm btn-light d-lg-none"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X size={16} />
          </button>
        </div>

        <nav
          className="flex-grow-1 p-3 d-flex flex-column gap-1"
          style={{ overflowY: 'auto', minHeight: 0 }}
        >
          {navItems.map(({ to, label, icon: Icon, badgeKey }) => {
            const count = badgeKey ? pendingBadges[badgeKey] || 0 : 0;
            return (
              <NavLink
                key={to}
                to={to}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `qp-nav-link ${isActive ? 'active' : ''}`
                }
              >
                <Icon size={18} />
                <span className="flex-grow-1">{label}</span>
                {count > 0 && (
                  <span
                    className="badge rounded-pill bg-danger-subtle text-danger-emphasis"
                    style={{ fontSize: '0.68rem' }}
                  >
                    {count}
                  </span>
                )}
              </NavLink>
            );
          })}
          <a
            href="/display"
            target="_blank"
            rel="noreferrer"
            className="qp-nav-link d-md-none mt-2 border-top rounded-0 pt-3"
          >
            <Monitor size={18} />
            <span>Lobby Display Board</span>
          </a>
        </nav>

        <div className="p-3 border-top flex-shrink-0 bg-white">
          <div className="d-flex align-items-center justify-content-between gap-2 mb-2 px-1">
            <div className="text-truncate">
              <div className="fw-semibold small text-truncate">{user?.name}</div>
              <div className="text-secondary text-capitalize" style={{ fontSize: '0.75rem' }}>
                {user?.role}
              </div>
            </div>
            <span className="badge rounded-pill qp-badge-called text-capitalize">
              {user?.role}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-outline-danger btn-sm w-100 d-flex align-items-center justify-content-center gap-2"
            onClick={handleLogout}
          >
            <LogOut size={15} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="qp-main">
        <header className="qp-topbar d-flex align-items-center justify-content-between px-3 px-md-4">
          <div className="d-flex align-items-center gap-2">
            <button
              type="button"
              className="btn btn-light border d-lg-none"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={18} />
            </button>
            <span className="text-secondary small fw-medium d-none d-sm-inline">
              Smart Queues. Faster Service. Better Experiences.
            </span>
          </div>

          <div className="d-flex align-items-center gap-2">
            <a
              href="/display"
              target="_blank"
              rel="noreferrer"
              className="btn btn-light border btn-sm d-none d-md-inline-flex align-items-center gap-1"
              title="Open public lobby TV display board"
            >
              <Monitor size={14} />
              <span className="d-none d-xl-inline">Lobby Display</span>
            </a>

            <button
              type="button"
              className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
              onClick={toggleSound}
              title={`Browser alerts: ${notificationPermission}`}
            >
              {soundEnabled ? (
                <>
                  <Volume2 size={14} className="text-primary" />
                  <span className="d-none d-xl-inline">Sound ON</span>
                </>
              ) : (
                <>
                  <VolumeX size={14} className="text-secondary" />
                  <span className="d-none d-xl-inline">Muted</span>
                </>
              )}
            </button>

            {/* Notification Bell + Inbox Dropdown */}
            <div className="position-relative" ref={bellRef}>
              <button
                type="button"
                className="btn btn-light border btn-sm position-relative d-inline-flex align-items-center gap-1"
                onClick={handleToggleBell}
                aria-label="Notifications"
                title="View notifications"
              >
                <Bell size={15} className={unreadCount > 0 ? 'text-primary' : 'text-secondary'} />
                {unreadCount > 0 && (
                  <span
                    className="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger"
                    style={{ fontSize: '0.65rem' }}
                  >
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div
                  className="qp-card shadow-lg position-absolute end-0 mt-2 overflow-hidden"
                  style={{ width: '320px', maxWidth: '90vw', zIndex: 1060 }}
                >
                  <div className="px-3 py-2 border-bottom bg-light d-flex align-items-center justify-content-between">
                    <span className="fw-bold small">Notifications</span>
                    <div className="d-flex gap-1">
                      <button
                        type="button"
                        className="btn btn-sm btn-link p-0 text-decoration-none small"
                        onClick={testAlert}
                      >
                        Test
                      </button>
                      {notifications.length > 0 && (
                        <>
                          <span className="text-secondary">•</span>
                          <button
                            type="button"
                            className="btn btn-sm btn-link p-0 text-decoration-none small text-secondary"
                            onClick={clearNotifications}
                            title="Clear all"
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="px-3 py-2 border-bottom bg-white d-flex align-items-center justify-content-between" style={{ fontSize: '0.72rem' }}>
                    <span className="text-secondary">
                      Sound: <strong>{soundEnabled ? 'ON' : 'Muted'}</strong> • Desktop:{' '}
                      <strong className="text-capitalize">{notificationPermission}</strong>
                    </span>
                    <span className={connected ? 'text-success fw-semibold' : 'text-danger fw-semibold'}>
                      {connected ? 'Live' : 'Offline'}
                    </span>
                  </div>

                  <div style={{ maxHeight: '280px', overflowY: 'auto' }}>
                    {notifications.length === 0 ? (
                      <div className="p-4 text-center text-secondary small">
                        <CheckCheck size={20} className="mb-1 opacity-50" />
                        <div>No notifications yet.</div>
                        <button
                          type="button"
                          className="btn btn-outline-primary btn-sm mt-2"
                          onClick={testAlert}
                        >
                          Send Test Notification
                        </button>
                      </div>
                    ) : (
                      notifications.map((item) => (
                        <div
                          key={item.id}
                          className="px-3 py-2 border-bottom small"
                          style={{
                            backgroundColor:
                              item.type === 'called' ? '#eff6ff' : '#ffffff',
                          }}
                        >
                          <div className="fw-semibold">{item.title}</div>
                          <div className="text-secondary">{item.message}</div>
                          <div className="text-secondary mt-1" style={{ fontSize: '0.68rem' }}>
                            {formatDateTime(item.timestamp)}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <span
              className="badge rounded-pill d-inline-flex align-items-center gap-1 fw-medium border"
              style={{
                backgroundColor: connected ? '#f0fdf4' : '#f8fafc',
                color: connected ? '#15803d' : '#64748b',
                borderColor: connected ? '#bbf7d0' : '#e2e8f0',
              }}
              title={connected ? 'Real-time updates active' : 'Connecting to real-time updates...'}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  backgroundColor: connected ? '#16a34a' : '#94a3b8',
                  display: 'inline-block',
                }}
              />
              <span>{connected ? 'Live' : 'Offline'}</span>
            </span>

            <span className="small text-secondary d-none d-xl-inline">
              {user?.email}
            </span>

            <button
              type="button"
              className="btn btn-outline-danger btn-sm d-inline-flex align-items-center gap-1"
              onClick={handleLogout}
              title="Sign out"
            >
              <LogOut size={14} />
              <span className="d-none d-sm-inline">Sign out</span>
            </button>
          </div>
        </header>

        <main className="p-3 p-md-4 flex-grow-1">
          {alertStatus && (
            <div
              className="alert alert-info py-2 px-3 small d-flex align-items-center justify-content-between gap-2 mb-3"
              role="status"
            >
              <span>{alertStatus}</span>
              <button
                type="button"
                className="btn-close btn-sm"
                onClick={clearAlertStatus}
                aria-label="Dismiss status"
              />
            </div>
          )}
          {lastCallAlert && (
            <div
              className="qp-card qp-called-pulse p-3 mb-3 d-flex align-items-center justify-content-between gap-3"
              role="alert"
            >
              <div className="d-flex align-items-center gap-2">
                <BellRing size={18} className="text-primary flex-shrink-0" />
                <span className="small fw-semibold">
                  Token <span className="qp-token-chip mx-1">{lastCallAlert.displayCode}</span> has been called for{' '}
                  {lastCallAlert.serviceName}
                  {lastCallAlert.counterLabel ? ` — proceed to ${lastCallAlert.counterLabel}` : ''}!
                </span>
              </div>
              <button
                type="button"
                className="btn-close btn-sm"
                onClick={dismissCallAlert}
                aria-label="Dismiss notification"
              />
            </div>
          )}
          <Outlet />
        </main>
      </div>
      {user?.role === 'customer' && <CustomerChatWidget />}
    </div>
  );
}
