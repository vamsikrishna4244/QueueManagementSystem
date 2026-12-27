import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  Clock,
  ListChecks,
  RefreshCw,
  SkipForward,
  Star,
  UserCheck,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocket } from '../../context/SocketContext.jsx';
import StatCard from '../../components/StatCard.jsx';
import { ActiveBadge, StatusBadge } from '../../components/StatusBadge.jsx';
import { EmptyState, ErrorAlert, LoadingState } from '../../components/States.jsx';
import { formatMinutes } from '../../utils/format.js';

export default function StaffDashboard() {
  const { user } = useAuth();
  const { socket, joinServiceRoom, leaveServiceRoom } = useSocket();
  const [stats, setStats] = useState(null);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setError('');
    try {
      const [statsRes, servicesRes] = await Promise.all([
        api.get('/queue/staff/stats'),
        api.get('/queue/staff/services'),
      ]);
      setStats(statsRes.data.data);
      setServices(servicesRes.data.data.services || []);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load staff dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const serviceKeyString = services.map((s) => s._id).sort().join('|');
  const currentQueueDate = stats?.queueDate;

  useEffect(() => {
    if (!socket || !serviceKeyString || !currentQueueDate) return undefined;
    const ids = serviceKeyString.split('|');
    ids.forEach((id) => joinServiceRoom(id, currentQueueDate));

    const handleUpdate = () => loadData();
    socket.on('queue:updated', handleUpdate);

    return () => {
      socket.off('queue:updated', handleUpdate);
      ids.forEach((id) => leaveServiceRoom(id, currentQueueDate));
    };
  }, [socket, serviceKeyString, currentQueueDate, joinServiceRoom, leaveServiceRoom, loadData]);

  const activeToken = stats?.currentActiveToken;

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">Staff Console — {user?.name}</h1>
          <p className="text-secondary small mb-0">
            Daily overview for your assigned services ({stats?.queueDate || 'Today'}).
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
            to="/staff/queue"
            className="btn qp-btn-primary btn-sm d-inline-flex align-items-center gap-1"
          >
            <ListChecks size={15} />
            <span>Open Live Queue</span>
          </Link>
        </div>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />

      {activeToken && (
        <div className="qp-card qp-called-pulse p-3 p-md-4 mb-4 d-flex flex-wrap align-items-center justify-content-between gap-3">
          <div className="d-flex align-items-center gap-3">
            <div className="qp-stat-icon" style={{ backgroundColor: '#dbeafe', color: '#1d4ed8' }}>
              <BellRing size={20} />
            </div>
            <div>
              <div className="small text-secondary fw-semibold">Your Current Active Token</div>
              <div className="d-flex flex-wrap align-items-center gap-2 mt-1">
                <span className="qp-token-chip">{activeToken.displayCode}</span>
                <span className="fw-bold">{activeToken.customerId?.name || 'Customer'}</span>
                <StatusBadge status={activeToken.status} />
                <span className="small text-secondary">
                  {activeToken.serviceId?.name}
                  {activeToken.counterLabel ? ` • ${activeToken.counterLabel}` : ''}
                </span>
              </div>
            </div>
          </div>
          <Link
            to={`/staff/queue?serviceId=${activeToken.serviceId?._id}`}
            className="btn qp-btn-primary btn-sm d-inline-flex align-items-center gap-1"
          >
            <span>Open Active Queue</span>
            <ArrowRight size={15} />
          </Link>
        </div>
      )}

      {loading ? (
        <LoadingState message="Loading daily stats..." />
      ) : (
        <>
          <div className="row g-3 mb-4">
            <div className="col-sm-6 col-xl-4">
              <StatCard
                label="Waiting in Assigned Queues"
                value={stats?.queue?.Waiting ?? 0}
                subtext={`${stats?.queue?.Called ?? 0} called`}
                icon={Clock}
                iconBg="#fef3c7"
                iconColor="#b45309"
              />
            </div>
            <div className="col-sm-6 col-xl-4">
              <StatCard
                label="Currently Serving"
                value={stats?.queue?.Serving ?? 0}
                subtext={`${stats?.assignedServiceCount ?? 0} assigned service(s)`}
                icon={UserCheck}
                iconBg="#eef2ff"
                iconColor="#4f46e5"
              />
            </div>
            <div className="col-sm-6 col-xl-4">
              <StatCard
                label="Completed by You Today"
                value={stats?.handled?.Completed ?? 0}
                subtext="Served successfully"
                icon={CheckCircle2}
                iconBg="#dcfce7"
                iconColor="#15803d"
              />
            </div>
            <div className="col-sm-6 col-xl-4">
              <StatCard
                label="Skipped by You Today"
                value={stats?.handled?.Skipped ?? 0}
                subtext="No-shows"
                icon={SkipForward}
                iconBg="#f1f5f9"
                iconColor="#475569"
              />
            </div>
            <div className="col-sm-6 col-xl-4">
              <StatCard
                label="Avg Service Time Today"
                value={formatMinutes(stats?.avgServiceMinutes ?? 0)}
                subtext="Serving → Completed"
                icon={Clock}
                iconBg="#eff6ff"
                iconColor="#2563eb"
              />
            </div>
            <div className="col-sm-6 col-xl-4">
              <StatCard
                label="Your Customer Rating"
                value={stats?.ratingCount ? `${stats.avgRating}/5` : '—'}
                subtext={
                  stats?.ratingCount
                    ? `From ${stats.ratingCount} rating(s)`
                    : 'No ratings received yet'
                }
                icon={Star}
                iconBg="#fef3c7"
                iconColor="#d97706"
              />
            </div>
          </div>

          <h2 className="h6 fw-bold mb-3">Your Assigned Services</h2>
          {services.length === 0 ? (
            <EmptyState
              title="No services assigned"
              message="Ask an administrator to assign you to one or more services."
            />
          ) : (
            <div className="row g-3">
              {services.map((service) => (
                <div key={service._id} className="col-md-6 col-xl-4">
                  <div className="qp-card p-4 h-100 d-flex flex-column">
                    <div className="d-flex align-items-start justify-content-between gap-2 mb-3">
                      <div>
                        <div className="fw-bold">{service.name}</div>
                        <span className="qp-token-chip mt-1">{service.code}</span>
                      </div>
                      <ActiveBadge isActive={service.isActive} />
                    </div>

                    <div className="row g-2 text-center small mb-3 pt-2 border-top flex-grow-1">
                      <div className="col-4">
                        <div className="text-secondary">Waiting</div>
                        <div className="h5 fw-bold mb-0">{service.counts?.Waiting ?? 0}</div>
                      </div>
                      <div className="col-4">
                        <div className="text-secondary">Serving</div>
                        <div className="h5 fw-bold mb-0">{service.counts?.Serving ?? 0}</div>
                      </div>
                      <div className="col-4">
                        <div className="text-secondary">Done</div>
                        <div className="h5 fw-bold mb-0">{service.counts?.Completed ?? 0}</div>
                      </div>
                    </div>

                    <Link
                      to={`/staff/queue?serviceId=${service._id}`}
                      className="btn qp-btn-primary btn-sm w-100 d-inline-flex align-items-center justify-content-center gap-1"
                    >
                      <span>Manage Queue</span>
                      <ArrowRight size={15} />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
