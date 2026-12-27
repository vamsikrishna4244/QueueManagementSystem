import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  Clock,
  RefreshCw,
  Star,
  Users,
  XCircle,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import { useSocket } from '../../context/SocketContext.jsx';
import StatCard from '../../components/StatCard.jsx';
import { ActiveBadge } from '../../components/StatusBadge.jsx';
import { EmptyState, ErrorAlert, LoadingState } from '../../components/States.jsx';
import { formatMinutes, getTodayDateInput } from '../../utils/format.js';

export default function AdminDashboard() {
  const { socket } = useSocket();
  const [summary, setSummary] = useState(null);
  const [queues, setQueues] = useState([]);
  const [workload, setWorkload] = useState([]);
  const [queueDate, setQueueDate] = useState(getTodayDateInput());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setError('');
    try {
      const [anaRes, monRes, wlRes] = await Promise.all([
        api.get('/admin/analytics', { params: { days: 7 } }),
        api.get('/admin/queues', { params: { date: queueDate } }),
        api.get('/admin/staff-workload'),
      ]);
      setSummary(anaRes.data.data.summary);
      setQueues(monRes.data.data.queues || []);
      setWorkload(wlRes.data.data.workload || []);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load admin dashboard.'));
    } finally {
      setLoading(false);
    }
  }, [queueDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Admins automatically join admin:monitor on server — refresh live on any queue change
  useEffect(() => {
    if (!socket) return undefined;
    const handleUpdate = () => loadData();
    socket.on('queue:updated', handleUpdate);
    return () => socket.off('queue:updated', handleUpdate);
  }, [socket, loadData]);

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">Admin Dashboard</h1>
          <p className="text-secondary small mb-0">
            Real-time queue operations and live organization metrics.
          </p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <input
            type="date"
            className="form-control form-control-sm"
            style={{ width: '155px' }}
            value={queueDate}
            onChange={(e) => setQueueDate(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={loadData}
          >
            <RefreshCw size={15} />
            <span>Refresh</span>
          </button>
          <Link
            to="/admin/analytics"
            className="btn qp-btn-primary btn-sm d-inline-flex align-items-center gap-1"
          >
            <BarChart3 size={15} />
            <span>Full Analytics</span>
          </Link>
        </div>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />

      {loading ? (
        <LoadingState message="Loading live metrics..." />
      ) : (
        <>
          <div className="row g-3 mb-4">
            <div className="col-sm-6 col-xl-4">
              <StatCard
                label="Total Appointments"
                value={summary?.totalAppointments ?? 0}
                subtext={`${summary?.totalCustomers ?? 0} customers • ${summary?.totalStaff ?? 0} staff`}
                icon={CalendarDays}
                iconBg="#eef2ff"
                iconColor="#4f46e5"
              />
            </div>
            <div className="col-sm-6 col-xl-4">
              <StatCard
                label="Waiting Customers"
                value={summary?.waiting ?? 0}
                subtext={`${summary?.called ?? 0} called • ${summary?.serving ?? 0} serving`}
                icon={Users}
                iconBg="#fef3c7"
                iconColor="#b45309"
              />
            </div>
            <div className="col-sm-6 col-xl-4">
              <StatCard
                label="Completed Appointments"
                value={summary?.completed ?? 0}
                subtext={`${summary?.skipped ?? 0} skipped`}
                icon={CheckCircle2}
                iconBg="#dcfce7"
                iconColor="#15803d"
              />
            </div>
            <div className="col-sm-6 col-xl-4">
              <StatCard
                label="Cancelled Appointments"
                value={summary?.cancelled ?? 0}
                subtext="Cancelled by customer or admin"
                icon={XCircle}
                iconBg="#fee2e2"
                iconColor="#b91c1c"
              />
            </div>
            <div className="col-sm-6 col-xl-4">
              <StatCard
                label="Average Wait Time"
                value={formatMinutes(summary?.avgWaitMinutes ?? 0)}
                subtext={`Avg service: ${formatMinutes(summary?.avgServiceMinutes ?? 0)}`}
                icon={Clock}
                iconBg="#eff6ff"
                iconColor="#2563eb"
              />
            </div>
            <div className="col-sm-6 col-xl-4">
              <StatCard
                label="Active Services"
                value={summary?.activeServices ?? 0}
                subtext={`${queues.length} total services`}
                icon={Briefcase}
                iconBg="#f1f5f9"
                iconColor="#475569"
              />
            </div>
          </div>

          {/* Staff Workload Overview */}
          {workload.length > 0 && (
            <div className="mb-4">
              <div className="d-flex align-items-center justify-content-between mb-3">
                <div className="d-flex align-items-center gap-2">
                  <Users size={18} className="text-primary" />
                  <h2 className="h6 fw-bold mb-0">Staff Workload (Completed • Ongoing • Upcoming)</h2>
                </div>
                <Link to="/admin/staff" className="small text-decoration-none fw-medium">
                  Manage Staff →
                </Link>
              </div>
              <div className="row g-3">
                {workload.map((st) => (
                  <div key={st.staffId} className="col-md-6 col-xl-4">
                    <div className="qp-card p-3 h-100">
                      <div className="d-flex align-items-start justify-content-between gap-2 mb-3">
                        <div>
                          <div className="fw-bold d-flex align-items-center gap-2">
                            <Link
                              to={`/admin/staff/${st.staffId}`}
                              className="text-decoration-none text-primary"
                              title="Open full 360° profile"
                            >
                              {st.name}
                            </Link>
                            {st.role === 'receptionist' && (
                              <span
                                className="badge rounded-pill qp-badge-called"
                                style={{ fontSize: '0.62rem' }}
                              >
                                {st.walkInsTotal} walk-ins
                              </span>
                            )}
                          </div>
                          <div className="text-secondary" style={{ fontSize: '0.73rem' }}>
                            {st.role === 'receptionist'
                              ? 'Front Desk • Walk-in tokens issued'
                              : st.services.map((s) => s.code).join(', ') || 'Unassigned'}
                          </div>
                        </div>
                        {st.ratingCount > 0 ? (
                          <Link
                            to={`/admin/ratings?staffId=${st.staffId}`}
                            className="badge rounded-pill bg-warning-subtle text-warning-emphasis border border-warning-subtle text-decoration-none d-inline-flex align-items-center gap-1"
                          >
                            <Star size={11} fill="#f59e0b" stroke="#f59e0b" />
                            <span>{st.avgRating.toFixed(1)} ({st.ratingCount})</span>
                          </Link>
                        ) : (
                          <span className="badge rounded-pill text-bg-light border text-secondary">
                            No ratings
                          </span>
                        )}
                      </div>
                      <div className="row g-2 text-center small">
                        <div className="col-3">
                          <div className="rounded-2 py-2 bg-success-subtle text-success-emphasis">
                            <div className="fw-bold fs-6">{st.completed}</div>
                            <div style={{ fontSize: '0.67rem' }}>Completed</div>
                          </div>
                        </div>
                        <div className="col-3">
                          <div className="rounded-2 py-2 bg-primary-subtle text-primary-emphasis">
                            <div className="fw-bold fs-6">{st.ongoing}</div>
                            <div style={{ fontSize: '0.67rem' }}>Ongoing</div>
                          </div>
                        </div>
                        <div className="col-3">
                          <div className="rounded-2 py-2 bg-warning-subtle text-warning-emphasis">
                            <div className="fw-bold fs-6">{st.upcoming}</div>
                            <div style={{ fontSize: '0.67rem' }}>Upcoming</div>
                          </div>
                        </div>
                        <div className="col-3">
                          <div className="rounded-2 py-2 bg-light border text-secondary">
                            <div className="fw-bold fs-6 text-dark">{st.skipped}</div>
                            <div style={{ fontSize: '0.67rem' }}>Skipped</div>
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 pt-2 border-top d-flex justify-content-end">
                        <Link
                          to={`/admin/staff/${st.staffId}`}
                          className="btn btn-outline-primary btn-sm py-0 px-2"
                          style={{ fontSize: '0.75rem' }}
                        >
                          Open 360° Profile →
                        </Link>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="d-flex align-items-center justify-content-between mb-3">
            <div className="d-flex align-items-center gap-2">
              <Activity size={18} className="text-primary" />
              <h2 className="h6 fw-bold mb-0">Live Queue Monitor ({queueDate})</h2>
            </div>
          </div>

          {queues.length === 0 ? (
            <EmptyState
              title="No services created yet"
              message="Create your first service to start managing queues."
              action={
                <Link to="/admin/services" className="btn qp-btn-primary btn-sm">
                  Go to Services
                </Link>
              }
            />
          ) : (
            <div className="qp-card overflow-hidden">
              <div className="table-responsive">
                <table className="table table-hover mb-0 small">
                  <thead className="table-light">
                    <tr>
                      <th>Service</th>
                      <th>Status</th>
                      <th>Serving Now</th>
                      <th>Waiting</th>
                      <th>Called</th>
                      <th>Completed</th>
                      <th>Skipped</th>
                      <th>Staff</th>
                      <th>Est. Wait</th>
                    </tr>
                  </thead>
                  <tbody>
                    {queues.map((row) => (
                      <tr key={row.service._id}>
                        <td>
                          <div className="fw-semibold">{row.service.name}</div>
                          <div className="text-secondary" style={{ fontSize: '0.75rem' }}>
                            {row.service.code}
                          </div>
                        </td>
                        <td>
                          <ActiveBadge isActive={row.service.isActive} />
                        </td>
                        <td>
                          {row.servingTokens && row.servingTokens.length > 0 ? (
                            <div className="d-flex flex-column gap-1">
                              {row.servingTokens.map((item) => (
                                <div key={item.displayCode}>
                                  <span className="qp-token-chip">
                                    {item.displayCode}
                                  </span>
                                  <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
                                    {item.staffName}
                                    {item.counterLabel ? ` • ${item.counterLabel}` : ''}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : row.currentlyServing ? (
                            <div>
                              <span className="qp-token-chip">
                                {row.currentlyServing.displayCode}
                              </span>
                              <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
                                {row.currentlyServing.staffName}
                              </div>
                            </div>
                          ) : (
                            <span className="text-secondary">—</span>
                          )}
                        </td>
                        <td className="fw-bold">{row.counts.Waiting}</td>
                        <td>{row.counts.Called}</td>
                        <td className="text-success fw-semibold">{row.counts.Completed}</td>
                        <td className="text-secondary">{row.counts.Skipped}</td>
                        <td>{row.assignedStaffCount}</td>
                        <td>{formatMinutes(row.estimatedWaitMinutes)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
