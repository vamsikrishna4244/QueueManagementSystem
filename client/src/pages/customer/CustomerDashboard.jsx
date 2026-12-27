import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BellRing,
  CalendarPlus,
  Clock,
  RefreshCw,
  Ticket,
  Users,
  XCircle,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocket } from '../../context/SocketContext.jsx';
import StatCard from '../../components/StatCard.jsx';
import { StatusBadge } from '../../components/StatusBadge.jsx';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import {
  EmptyState,
  ErrorAlert,
  LoadingState,
  SuccessAlert,
} from '../../components/States.jsx';
import {
  formatDateTime,
  formatMinutes,
  formatSlotLabel,
  getTodayDateInput,
} from '../../utils/format.js';

const STEPS = ['Waiting', 'Called', 'Serving', 'Completed'];

function StatusProgress({ status }) {
  const currentIdx = STEPS.indexOf(status);
  return (
    <div className="d-flex align-items-center justify-content-between gap-1 my-3">
      {STEPS.map((step, idx) => {
        const done = idx <= currentIdx;
        return (
          <div key={step} className="flex-fill text-center">
            <div
              className="rounded-pill mb-1"
              style={{
                height: 5,
                backgroundColor: done ? '#2563eb' : '#e2e8f0',
              }}
            />
            <div
              style={{
                fontSize: '0.68rem',
                fontWeight: done ? 700 : 500,
                color: done ? '#1d4ed8' : '#94a3b8',
              }}
            >
              {step}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function CustomerDashboard() {
  const { user } = useAuth();
  const { socket, connected, joinServiceRoom, leaveServiceRoom, pushNotification } = useSocket();
  const [activeTokens, setActiveTokens] = useState([]);
  const [recentAppointments, setRecentAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const loadData = useCallback(async () => {
    setError('');
    try {
      const [activeRes, apptRes] = await Promise.all([
        api.get('/queue/my-active'),
        api.get('/appointments/my?limit=5'),
      ]);
      const tokens = activeRes.data.data.tokens || [];
      setActiveTokens(tokens);
      setRecentAppointments(apptRes.data.data.appointments || []);

      // Send "You're next!" alerts for today's tokens to the Notification Bell (deduplicated)
      const today = getTodayDateInput();
      tokens
        .filter((t) => t.status === 'Waiting' && t.queuePosition === 1 && t.queueDate === today)
        .forEach((t) => {
          pushNotification({
            id: `next-${t._id}`,
            title: `You're next! (${t.displayCode})`,
            message: `${t.serviceId?.name || 'Your service'} — you are first in line today. Please stay nearby.`,
            type: 'warning',
          });
        });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load dashboard data.'));
    } finally {
      setLoading(false);
    }
  }, [pushNotification]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const roomKeyString = Array.from(
    new Set(
      activeTokens.map((t) => `${t.serviceId?._id || t.serviceId}:${t.queueDate}`)
    )
  )
    .sort()
    .join('|');

  useEffect(() => {
    if (!socket || !roomKeyString) return undefined;
    const rooms = roomKeyString.split('|').map((entry) => {
      const [serviceId, queueDate] = entry.split(':');
      return { serviceId, queueDate };
    });

    rooms.forEach((r) => joinServiceRoom(r.serviceId, r.queueDate));

    const handleUpdate = () => loadData();
    socket.on('queue:updated', handleUpdate);
    socket.on('token:called', handleUpdate);

    return () => {
      socket.off('queue:updated', handleUpdate);
      socket.off('token:called', handleUpdate);
      rooms.forEach((r) => leaveServiceRoom(r.serviceId, r.queueDate));
    };
  }, [socket, roomKeyString, joinServiceRoom, leaveServiceRoom, loadData]);

  useEffect(() => {
    if (connected) return undefined;
    const timer = setInterval(() => loadData(), 15000);
    return () => clearInterval(timer);
  }, [connected, loadData]);

  const handleQuickCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    setError('');
    try {
      const apptId = cancelTarget.appointmentId?._id || cancelTarget.appointmentId;
      const { data } = await api.patch(`/appointments/${apptId}/cancel`, {
        cancelReason: 'Cancelled from dashboard',
      });
      setSuccess(data.message || 'Token cancelled.');
      setCancelTarget(null);
      loadData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to cancel token.'));
    } finally {
      setCancelling(false);
    }
  };

  const calledTokens = activeTokens.filter((t) => t.status === 'Called');
  const primaryToken = activeTokens[0] || null;

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">Hello, {user?.name}</h1>
          <p className="text-secondary small mb-0">
            Track your live queue position, counter updates, and upcoming appointments.
          </p>
        </div>
        <div className="d-flex gap-2">
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={loadData}
          >
            <RefreshCw size={15} />
            <span>Refresh</span>
          </button>
          <Link
            to="/customer/services"
            className="btn qp-btn-primary btn-sm d-inline-flex align-items-center gap-1"
          >
            <CalendarPlus size={15} />
            <span>Book Service</span>
          </Link>
        </div>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessAlert message={success} onDismiss={() => setSuccess('')} />

      {calledTokens.map((token) => (
        <div
          key={token._id}
          className="qp-card qp-called-pulse p-3 mb-3 d-flex flex-wrap align-items-center justify-content-between gap-3"
        >
          <div className="d-flex align-items-center gap-3">
            <div className="qp-stat-icon" style={{ backgroundColor: '#dbeafe', color: '#1d4ed8' }}>
              <BellRing size={20} />
            </div>
            <div>
              <div className="fw-bold">
                Your token <span className="qp-token-chip mx-1">{token.displayCode}</span> has been called!
              </div>
              <div className="text-secondary small">
                Please proceed to {token.counterLabel || `the ${token.serviceId?.name} counter`}
                {token.handledBy?.name ? ` (${token.handledBy.name})` : ''}.
              </div>
            </div>
          </div>
          <StatusBadge status={token.status} />
        </div>
      ))}

      {loading ? (
        <LoadingState message="Loading your queue status..." />
      ) : (
        <>
          <div className="row g-3 mb-4">
            <div className="col-sm-6 col-xl-3">
              <StatCard
                label="Active Tokens"
                value={activeTokens.length}
                subtext={primaryToken ? `Next: ${primaryToken.displayCode}` : 'No active queue'}
                icon={Ticket}
                iconBg="#eef2ff"
                iconColor="#4f46e5"
              />
            </div>
            <div className="col-sm-6 col-xl-3">
              <StatCard
                label="Queue Position"
                value={
                  primaryToken
                    ? primaryToken.status === 'Waiting'
                      ? `#${primaryToken.queuePosition}`
                      : 'Now'
                    : '—'
                }
                subtext={primaryToken?.serviceId?.name || 'Book a service to join'}
                icon={Users}
                iconBg="#eff6ff"
                iconColor="#2563eb"
              />
            </div>
            <div className="col-sm-6 col-xl-3">
              <StatCard
                label="Currently Serving"
                value={primaryToken?.currentlyServing || '—'}
                subtext={primaryToken ? `${primaryToken.totalWaiting} waiting total` : 'No active service'}
                icon={BellRing}
                iconBg="#dcfce7"
                iconColor="#15803d"
              />
            </div>
            <div className="col-sm-6 col-xl-3">
              <StatCard
                label="Est. Wait Time"
                value={primaryToken ? formatMinutes(primaryToken.estimatedWaitMinutes) : '—'}
                subtext={primaryToken?.queueDate || 'Today'}
                icon={Clock}
                iconBg="#fef3c7"
                iconColor="#b45309"
              />
            </div>
          </div>

          <div className="mb-4">
            <h2 className="h6 fw-bold mb-3">Your Active Tokens</h2>
            {activeTokens.length === 0 ? (
              <EmptyState
                icon={Ticket}
                title="No active queue tokens"
                message="Book an appointment to receive your digital queue token instantly."
                action={
                  <Link to="/customer/services" className="btn qp-btn-primary btn-sm">
                    Browse Services
                  </Link>
                }
              />
            ) : (
              <div className="row g-3">
                {activeTokens.map((token) => {
                  const canCancel = ['Waiting', 'Called'].includes(token.status);
                  const staffLabel = token.handledBy?.name || token.preferredStaffId?.name || '';
                  return (
                    <div key={token._id} className="col-md-6 col-xl-4">
                      <div className="qp-card p-4 h-100 d-flex flex-column">
                        <div className="d-flex align-items-start justify-content-between gap-2">
                          <div>
                            <div className="qp-token-chip mb-2">{token.displayCode}</div>
                            <div className="fw-bold">{token.serviceId?.name}</div>
                            <div className="text-secondary small">
                              {token.queueDate}
                              {token.appointmentId?.timeSlot
                                ? ` • ${formatSlotLabel(token.appointmentId.timeSlot)}`
                                : ''}
                            </div>
                          </div>
                          <StatusBadge status={token.status} />
                        </div>

                        <StatusProgress status={token.status} />

                        {(token.counterLabel || staffLabel) && (
                          <div className="small bg-light border rounded-2 px-2 py-1 mb-3">
                            {token.counterLabel && (
                              <span className="fw-semibold text-primary me-2">
                                {token.counterLabel}
                              </span>
                            )}
                            {staffLabel && (
                              <span className="text-secondary">
                                Staff: <strong className="text-dark">{staffLabel}</strong>
                              </span>
                            )}
                          </div>
                        )}

                        <div className="row g-2 pt-3 border-top small mt-auto">
                          <div className="col-4">
                            <div className="text-secondary">Position</div>
                            <div className="fw-bold">
                              {token.status === 'Waiting' ? `#${token.queuePosition}` : 'Now'}
                            </div>
                          </div>
                          <div className="col-4">
                            <div className="text-secondary">Serving</div>
                            <div className="fw-bold">{token.currentlyServing || '—'}</div>
                          </div>
                          <div className="col-4">
                            <div className="text-secondary">Est. Wait</div>
                            <div className="fw-bold">{formatMinutes(token.estimatedWaitMinutes)}</div>
                          </div>
                        </div>

                        {canCancel && (
                          <div className="d-flex gap-2 mt-3 pt-2 border-top">
                            <Link
                              to="/customer/appointments"
                              className="btn btn-light border btn-sm flex-grow-1"
                            >
                              Manage
                            </Link>
                            <button
                              type="button"
                              className="btn btn-outline-danger btn-sm d-inline-flex align-items-center gap-1"
                              onClick={() => setCancelTarget(token)}
                            >
                              <XCircle size={14} />
                              <span>Cancel</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h2 className="h6 fw-bold mb-0">Recent Appointments</h2>
              <Link to="/customer/appointments" className="small text-decoration-none fw-semibold">
                View all
              </Link>
            </div>
            {recentAppointments.length === 0 ? (
              <EmptyState
                title="No appointment history yet"
                message="Your booked appointments will appear here."
              />
            ) : (
              <div className="qp-card overflow-hidden">
                <div className="table-responsive">
                  <table className="table table-hover mb-0 small">
                    <thead className="table-light">
                      <tr>
                        <th>Token</th>
                        <th>Service</th>
                        <th>Date</th>
                        <th>Status</th>
                        <th>Booked</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentAppointments.map((appt) => (
                        <tr key={appt._id}>
                          <td>
                            {appt.tokenId?.displayCode ? (
                              <span className="qp-token-chip">{appt.tokenId.displayCode}</span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="fw-medium">{appt.serviceId?.name || '—'}</td>
                          <td>
                            {appt.appointmentDate}
                            {appt.timeSlot ? ` • ${formatSlotLabel(appt.timeSlot)}` : ''}
                          </td>
                          <td>
                            <StatusBadge status={appt.status} />
                          </td>
                          <td className="text-secondary">{formatDateTime(appt.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      <ConfirmModal
        open={Boolean(cancelTarget)}
        title="Cancel active token?"
        message={
          cancelTarget
            ? `Token ${cancelTarget.displayCode} for ${cancelTarget.serviceId?.name || ''} will be cancelled.`
            : ''
        }
        confirmLabel="Yes, cancel"
        confirmVariant="danger"
        loading={cancelling}
        onConfirm={handleQuickCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
