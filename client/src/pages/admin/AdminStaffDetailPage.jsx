import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarCheck,
  CalendarOff,
  CheckCircle2,
  Clock,
  KeyRound,
  ListChecks,
  Mail,
  Phone,
  Power,
  Printer,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Star,
  UserCircle,
  Wallet,
  X,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import StatCard from '../../components/StatCard.jsx';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import { ActiveBadge, StatusBadge } from '../../components/StatusBadge.jsx';
import { EmptyState, ErrorAlert, LoadingState, SuccessAlert } from '../../components/States.jsx';
import StarRow from '../../components/StarRow.jsx';
import { formatDateTime, formatSlotLabel, formatTimeOnly } from '../../utils/format.js';

const formatINR = (amount) =>
  `₹${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const TABS = [
  { id: 'overview', label: 'Overview', icon: UserCircle },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { id: 'ratings', label: 'Ratings & Reviews', icon: Star },
  { id: 'leaves', label: 'Leaves', icon: CalendarOff },
  { id: 'salaries', label: 'Salaries', icon: Wallet },
  { id: 'work', label: 'Tokens / Walk-Ins', icon: ListChecks },
];

export default function AdminStaffDetailPage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Tab filters
  const [attMonth, setAttMonth] = useState('');
  const [salMonth, setSalMonth] = useState('');
  const [ratingStar, setRatingStar] = useState('');
  const [ratingSearch, setRatingSearch] = useState('');
  const [workStatus, setWorkStatus] = useState('');
  const [workSearch, setWorkSearch] = useState('');

  // Quick Admin actions
  const [resetOpen, setResetOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [resetting, setResetting] = useState(false);
  const [toggleOpen, setToggleOpen] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [allServices, setAllServices] = useState([]);
  const [selectedServiceIds, setSelectedServiceIds] = useState([]);
  const [savingAssign, setSavingAssign] = useState(false);
  const [modalError, setModalError] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/admin/staff/${id}/overview`);
      setData(res.data.data);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load staff profile.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const attMonths = useMemo(() => {
    const set = new Set((data?.attendance || []).map((a) => a.date?.slice(0, 7)).filter(Boolean));
    return [...set].sort().reverse();
  }, [data?.attendance]);

  const filteredAttendance = useMemo(() => {
    const list = data?.attendance || [];
    return attMonth ? list.filter((a) => a.date?.startsWith(attMonth)) : list;
  }, [data?.attendance, attMonth]);

  const filteredAttSummary = useMemo(() => {
    const p = filteredAttendance.filter((a) => a.status === 'Present').length;
    const ab = filteredAttendance.filter((a) => a.status === 'Absent').length;
    const lv = filteredAttendance.filter((a) => a.status === 'On Leave').length;
    const hrs = Math.round(filteredAttendance.reduce((s, a) => s + (a.totalHours || 0), 0) * 100) / 100;
    return { p, ab, lv, hrs };
  }, [filteredAttendance]);

  const filteredSalaries = useMemo(() => {
    const list = data?.salaries || [];
    return salMonth ? list.filter((s) => s.month === salMonth) : list;
  }, [data?.salaries, salMonth]);

  const filteredReviews = useMemo(() => {
    let list = data?.reviews || [];
    if (ratingStar) list = list.filter((r) => String(r.rating) === ratingStar);
    if (ratingSearch.trim()) {
      const q = ratingSearch.trim().toLowerCase();
      list = list.filter(
        (r) =>
          (r.customerName || '').toLowerCase().includes(q) ||
          (r.feedback || '').toLowerCase().includes(q) ||
          (r.displayCode || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [data?.reviews, ratingStar, ratingSearch]);

  const filteredWorkItems = useMemo(() => {
    let list = data?.workItems || [];
    if (workStatus) list = list.filter((w) => w.status === workStatus);
    if (workSearch.trim()) {
      const q = workSearch.trim().toLowerCase();
      list = list.filter(
        (w) =>
          (w.displayCode || '').toLowerCase().includes(q) ||
          (w.customerName || '').toLowerCase().includes(q) ||
          (w.serviceName || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [data?.workItems, workStatus, workSearch]);

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setModalError('');
    setResetting(true);
    try {
      const { data: res } = await api.patch(`/admin/staff/${id}/password`, { newPassword });
      setSuccess(res.message || 'Password reset successfully.');
      setResetOpen(false);
      setNewPassword('');
    } catch (err) {
      setModalError(getApiErrorMessage(err, 'Failed to reset password.'));
    } finally {
      setResetting(false);
    }
  };

  const handleToggleActive = async () => {
    if (!data?.member) return;
    setToggling(true);
    setError('');
    try {
      const next = !data.member.isActive;
      await api.patch(`/admin/staff/${id}`, { isActive: next });
      setSuccess(`${data.member.name} ${next ? 'activated' : 'deactivated'}.`);
      setToggleOpen(false);
      loadOverview();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to update status.'));
    } finally {
      setToggling(false);
    }
  };

  const openAssignModal = async () => {
    setModalError('');
    setSelectedServiceIds((data?.member?.assignedServices || []).map((s) => s._id));
    setAssignOpen(true);
    if (!allServices.length) {
      try {
        const res = await api.get('/services');
        setAllServices(res.data.data.services || []);
      } catch {
        // leave empty
      }
    }
  };

  const handleSaveAssign = async () => {
    setSavingAssign(true);
    setModalError('');
    try {
      await api.patch(`/admin/staff/${id}/assignments`, { assignedServices: selectedServiceIds });
      setSuccess(`Updated service assignments for ${data?.member?.name}.`);
      setAssignOpen(false);
      loadOverview();
    } catch (err) {
      setModalError(getApiErrorMessage(err, 'Failed to update assignments.'));
    } finally {
      setSavingAssign(false);
    }
  };

  if (loading) return <LoadingState message="Loading complete staff profile..." />;

  if (error || !data?.member) {
    return (
      <div>
        <Link to="/admin/staff" className="btn btn-light border btn-sm mb-3 d-inline-flex align-items-center gap-1">
          <ArrowLeft size={14} />
          <span>Back to Staff & Reception</span>
        </Link>
        <ErrorAlert message={error || 'Team member not found.'} />
      </div>
    );
  }

  const {
    member,
    workload,
    attendanceSummary,
    attendance,
    leaveSummary,
    leaves,
    salarySummary,
    salaries,
    ratingSummary,
    reviews,
    checkInRequests,
    workItems,
  } = data;

  const isReception = member.role === 'receptionist';

  return (
    <div>
      {/* Top Action Bar */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 qp-no-print">
        <Link
          to="/admin/staff"
          className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
        >
          <ArrowLeft size={14} />
          <span>Back to Staff & Reception</span>
        </Link>
        <div className="d-flex flex-wrap gap-2">
          {!isReception && (
            <button
              type="button"
              className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
              onClick={openAssignModal}
            >
              <Shield size={14} />
              <span>Assign Services</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={() => {
              setNewPassword('');
              setModalError('');
              setResetOpen(true);
            }}
          >
            <KeyRound size={14} />
            <span>Reset Password</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm d-inline-flex align-items-center gap-1 ${
              member.isActive ? 'btn-outline-danger' : 'btn-outline-success'
            }`}
            onClick={() => setToggleOpen(true)}
          >
            <Power size={14} />
            <span>{member.isActive ? 'Deactivate' : 'Activate'}</span>
          </button>
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={() => window.print()}
          >
            <Printer size={14} />
            <span>Print Profile</span>
          </button>
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={loadOverview}
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <SuccessAlert message={success} onDismiss={() => setSuccess('')} />

      {/* Hero Personal Info Card */}
      <div className="qp-card p-4 mb-4">
        <div className="d-flex flex-wrap align-items-start justify-content-between gap-3">
          <div className="d-flex align-items-start gap-3">
            <div
              className="rounded-circle d-flex align-items-center justify-content-center fw-bold fs-4 text-white flex-shrink-0"
              style={{
                width: 58,
                height: 58,
                background: isReception
                  ? 'linear-gradient(135deg, #0891b2, #2563eb)'
                  : 'linear-gradient(135deg, #2563eb, #4f46e5)',
              }}
            >
              {(member.name || 'S').slice(0, 1).toUpperCase()}
            </div>
            <div>
              <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                <h1 className="h4 fw-bold mb-0">{member.name}</h1>
                <span className={`badge rounded-pill ${isReception ? 'qp-badge-called' : 'text-bg-light border text-dark'}`}>
                  {isReception ? 'Receptionist' : 'Service Staff'}
                </span>
                <ActiveBadge isActive={member.isActive} />
              </div>
              <div className="d-flex flex-wrap gap-3 small text-secondary">
                <span className="d-inline-flex align-items-center gap-1">
                  <Mail size={13} /> {member.email}
                </span>
                <span className="d-inline-flex align-items-center gap-1">
                  <Phone size={13} /> {member.phone || 'No phone'}
                </span>
                <span>Joined: {formatDateTime(member.createdAt)}</span>
              </div>
              <div className="mt-2 d-flex flex-wrap gap-1">
                {isReception ? (
                  <span className="badge rounded-pill text-bg-light border text-dark small">
                    Front Desk Attendance & Walk-In Bookings
                  </span>
                ) : member.assignedServices?.length ? (
                  member.assignedServices.map((s) => (
                    <span key={s._id} className="badge rounded-pill text-bg-light border text-dark small">
                      {s.name} ({s.code})
                    </span>
                  ))
                ) : (
                  <span className="text-secondary small">No services assigned</span>
                )}
              </div>
            </div>
          </div>

          <div className="text-md-end small">
            <div className="text-secondary">Overall Rating</div>
            <div className="h4 fw-bold text-primary mb-0">
              {ratingSummary.ratingCount > 0 ? `${ratingSummary.avgRating.toFixed(1)}/5` : '—'}
            </div>
            <div className="text-secondary">{ratingSummary.ratingCount} review(s)</div>
          </div>
        </div>
      </div>

      {/* Unified KPI Row */}
      <div className="row g-3 mb-4">
        <div className="col-6 col-xl">
          <StatCard
            label={isReception ? 'Walk-Ins Issued' : 'Completed'}
            value={isReception ? workload.walkInsTotal : workload.completed}
            subtext={
              isReception
                ? `${workload.completed} completed • ${workload.upcoming} upcoming`
                : `${workload.ongoing} live • ${workload.upcoming} upcoming`
            }
            icon={CheckCircle2}
            iconBg="#dcfce7"
            iconColor="#15803d"
          />
        </div>
        <div className="col-6 col-xl">
          <StatCard
            label="Attendance"
            value={`${attendanceSummary.attendanceRate}%`}
            subtext={`${attendanceSummary.presentDays} P • ${attendanceSummary.absentDays} A • ${attendanceSummary.totalHours}h`}
            icon={CalendarCheck}
            iconBg="#eff6ff"
            iconColor="#2563eb"
          />
        </div>
        <div className="col-6 col-xl">
          <StatCard
            label="Rating"
            value={ratingSummary.ratingCount > 0 ? `${ratingSummary.avgRating}/5` : '—'}
            subtext={`${ratingSummary.ratingCount} customer review(s)`}
            icon={Star}
            iconBg="#fef3c7"
            iconColor="#b45309"
          />
        </div>
        <div className="col-6 col-xl">
          <StatCard
            label={`Leaves (${leaveSummary.year})`}
            value={`${leaveSummary.usedLeaves}/${leaveSummary.totalQuota}`}
            subtext={`${leaveSummary.remainingLeaves} remaining`}
            icon={CalendarOff}
            iconBg="#fef3c7"
            iconColor="#b45309"
          />
        </div>
        <div className="col-6 col-xl">
          <StatCard
            label="Salary Paid"
            value={formatINR(salarySummary.totalCredited)}
            subtext={`${salarySummary.pendingCount} pending`}
            icon={Wallet}
            iconBg="#eef2ff"
            iconColor="#4f46e5"
          />
        </div>
      </div>

      {/* Tab Bar */}
      <div className="d-flex flex-wrap gap-2 mb-3 qp-no-print">
        {TABS.map(({ id: tabId, label, icon: Icon }) => {
          const active = activeTab === tabId;
          const displayLabel =
            tabId === 'work'
              ? isReception
                ? `Walk-Ins (${workItems.length})`
                : `Tokens (${workItems.length})`
              : tabId === 'ratings'
                ? `Ratings (${reviews.length})`
                : tabId === 'leaves'
                  ? `Leaves (${leaves.length})`
                  : tabId === 'attendance'
                    ? `Attendance (${attendance.length})`
                    : tabId === 'salaries'
                      ? `Salaries (${salaries.length})`
                      : label;
          return (
            <button
              key={tabId}
              type="button"
              onClick={() => setActiveTab(tabId)}
              className={`btn btn-sm d-inline-flex align-items-center gap-1 ${
                active ? 'qp-btn-primary' : 'btn-light border'
              }`}
            >
              <Icon size={14} />
              <span>{displayLabel}</span>
            </button>
          );
        })}
      </div>

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="row g-3">
          <div className="col-lg-6">
            <div className="qp-card p-4 h-100">
              <h2 className="h6 fw-bold mb-3">
                {isReception ? 'Walk-In Workload Summary' : 'Queue Workload Summary'}
              </h2>
              <div className="row g-2 text-center small mb-3">
                {isReception && (
                  <div className="col-4">
                    <div className="rounded-3 p-3 bg-primary-subtle text-primary-emphasis">
                      <div className="h5 fw-bold mb-0">{workload.walkInsTotal}</div>
                      <div>Total Walk-Ins</div>
                    </div>
                  </div>
                )}
                <div className={isReception ? 'col-4' : 'col-3'}>
                  <div className="rounded-3 p-3 bg-success-subtle text-success-emphasis">
                    <div className="h5 fw-bold mb-0">{workload.completed}</div>
                    <div>Completed</div>
                  </div>
                </div>
                <div className={isReception ? 'col-4' : 'col-3'}>
                  <div className="rounded-3 p-3 bg-primary-subtle text-primary-emphasis">
                    <div className="h5 fw-bold mb-0">{workload.ongoing}</div>
                    <div>Ongoing</div>
                  </div>
                </div>
                <div className={isReception ? 'col-6' : 'col-3'}>
                  <div className="rounded-3 p-3 bg-warning-subtle text-warning-emphasis">
                    <div className="h5 fw-bold mb-0">{workload.upcoming}</div>
                    <div>Upcoming</div>
                  </div>
                </div>
                <div className={isReception ? 'col-6' : 'col-3'}>
                  <div className="rounded-3 p-3 bg-light border text-secondary">
                    <div className="h5 fw-bold mb-0 text-dark">{workload.skipped}</div>
                    <div>Skipped</div>
                  </div>
                </div>
              </div>

              <div className="border-top pt-3 small">
                <div className="d-flex justify-content-between mb-1">
                  <span className="text-secondary">Leave Quota Used ({leaveSummary.year})</span>
                  <strong>{leaveSummary.usedLeaves} / {leaveSummary.totalQuota} days</strong>
                </div>
                <div className="progress" style={{ height: '7px' }}>
                  <div
                    className="progress-bar"
                    style={{
                      width: `${Math.min(100, Math.round((leaveSummary.usedLeaves / leaveSummary.totalQuota) * 100))}%`,
                      backgroundColor: '#f59e0b',
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="col-lg-6">
            <div className="qp-card p-4 h-100">
              <h2 className="h6 fw-bold mb-3">
                Rating Breakdown ({ratingSummary.ratingCount} reviews)
              </h2>
              <div className="d-flex flex-column gap-2 mb-3">
                {[5, 4, 3, 2, 1].map((star) => {
                  const count = ratingSummary.stars[star] || 0;
                  const pct = ratingSummary.ratingCount
                    ? Math.round((count / ratingSummary.ratingCount) * 100)
                    : 0;
                  return (
                    <div key={star} className="d-flex align-items-center gap-2 small">
                      <span style={{ width: 28 }}>{star}★</span>
                      <div className="progress flex-grow-1" style={{ height: 8 }}>
                        <div
                          className="progress-bar"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: star >= 4 ? '#16a34a' : star === 3 ? '#f59e0b' : '#dc2626',
                          }}
                        />
                      </div>
                      <span className="text-secondary text-end" style={{ width: 32 }}>{count}</span>
                    </div>
                  );
                })}
              </div>
              {reviews[0] && (
                <div className="border-top pt-3 small">
                  <div className="text-secondary mb-1">Latest Review:</div>
                  <StarRow rating={reviews[0].rating} />
                  <div className="fst-italic mt-1">
                    “{reviews[0].feedback || 'No comment provided'}”
                  </div>
                  <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
                    — {reviews[0].customerName} • {reviews[0].displayCode}
                  </div>
                </div>
              )}
            </div>
          </div>

          {isReception && checkInRequests.length > 0 && (
            <div className="col-12">
              <div className="qp-card overflow-hidden">
                <div className="px-3 py-2 bg-light border-bottom d-flex align-items-center gap-2">
                  <ShieldCheck size={16} className="text-primary" />
                  <span className="fw-bold small">Recent Front-Desk Check-In Requests</span>
                </div>
                <div className="table-responsive">
                  <table className="table table-hover mb-0 small">
                    <thead className="table-light">
                      <tr>
                        <th>Date</th>
                        <th>Requested At</th>
                        <th>Device</th>
                        <th>Note</th>
                        <th>Status</th>
                        <th>Reviewed By</th>
                      </tr>
                    </thead>
                    <tbody>
                      {checkInRequests.slice(0, 8).map((r) => (
                        <tr key={r._id}>
                          <td className="fw-semibold">{r.date}</td>
                          <td className="text-secondary">{formatDateTime(r.createdAt)}</td>
                          <td>{r.deviceLabel || '—'}</td>
                          <td className="text-secondary">{r.note || '—'}</td>
                          <td>
                            <span
                              className={`badge rounded-pill px-2 py-1 ${
                                r.status === 'Approved'
                                  ? 'qp-badge-completed'
                                  : r.status === 'Rejected'
                                    ? 'qp-badge-cancelled'
                                    : 'qp-badge-waiting'
                              }`}
                            >
                              {r.status}
                            </span>
                          </td>
                          <td className="text-secondary">{r.reviewedBy?.name || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ATTENDANCE TAB */}
      {activeTab === 'attendance' && (
        attendance.length === 0 ? (
          <EmptyState icon={CalendarCheck} title="No attendance records yet" message="Attendance entries will appear here." />
        ) : (
          <div className="qp-card overflow-hidden">
            <div className="px-3 py-2 bg-light border-bottom d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div className="d-flex align-items-center gap-2">
                <select
                  className="form-select form-select-sm"
                  style={{ width: '165px' }}
                  value={attMonth}
                  onChange={(e) => setAttMonth(e.target.value)}
                >
                  <option value="">All months ({attendance.length})</option>
                  {attMonths.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
                {attMonth && (
                  <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setAttMonth('')}>
                    Clear
                  </button>
                )}
              </div>
              <div className="small text-secondary">
                <strong className="text-success">{filteredAttSummary.p} Present</strong> •{' '}
                <strong className="text-danger">{filteredAttSummary.ab} Absent</strong> •{' '}
                <strong className="text-warning-emphasis">{filteredAttSummary.lv} On Leave</strong> •{' '}
                <strong>{filteredAttSummary.hrs}h</strong>
              </div>
            </div>
            <div className="table-responsive">
              <table className="table table-hover mb-0 small">
                <thead className="table-light">
                  <tr>
                    <th>Date</th>
                    <th>Status</th>
                    <th>Check In</th>
                    <th>Check Out</th>
                    <th>Hours</th>
                    <th>Marked By</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAttendance.map((rec) => (
                    <tr key={rec._id}>
                      <td className="fw-semibold text-nowrap">{rec.date}</td>
                      <td>
                        <span className={`badge rounded-pill px-2 py-1 ${rec.status === 'Present' ? 'qp-badge-completed' : rec.status === 'Holiday' ? 'qp-badge-called' : rec.status === 'On Leave' ? 'qp-badge-waiting' : 'qp-badge-cancelled'}`}>
                          {rec.status}
                        </span>
                        {rec.missedCheckOut && (
                          <span className="badge rounded-pill bg-warning-subtle text-warning-emphasis border ms-1">
                            Missed Check-Out
                          </span>
                        )}
                      </td>
                      <td className="text-secondary">{formatTimeOnly(rec.checkInAt)}</td>
                      <td className="text-secondary">{formatTimeOnly(rec.checkOutAt)}</td>
                      <td>{rec.totalHours ? `${rec.totalHours}h` : '—'}</td>
                      <td className="text-secondary">{rec.markedBy?.name || '—'}</td>
                      <td className="text-secondary">{rec.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* RATINGS TAB */}
      {activeTab === 'ratings' && (
        reviews.length === 0 ? (
          <EmptyState icon={Star} title="No customer ratings yet" message="Customer reviews will appear here after completed visits." />
        ) : (
          <div className="qp-card overflow-hidden">
            <div className="px-3 py-2 bg-light border-bottom d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div className="d-flex flex-wrap align-items-center gap-2">
                <select
                  className="form-select form-select-sm"
                  style={{ width: '130px' }}
                  value={ratingStar}
                  onChange={(e) => setRatingStar(e.target.value)}
                >
                  <option value="">All stars</option>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={String(n)}>{n} ★ only</option>
                  ))}
                </select>
                <div className="input-group input-group-sm" style={{ width: '230px' }}>
                  <span className="input-group-text bg-white"><Search size={13} className="text-secondary" /></span>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Search customer, token, note..."
                    value={ratingSearch}
                    onChange={(e) => setRatingSearch(e.target.value)}
                  />
                </div>
              </div>
              <span className="small text-secondary">
                Showing {filteredReviews.length} of {reviews.length} review(s)
              </span>
            </div>
            <div className="table-responsive">
              <table className="table table-hover mb-0 small">
                <thead className="table-light">
                  <tr>
                    <th>Customer</th>
                    <th>Token & Service</th>
                    <th>Rating</th>
                    <th>Customer Reason / Feedback</th>
                    <th>Rated On</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredReviews.map((rev) => (
                    <tr key={rev._id}>
                      <td>
                        <div className="fw-semibold">{rev.customerName}</div>
                        <div className="text-secondary" style={{ fontSize: '0.72rem' }}>{rev.customerEmail}</div>
                      </td>
                      <td>
                        <span className="qp-token-chip me-1">{rev.displayCode}</span>
                        <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
                          {rev.serviceName} • {rev.appointmentDate}
                        </div>
                      </td>
                      <td className="text-nowrap">
                        <StarRow rating={rev.rating} />
                        <div className="fw-semibold mt-1">{rev.rating}/5</div>
                      </td>
                      <td className="fst-italic">
                        {rev.feedback ? `“${rev.feedback}”` : <span className="text-secondary fst-normal">No comment</span>}
                      </td>
                      <td className="text-secondary text-nowrap">{formatDateTime(rev.ratedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* LEAVES TAB */}
      {activeTab === 'leaves' && (
        leaves.length === 0 ? (
          <EmptyState icon={CalendarOff} title="No leave records" message="This team member has not applied for any leaves." />
        ) : (
          <div className="qp-card overflow-hidden">
            <div className="table-responsive">
              <table className="table table-hover mb-0 small">
                <thead className="table-light">
                  <tr>
                    <th>Leave Date</th>
                    <th>Type & Window</th>
                    <th>Reason</th>
                    <th>Status</th>
                    <th>Applied On</th>
                  </tr>
                </thead>
                <tbody>
                  {leaves.map((lv) => (
                    <tr key={lv._id}>
                      <td className="fw-semibold text-nowrap">{lv.date}</td>
                      <td>{lv.windowLabel}</td>
                      <td className="text-secondary">{lv.reason || '—'}</td>
                      <td>
                        <span className={`badge rounded-pill px-2 py-1 ${lv.status === 'Active' ? 'qp-badge-waiting' : 'qp-badge-skipped'}`}>
                          {lv.status === 'Active' ? 'On Leave' : 'Cancelled'}
                        </span>
                      </td>
                      <td className="text-secondary text-nowrap">{formatDateTime(lv.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* SALARIES TAB */}
      {activeTab === 'salaries' && (
        salaries.length === 0 ? (
          <EmptyState icon={Wallet} title="No salary records yet" message="Add payroll records in Admin → Salaries." />
        ) : (
          <div className="qp-card overflow-hidden">
            <div className="px-3 py-2 bg-light border-bottom d-flex flex-wrap align-items-center justify-content-between gap-2">
              <select
                className="form-select form-select-sm"
                style={{ width: '165px' }}
                value={salMonth}
                onChange={(e) => setSalMonth(e.target.value)}
              >
                <option value="">All months ({salaries.length})</option>
                {salaries.map((s) => (
                  <option key={s.month} value={s.month}>{s.month}</option>
                ))}
              </select>
              <Link to="/admin/salaries" className="btn btn-outline-primary btn-sm">
                Manage Payroll →
              </Link>
            </div>
            <div className="table-responsive">
              <table className="table table-hover mb-0 small">
                <thead className="table-light">
                  <tr>
                    <th>Month</th>
                    <th>Base</th>
                    <th>Bonus</th>
                    <th>Deductions</th>
                    <th>Net Salary</th>
                    <th>Status</th>
                    <th>Credited On</th>
                    <th>Ref #</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSalaries.map((s) => (
                    <tr key={s._id}>
                      <td className="fw-semibold">{s.month}</td>
                      <td>{formatINR(s.baseSalary)}</td>
                      <td className="text-success">+{formatINR(s.bonus)}</td>
                      <td className="text-danger">−{formatINR(s.deductions)}</td>
                      <td className="fw-bold">{formatINR(s.netSalary)}</td>
                      <td>
                        <span className={`badge rounded-pill px-2 py-1 ${s.status === 'Credited' ? 'qp-badge-completed' : 'qp-badge-waiting'}`}>
                          {s.status}
                        </span>
                      </td>
                      <td className="text-secondary text-nowrap">{s.creditedAt ? formatDateTime(s.creditedAt) : 'Pending'}</td>
                      <td className="font-monospace text-secondary">{s.transactionRef || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* TOKENS / WALK-INS TAB */}
      {activeTab === 'work' && (
        workItems.length === 0 ? (
          <EmptyState
            icon={Clock}
            title={isReception ? 'No walk-in tokens issued yet' : 'No tokens handled yet'}
            message="Records will appear here once activity starts."
          />
        ) : (
          <div className="qp-card overflow-hidden">
            <div className="px-3 py-2 bg-light border-bottom d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div className="d-flex flex-wrap align-items-center gap-2">
                <select
                  className="form-select form-select-sm"
                  style={{ width: '150px' }}
                  value={workStatus}
                  onChange={(e) => setWorkStatus(e.target.value)}
                >
                  <option value="">All statuses</option>
                  {['Waiting', 'Called', 'Serving', 'Completed', 'Skipped', 'Cancelled'].map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
                <div className="input-group input-group-sm" style={{ width: '230px' }}>
                  <span className="input-group-text bg-white"><Search size={13} className="text-secondary" /></span>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Search token, customer, service..."
                    value={workSearch}
                    onChange={(e) => setWorkSearch(e.target.value)}
                  />
                </div>
              </div>
              <span className="small text-secondary">
                Showing {filteredWorkItems.length} of {workItems.length} recent record(s)
              </span>
            </div>
            <div className="table-responsive">
              <table className="table table-hover mb-0 small">
                <thead className="table-light">
                  <tr>
                    <th>Token</th>
                    <th>Service</th>
                    <th>Customer</th>
                    <th>Date & Slot</th>
                    <th>Counter</th>
                    <th>Status</th>
                    <th>Rating</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredWorkItems.map((item) => (
                    <tr key={item._id}>
                      <td><span className="qp-token-chip">{item.displayCode}</span></td>
                      <td className="fw-medium">{item.serviceName}</td>
                      <td>
                        <div className="fw-medium">{item.customerName}</div>
                        <div className="text-secondary" style={{ fontSize: '0.72rem' }}>{item.customerContact}</div>
                      </td>
                      <td className="text-nowrap">
                        {item.date}
                        {item.timeSlot ? ` • ${formatSlotLabel(item.timeSlot)}` : ''}
                      </td>
                      <td className="text-secondary">{item.counterLabel || '—'}</td>
                      <td><StatusBadge status={item.status} /></td>
                      <td>
                        {item.rating ? (
                          <span className="fw-semibold text-warning-emphasis">★ {item.rating}/5</span>
                        ) : (
                          <span className="text-secondary">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* Quick Admin Modals */}
      {resetOpen && (
        <div className="modal d-block" style={{ backgroundColor: 'rgba(15,23,42,0.45)' }} role="dialog" aria-modal="true">
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4">
              <form onSubmit={handleResetPassword}>
                <div className="modal-header">
                  <h5 className="modal-title fw-bold">Reset Password — {member.name}</h5>
                  <button type="button" className="btn-close" onClick={() => setResetOpen(false)} />
                </div>
                <div className="modal-body">
                  <ErrorAlert message={modalError} onDismiss={() => setModalError('')} />
                  <label className="form-label small fw-medium">New Password</label>
                  <input
                    type="password"
                    className="form-control"
                    placeholder="Min 8 chars, letter & number"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-light border btn-sm" onClick={() => setResetOpen(false)}>Cancel</button>
                  <button type="submit" className="btn qp-btn-primary btn-sm" disabled={resetting}>
                    {resetting ? 'Resetting...' : 'Reset Password'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {assignOpen && (
        <div className="modal d-block" style={{ backgroundColor: 'rgba(15,23,42,0.45)' }} role="dialog" aria-modal="true">
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4">
              <div className="modal-header">
                <h5 className="modal-title fw-bold">Assign Services — {member.name}</h5>
                <button type="button" className="btn-close" onClick={() => setAssignOpen(false)} />
              </div>
              <div className="modal-body">
                <ErrorAlert message={modalError} onDismiss={() => setModalError('')} />
                <div className="d-flex flex-column gap-2">
                  {allServices.map((svc) => {
                    const checked = selectedServiceIds.includes(svc._id);
                    return (
                      <label key={svc._id} className="d-flex align-items-center gap-2 border rounded-3 px-3 py-2">
                        <input
                          type="checkbox"
                          className="form-check-input mt-0"
                          checked={checked}
                          onChange={() =>
                            setSelectedServiceIds((prev) =>
                              checked ? prev.filter((x) => x !== svc._id) : [...prev, svc._id]
                            )
                          }
                        />
                        <span className="fw-medium">{svc.name}</span>
                        <span className="badge rounded-pill text-bg-light border text-dark ms-auto">{svc.code}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-light border btn-sm" onClick={() => setAssignOpen(false)}>Cancel</button>
                <button type="button" className="btn qp-btn-primary btn-sm" disabled={savingAssign} onClick={handleSaveAssign}>
                  {savingAssign ? 'Saving...' : 'Save Assignments'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={toggleOpen}
        title={`${member.isActive ? 'Deactivate' : 'Activate'} ${member.name}?`}
        message={
          member.isActive
            ? `${member.name} will lose access until reactivated.`
            : `${member.name} will regain portal access immediately.`
        }
        confirmLabel={member.isActive ? 'Deactivate' : 'Activate'}
        confirmVariant={member.isActive ? 'danger' : 'primary'}
        loading={toggling}
        onCancel={() => setToggleOpen(false)}
        onConfirm={handleToggleActive}
      />
    </div>
  );
}
