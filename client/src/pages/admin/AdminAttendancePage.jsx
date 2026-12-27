import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarCheck,
  CalendarHeart,
  CalendarX,
  CheckCircle2,
  Clock,
  Download,
  History,
  LogOut,
  Printer,
  RefreshCw,
  Users,
  XCircle,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import StatCard from '../../components/StatCard.jsx';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import AdminCheckInPanel from '../../components/AdminCheckInPanel.jsx';
import {
  EmptyState,
  ErrorAlert,
  LoadingState,
  SuccessAlert,
} from '../../components/States.jsx';
import { formatTimeOnly, getTodayDateInput } from '../../utils/format.js';
import { downloadCsv } from '../../utils/csv.js';

const getDaysAgoInput = (daysAgo) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
};

export default function AdminAttendancePage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [view, setView] = useState(searchParams.get('view') === 'history' ? 'history' : 'daily');

  // Daily roster state
  const [date, setDate] = useState(getTodayDateInput());
  const [rosterData, setRosterData] = useState(null);
  const [loading, setLoading] = useState(true);

  // Full history state
  const [histStart, setHistStart] = useState(() => getDaysAgoInput(30));
  const [histEnd, setHistEnd] = useState(() => getTodayDateInput());
  const [histStaffId, setHistStaffId] = useState('');
  const [histStatus, setHistStatus] = useState('');
  const [histLayout, setHistLayout] = useState('staff'); // 'staff' | 'table'
  const [historyData, setHistoryData] = useState(null);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [fixTarget, setFixTarget] = useState(null);
  const [fixTime, setFixTime] = useState('17:00');
  const [fixNotes, setFixNotes] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulking, setBulking] = useState(false);

  const switchView = (next) => {
    setView(next);
    setSearchParams(next === 'history' ? { view: 'history' } : {});
  };

  const loadRoster = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/attendance', { params: { date } });
      setRosterData(data.data);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load attendance roster.'));
    } finally {
      setLoading(false);
    }
  }, [date]);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    setError('');
    try {
      const params = { startDate: histStart, endDate: histEnd };
      if (histStatus) params.status = histStatus;
      const { data } = await api.get('/attendance/history', { params });
      setHistoryData(data.data);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load attendance history.'));
    } finally {
      setLoadingHistory(false);
    }
  }, [histStart, histEnd, histStatus]);

  useEffect(() => {
    if (view === 'daily') loadRoster();
  }, [view, loadRoster]);

  useEffect(() => {
    if (view === 'history') loadHistory();
  }, [view, loadHistory]);

  const refreshActiveView = () => {
    if (view === 'history') return loadHistory();
    return loadRoster();
  };

  const handleMark = async (staffId, status) => {
    setBusyId(`${staffId}-${status}`);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.post('/attendance/mark', { staffId, date, status });
      setSuccess(data.message || 'Attendance updated.');
      await loadRoster();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to mark attendance.'));
    } finally {
      setBusyId('');
    }
  };

  const handleCheckOut = async (recordId) => {
    setBusyId(`checkout-${recordId}`);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.patch(`/attendance/${recordId}/check-out`);
      setSuccess(data.message || 'Staff checked out.');
      await refreshActiveView();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to check out staff.'));
    } finally {
      setBusyId('');
    }
  };

  const handleBulkCheckOut = async () => {
    setBulking(true);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.post('/attendance/check-out-all', { date });
      setSuccess(data.message || 'Checked out remaining staff.');
      setBulkOpen(false);
      await refreshActiveView();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Bulk check-out failed.'));
    } finally {
      setBulking(false);
    }
  };

  const handleCorrectCheckOut = async (e) => {
    e.preventDefault();
    if (!fixTarget) return;
    setBusyId(`fix-${fixTarget.record._id}`);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.patch(`/attendance/${fixTarget.record._id}/correct-checkout`, {
        checkOutTime: fixTime,
        notes: fixNotes.trim(),
      });
      setSuccess(data.message || 'Check-out time corrected.');
      setFixTarget(null);
      setFixNotes('');
      await refreshActiveView();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to correct check-out time.'));
    } finally {
      setBusyId('');
    }
  };

  const handleExportHistory = () => {
    const header = [
      'Date',
      'Staff Name',
      'Email',
      'Status',
      'Check In',
      'Check Out',
      'Hours',
      'Missed Check-Out',
      'Marked By',
      'Notes',
    ];
    const exportRows = (historyData?.records || []).filter(
      (r) => !histStaffId || String(r.staff?._id) === histStaffId
    );
    const rows = exportRows.map((r) => [
      r.date,
      r.staff?.name || '',
      r.staff?.email || '',
      r.status,
      r.checkInAt ? formatTimeOnly(r.checkInAt) : '',
      r.checkOutAt ? formatTimeOnly(r.checkOutAt) : '',
      r.totalHours || 0,
      r.missedCheckOut ? 'Yes' : 'No',
      r.markedBy?.name || '',
      r.notes || '',
    ]);
    downloadCsv(`queuepilot-attendance-history-${histStart}-to-${histEnd}.csv`, header, rows);
  };

  // Compute per-staff summary cards + filtered/grouped rows for fast drill-down
  const allHistRecords = historyData?.records || [];
  const staffCards = (historyData?.staffList || []).map((st) => {
    const mine = allHistRecords.filter((r) => String(r.staff?._id) === String(st._id));
    const present = mine.filter((r) => r.status === 'Present').length;
    const absent = mine.filter((r) => r.status === 'Absent').length;
    const missed = mine.filter((r) => r.missedCheckOut).length;
    const hours = Math.round(mine.reduce((sum, r) => sum + (r.totalHours || 0), 0) * 100) / 100;
    const total = present + absent;
    const rate = total > 0 ? Math.round((present / total) * 100) : 0;
    return { ...st, present, absent, missed, hours, total, rate };
  });
  const visibleHistRecords = allHistRecords.filter(
    (r) => !histStaffId || String(r.staff?._id) === histStaffId
  );
  const groupedHist = (() => {
    const map = new Map();
    for (const r of visibleHistRecords) {
      const k = String(r.staff?._id || 'unknown');
      if (!map.has(k)) {
        const card = staffCards.find((c) => String(c._id) === k);
        map.set(k, {
          key: k,
          name: r.staff?.name || 'Staff',
          email: r.staff?.email || '',
          role: card?.role || 'staff',
          card,
          items: [],
        });
      }
      map.get(k).items.push(r);
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  })();
  const visibleSummary = visibleHistRecords.reduce(
    (acc, r) => {
      acc.totalRecords += 1;
      if (r.status === 'Present') acc.presentCount += 1;
      if (r.status === 'Absent') acc.absentCount += 1;
      if (r.missedCheckOut) acc.missedCheckOuts += 1;
      acc.totalHours += r.totalHours || 0;
      return acc;
    },
    { totalRecords: 0, presentCount: 0, absentCount: 0, missedCheckOuts: 0, totalHours: 0 }
  );
  visibleSummary.totalHours = Math.round(visibleSummary.totalHours * 100) / 100;

  const holiday = rosterData?.holiday;
  const openShiftCount = (rosterData?.roster || []).filter(
    (item) => item.record?.status === 'Present' && !item.record?.checkOutAt && !item.missedCheckOut
  ).length;

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">Reception / Staff Attendance</h1>
          <p className="text-secondary small mb-0">
            Mark daily check-in/out or browse complete previous attendance history across all staff.
          </p>
        </div>

        <div className="d-flex flex-wrap gap-2 qp-no-print">
          <div className="btn-group btn-group-sm" role="group" aria-label="Attendance view">
            <button
              type="button"
              className={`btn d-inline-flex align-items-center gap-1 ${
                view === 'daily' ? 'qp-btn-primary' : 'btn-light border'
              }`}
              onClick={() => switchView('daily')}
            >
              <Users size={14} />
              <span>Daily Roster</span>
            </button>
            <button
              type="button"
              className={`btn d-inline-flex align-items-center gap-1 ${
                view === 'history' ? 'qp-btn-primary' : 'btn-light border'
              }`}
              onClick={() => switchView('history')}
            >
              <History size={14} />
              <span>Full History</span>
            </button>
          </div>

          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={() => window.print()}
          >
            <Printer size={14} />
            <span>Print</span>
          </button>

          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={refreshActiveView}
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessAlert message={success} onDismiss={() => setSuccess('')} />

      {user?.role === 'admin' && <AdminCheckInPanel onReviewed={refreshActiveView} />}

      {view === 'daily' ? (
        <>
          <div className="qp-card p-3 mb-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
            <div className="d-flex align-items-center gap-2">
              <label htmlFor="att-date" className="small fw-semibold mb-0">
                Roster Date:
              </label>
              <input
                id="att-date"
                type="date"
                className="form-control form-control-sm"
                style={{ width: '160px' }}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="d-flex align-items-center gap-2 qp-no-print">
              {openShiftCount > 0 && (
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                  onClick={() => setBulkOpen(true)}
                >
                  <LogOut size={13} />
                  <span>Check Out All ({openShiftCount})</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-link btn-sm text-decoration-none p-0"
                onClick={() => switchView('history')}
              >
                View all previous attendance history →
              </button>
            </div>
          </div>

          {holiday && (
            <div className="alert alert-warning py-2 px-3 small d-flex align-items-center gap-2 mb-3">
              <CalendarHeart size={16} className="flex-shrink-0" />
              <span>
                <strong>{date}</strong> is a holiday: <strong>{holiday.name}</strong> ({holiday.type}).
                Marking staff Present is disabled.
              </span>
            </div>
          )}

          {loading ? (
            <LoadingState message="Loading staff roster..." />
          ) : !rosterData?.roster?.length ? (
            <EmptyState title="No active staff found" message="Add staff accounts first." />
          ) : (
            <div className="qp-card overflow-hidden">
              <div className="table-responsive">
                <table className="table table-hover mb-0 small">
                  <thead className="table-light">
                    <tr>
                      <th>Staff Member</th>
                      <th>Assigned Services</th>
                      <th>Status</th>
                      <th>Check In</th>
                      <th>Check Out</th>
                      <th>Hours</th>
                      <th>Marked By</th>
                      <th className="text-end qp-no-print">Reception Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rosterData.roster.map(({ staff, record, missedCheckOut, onFullDayLeave, leaves }) => {
                      const statusLabel = holiday
                        ? 'Holiday'
                        : record?.status
                          ? record.status
                          : onFullDayLeave
                            ? 'On Leave'
                            : 'Pending';
                      const badgeCls =
                        statusLabel === 'Present'
                          ? 'qp-badge-completed'
                          : statusLabel === 'Absent'
                            ? 'qp-badge-cancelled'
                            : statusLabel === 'Holiday'
                              ? 'qp-badge-called'
                              : statusLabel === 'On Leave'
                                ? 'qp-badge-waiting'
                                : 'qp-badge-skipped';

                      return (
                        <tr key={staff._id}>
                          <td>
                            <div className="fw-semibold">
                              {staff.name}
                              {staff.role === 'receptionist' && (
                                <span
                                  className="badge rounded-pill qp-badge-called ms-2"
                                  style={{ fontSize: '0.65rem' }}
                                >
                                  Receptionist
                                </span>
                              )}
                            </div>
                            <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
                              {staff.email}
                            </div>
                          </td>
                          <td>
                            {staff.assignedServices?.length ? (
                              <div className="d-flex flex-wrap gap-1">
                                {staff.assignedServices.map((s) => (
                                  <span key={s._id} className="badge text-bg-light border text-dark">
                                    {s.code}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            <span className={`badge rounded-pill px-2 py-1 ${badgeCls}`}>
                              {statusLabel}
                            </span>
                            {missedCheckOut && (
                              <div className="text-warning fw-semibold" style={{ fontSize: '0.7rem' }}>
                                Missed Check-Out
                              </div>
                            )}
                            {leaves?.length > 0 && !onFullDayLeave && (
                              <div className="text-warning" style={{ fontSize: '0.7rem' }}>
                                Partial leave
                              </div>
                            )}
                          </td>
                          <td className="text-secondary">{formatTimeOnly(record?.checkInAt)}</td>
                          <td className="text-secondary">{formatTimeOnly(record?.checkOutAt)}</td>
                          <td>{record?.totalHours ? `${record.totalHours}h` : '—'}</td>
                          <td className="text-secondary">{record?.markedBy?.name || '—'}</td>
                          <td className="text-end qp-no-print">
                            <div className="d-inline-flex gap-1">
                              <button
                                type="button"
                                className="btn btn-outline-success btn-sm d-inline-flex align-items-center gap-1"
                                disabled={
                                  Boolean(holiday) ||
                                  onFullDayLeave ||
                                  record?.status === 'Present' ||
                                  busyId === `${staff._id}-Present`
                                }
                                onClick={() => handleMark(staff._id, 'Present')}
                              >
                                <CheckCircle2 size={13} />
                                <span>Present</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline-danger btn-sm d-inline-flex align-items-center gap-1"
                                disabled={
                                  Boolean(holiday) ||
                                  record?.status === 'Absent' ||
                                  busyId === `${staff._id}-Absent`
                                }
                                onClick={() => handleMark(staff._id, 'Absent')}
                              >
                                <XCircle size={13} />
                                <span>Absent</span>
                              </button>
                              {record?.status === 'Present' && !record?.checkOutAt && (
                                missedCheckOut ? (
                                  <button
                                    type="button"
                                    className="btn btn-warning btn-sm d-inline-flex align-items-center gap-1"
                                    onClick={() => {
                                      setFixTarget({ staff, record });
                                      setFixTime('17:00');
                                      setFixNotes(record.notes || '');
                                    }}
                                  >
                                    <LogOut size={13} />
                                    <span>Fix Check-Out</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
                                    disabled={busyId === `checkout-${record._id}`}
                                    onClick={() => handleCheckOut(record._id)}
                                  >
                                    <LogOut size={13} />
                                    <span>Check Out</span>
                                  </button>
                                )
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          {/* Clickable Per-Staff Summary Cards for instant drill-down */}
          {staffCards.length > 0 && (
            <div className="mb-3 qp-no-print">
              <div className="d-flex align-items-center justify-content-between mb-2">
                <span className="small fw-semibold text-secondary">
                  Click a staff card to inspect their attendance history
                </span>
                {histStaffId && (
                  <button
                    type="button"
                    className="btn btn-sm btn-link p-0 text-decoration-none"
                    onClick={() => setHistStaffId('')}
                  >
                    Show All Team
                  </button>
                )}
              </div>
              <div className="row g-2">
                {staffCards.map((st) => {
                  const selected = histStaffId === String(st._id);
                  return (
                    <div key={st._id} className="col-sm-6 col-xl-3">
                      <button
                        type="button"
                        onClick={() => setHistStaffId(selected ? '' : String(st._id))}
                        className={`qp-card p-3 w-100 h-100 text-start ${selected ? 'border-primary shadow-sm' : ''}`}
                        style={{
                          borderWidth: selected ? '2px' : '1px',
                          backgroundColor: selected ? '#f8faff' : '#ffffff',
                        }}
                      >
                        <div className="d-flex align-items-start justify-content-between gap-1 mb-2">
                          <div className="text-truncate">
                            <div className="fw-bold small text-truncate">{st.name}</div>
                            <div className="text-secondary text-capitalize" style={{ fontSize: '0.68rem' }}>
                              {st.role === 'receptionist' ? 'Receptionist' : 'Service Staff'}
                            </div>
                          </div>
                          <span className="badge rounded-pill qp-badge-completed" style={{ fontSize: '0.68rem' }}>
                            {st.rate}%
                          </span>
                        </div>
                        <div className="progress mb-2" style={{ height: '6px' }}>
                          <div
                            className="progress-bar"
                            style={{
                              width: `${st.rate}%`,
                              backgroundColor: st.rate >= 90 ? '#16a34a' : st.rate >= 75 ? '#f59e0b' : '#dc2626',
                            }}
                          />
                        </div>
                        <div className="d-flex flex-wrap justify-content-between gap-1" style={{ fontSize: '0.7rem' }}>
                          <span className="text-success fw-semibold">{st.present} P</span>
                          <span className="text-danger fw-semibold">{st.absent} A</span>
                          {st.missed > 0 && (
                            <span className="text-warning fw-semibold">{st.missed} Missed</span>
                          )}
                          <span className="text-secondary">{st.hours}h</span>
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="qp-card p-3 mb-3 d-flex flex-wrap align-items-center gap-2 qp-no-print">
            <div className="btn-group btn-group-sm" role="group">
              <button
                type="button"
                className={`btn ${histLayout === 'staff' ? 'qp-btn-primary' : 'btn-light border'}`}
                onClick={() => setHistLayout('staff')}
              >
                By Staff
              </button>
              <button
                type="button"
                className={`btn ${histLayout === 'table' ? 'qp-btn-primary' : 'btn-light border'}`}
                onClick={() => setHistLayout('table')}
              >
                Table
              </button>
            </div>
            <input
              type="date"
              className="form-control form-control-sm"
              style={{ width: '142px' }}
              value={histStart}
              onChange={(e) => setHistStart(e.target.value)}
              title="From date"
            />
            <span className="small text-secondary">to</span>
            <input
              type="date"
              className="form-control form-control-sm"
              style={{ width: '142px' }}
              value={histEnd}
              onChange={(e) => setHistEnd(e.target.value)}
              title="To date"
            />
            <select
              className="form-select form-select-sm"
              style={{ width: '165px' }}
              value={histStaffId}
              onChange={(e) => setHistStaffId(e.target.value)}
            >
              <option value="">All staff members</option>
              {(historyData?.staffList || []).map((st) => (
                <option key={st._id} value={st._id}>
                  {st.name}
                </option>
              ))}
            </select>
            <select
              className="form-select form-select-sm"
              style={{ width: '150px' }}
              value={histStatus}
              onChange={(e) => setHistStatus(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="Present">Present</option>
              <option value="Absent">Absent</option>
              <option value="Missed">Missed Check-Out</option>
            </select>
            <div className="btn-group btn-group-sm">
              <button
                type="button"
                className="btn btn-light border"
                onClick={() => {
                  setHistStart('2026-12-01');
                  setHistEnd('2026-12-31');
                }}
              >
                Dec 2026
              </button>
              <button
                type="button"
                className="btn btn-light border"
                onClick={() => {
                  setHistStart(getDaysAgoInput(6));
                  setHistEnd(getTodayDateInput());
                }}
              >
                7 Days
              </button>
            </div>
            <button
              type="button"
              className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1 ms-auto"
              disabled={!visibleHistRecords.length}
              onClick={handleExportHistory}
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button>
          </div>

          {historyData?.summary && (
            <div className="row g-3 mb-4">
              <div className="col-6 col-xl-3">
                <StatCard
                  label="Present Entries"
                  value={visibleSummary.presentCount}
                  subtext={`${visibleSummary.totalRecords} total records`}
                  icon={CalendarCheck}
                  iconBg="#dcfce7"
                  iconColor="#15803d"
                />
              </div>
              <div className="col-6 col-xl-3">
                <StatCard
                  label="Absent Entries"
                  value={visibleSummary.absentCount}
                  icon={CalendarX}
                  iconBg="#fee2e2"
                  iconColor="#b91c1c"
                />
              </div>
              <div className="col-6 col-xl-3">
                <StatCard
                  label="Missed Check-Outs"
                  value={visibleSummary.missedCheckOuts}
                  subtext="Needs correction"
                  icon={AlertTriangle}
                  iconBg="#fef3c7"
                  iconColor="#b45309"
                />
              </div>
              <div className="col-6 col-xl-3">
                <StatCard
                  label="Total Hours Logged"
                  value={`${visibleSummary.totalHours}h`}
                  subtext={`${historyData.startDate} → ${historyData.endDate}`}
                  icon={Clock}
                  iconBg="#eff6ff"
                  iconColor="#2563eb"
                />
              </div>
            </div>
          )}

          {loadingHistory ? (
            <LoadingState message="Loading full attendance history..." />
          ) : !visibleHistRecords.length ? (
            <EmptyState
              icon={History}
              title="No attendance history found"
              message="Try expanding your date range or clearing filters."
            />
          ) : histLayout === 'staff' ? (
            <div className="d-flex flex-column gap-3">
              {groupedHist.map((grp) => (
                <div key={grp.key} className="qp-card overflow-hidden">
                  <div className="px-3 py-2 bg-light border-bottom d-flex flex-wrap align-items-center justify-content-between gap-2">
                    <div>
                      <span className="fw-bold">{grp.name}</span>
                      <span className="badge rounded-pill text-bg-light border text-dark ms-2 text-capitalize" style={{ fontSize: '0.68rem' }}>
                        {grp.role === 'receptionist' ? 'Receptionist' : 'Service Staff'}
                      </span>
                      <span className="text-secondary small ms-2">{grp.email}</span>
                    </div>
                    {grp.card && (
                      <div className="d-flex flex-wrap gap-2 small">
                        <span className="badge rounded-pill qp-badge-completed">{grp.card.present} Present</span>
                        <span className="badge rounded-pill qp-badge-cancelled">{grp.card.absent} Absent</span>
                        {grp.card.missed > 0 && (
                          <span className="badge rounded-pill qp-badge-waiting">{grp.card.missed} Missed</span>
                        )}
                        <span className="badge rounded-pill qp-badge-called">{grp.card.hours}h</span>
                      </div>
                    )}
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
                          <th className="text-end qp-no-print">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {grp.items.map((rec) => (
                          <tr key={rec._id}>
                            <td className="fw-semibold text-nowrap">{rec.date}</td>
                            <td>
                              <span
                                className={`badge rounded-pill px-2 py-1 ${
                                  rec.status === 'Present' ? 'qp-badge-completed' : 'qp-badge-cancelled'
                                }`}
                              >
                                {rec.status}
                              </span>
                              {rec.missedCheckOut && (
                                <span className="badge rounded-pill bg-warning-subtle text-warning-emphasis border border-warning-subtle ms-1">
                                  Missed Check-Out
                                </span>
                              )}
                            </td>
                            <td className="text-secondary">{formatTimeOnly(rec.checkInAt)}</td>
                            <td className="text-secondary">{formatTimeOnly(rec.checkOutAt)}</td>
                            <td>{rec.totalHours ? `${rec.totalHours}h` : '—'}</td>
                            <td className="text-secondary">{rec.markedBy?.name || '—'}</td>
                            <td className="text-secondary">{rec.notes || '—'}</td>
                            <td className="text-end qp-no-print">
                              {rec.missedCheckOut && rec.staff ? (
                                <button
                                  type="button"
                                  className="btn btn-warning btn-sm d-inline-flex align-items-center gap-1"
                                  onClick={() => {
                                    setFixTarget({ staff: rec.staff, record: rec });
                                    setFixTime('17:00');
                                    setFixNotes(rec.notes || '');
                                  }}
                                >
                                  <LogOut size={13} />
                                  <span>Fix Check-Out</span>
                                </button>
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
              ))}
            </div>
          ) : (
            <div className="qp-card overflow-hidden">
              <div className="table-responsive">
                <table className="table table-hover mb-0 small">
                  <thead className="table-light">
                    <tr>
                      <th>Date</th>
                      <th>Staff Member</th>
                      <th>Status</th>
                      <th>Check In</th>
                      <th>Check Out</th>
                      <th>Hours</th>
                      <th>Marked By</th>
                      <th>Notes</th>
                      <th className="text-end qp-no-print">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleHistRecords.map((rec) => (
                      <tr key={rec._id}>
                        <td className="fw-semibold text-nowrap">{rec.date}</td>
                        <td>
                          <div className="fw-semibold">{rec.staff?.name || 'Staff'}</div>
                          <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
                            {rec.staff?.email || ''}
                          </div>
                        </td>
                        <td>
                          <span
                            className={`badge rounded-pill px-2 py-1 ${
                              rec.status === 'Present' ? 'qp-badge-completed' : 'qp-badge-cancelled'
                            }`}
                          >
                            {rec.status}
                          </span>
                          {rec.missedCheckOut && (
                            <span className="badge rounded-pill bg-warning-subtle text-warning-emphasis border border-warning-subtle ms-1">
                              Missed Check-Out
                            </span>
                          )}
                        </td>
                        <td className="text-secondary">{formatTimeOnly(rec.checkInAt)}</td>
                        <td className="text-secondary">{formatTimeOnly(rec.checkOutAt)}</td>
                        <td>{rec.totalHours ? `${rec.totalHours}h` : '—'}</td>
                        <td className="text-secondary">{rec.markedBy?.name || '—'}</td>
                        <td className="text-secondary">{rec.notes || '—'}</td>
                        <td className="text-end qp-no-print">
                          {rec.missedCheckOut && rec.staff ? (
                            <button
                              type="button"
                              className="btn btn-warning btn-sm d-inline-flex align-items-center gap-1"
                              onClick={() => {
                                setFixTarget({ staff: rec.staff, record: rec });
                                setFixTime('17:00');
                                setFixNotes(rec.notes || '');
                              }}
                            >
                              <LogOut size={13} />
                              <span>Fix Check-Out</span>
                            </button>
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
          )}
        </>
      )}

      {fixTarget && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)' }}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-dialog-centered">
            <form className="modal-content border-0 shadow" onSubmit={handleCorrectCheckOut}>
              <div className="modal-header">
                <h5 className="modal-title h6 fw-bold mb-0">
                  Correct Missed Check-Out — {fixTarget.staff.name}
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setFixTarget(null)}
                />
              </div>
              <div className="modal-body small">
                <p className="text-secondary mb-3">
                  Date: <strong>{fixTarget.record.date}</strong> • Checked in at{' '}
                  <strong>{formatTimeOnly(fixTarget.record.checkInAt)}</strong>
                </p>
                <div className="mb-3">
                  <label htmlFor="fix-checkout-time" className="form-label fw-semibold">
                    Actual Check-Out Time (24-hr)
                  </label>
                  <input
                    id="fix-checkout-time"
                    type="time"
                    className="form-control form-control-sm"
                    value={fixTime}
                    onChange={(e) => setFixTime(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="fix-checkout-notes" className="form-label fw-semibold">
                    Note <span className="text-secondary fw-normal">(optional)</span>
                  </label>
                  <input
                    id="fix-checkout-notes"
                    type="text"
                    className="form-control form-control-sm"
                    maxLength={150}
                    placeholder="e.g. Verified shift end with reception log"
                    value={fixNotes}
                    onChange={(e) => setFixNotes(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-light border btn-sm"
                  onClick={() => setFixTarget(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn qp-btn-primary btn-sm"
                  disabled={busyId === `fix-${fixTarget.record._id}`}
                >
                  {busyId === `fix-${fixTarget.record._id}` ? 'Saving...' : 'Save Check-Out'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={bulkOpen}
        title="Check out all remaining staff?"
        message={`All ${openShiftCount} staff member(s) currently checked in on ${date} will be checked out now.`}
        confirmLabel="Yes, Check Out All"
        confirmVariant="primary"
        loading={bulking}
        onConfirm={handleBulkCheckOut}
        onCancel={() => setBulkOpen(false)}
      />
    </div>
  );
}
