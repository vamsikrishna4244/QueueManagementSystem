import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CalendarCheck,
  CalendarHeart,
  CalendarOff,
  CalendarX,
  CheckCircle2,
  Clock,
  LogOut,
  Monitor,
  Printer,
  RefreshCw,
  UserPlus,
  XCircle,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import { useSocket } from '../../context/SocketContext.jsx';
import StatCard from '../../components/StatCard.jsx';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import DeskCheckInCard from '../../components/DeskCheckInCard.jsx';
import {
  EmptyState,
  ErrorAlert,
  LoadingState,
  SuccessAlert,
} from '../../components/States.jsx';
import { formatMinutes, formatTimeOnly, getTodayDateInput } from '../../utils/format.js';

export default function ReceptionDashboard() {
  const { socket } = useSocket();
  const today = getTodayDateInput();
  const [data, setData] = useState(null);
  const [liveServices, setLiveServices] = useState([]);
  const [noteByStaff, setNoteByStaff] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulking, setBulking] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadOverview = useCallback(async () => {
    setError('');
    try {
      const [attRes, dispRes] = await Promise.all([
        api.get('/attendance', { params: { date: today } }),
        api.get('/queue/display', { params: { date: today } }),
      ]);
      setData(attRes.data.data);
      setLiveServices(dispRes.data.data.services || []);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load front-desk attendance.'));
    } finally {
      setLoading(false);
    }
  }, [today]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (!socket) return undefined;
    const handleUpdate = () => {
      api
        .get('/queue/display', { params: { date: today } })
        .then((res) => setLiveServices(res.data.data.services || []))
        .catch(() => {});
    };
    socket.on('queue:updated', handleUpdate);
    return () => socket.off('queue:updated', handleUpdate);
  }, [socket, today]);

  const handleMark = async (staffId, status) => {
    setBusyId(`${staffId}-${status}`);
    setError('');
    setSuccess('');
    try {
      const notes = String(noteByStaff[staffId] || '').trim();
      const res = await api.post('/attendance/mark', { staffId, date: today, status, notes });
      setSuccess(res.data.message || 'Attendance updated.');
      setNoteByStaff((p) => ({ ...p, [staffId]: '' }));
      await loadOverview();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not update attendance.'));
    } finally {
      setBusyId('');
    }
  };

  const handleCheckOut = async (recordId) => {
    setBusyId(`checkout-${recordId}`);
    setError('');
    setSuccess('');
    try {
      const res = await api.patch(`/attendance/${recordId}/check-out`);
      setSuccess(res.data.message || 'Staff checked out.');
      await loadOverview();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not check out staff.'));
    } finally {
      setBusyId('');
    }
  };

  const handleBulkCheckOut = async () => {
    setBulking(true);
    setError('');
    setSuccess('');
    try {
      const res = await api.post('/attendance/check-out-all', { date: today });
      setSuccess(res.data.message || 'Checked out remaining staff.');
      setBulkOpen(false);
      await loadOverview();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Bulk check-out failed.'));
    } finally {
      setBulking(false);
    }
  };

  const roster = data?.roster || [];
  const holiday = data?.holiday;

  const counts = roster.reduce(
    (acc, item) => {
      if (holiday) return acc;
      if (item.record?.status === 'Present') {
        acc.present += 1;
        if (!item.record.checkOutAt && !item.missedCheckOut) acc.openShifts += 1;
        if (item.missedCheckOut) acc.missed += 1;
      } else if (item.record?.status === 'Absent') {
        acc.absent += 1;
      } else if (item.onFullDayLeave) {
        acc.onLeave += 1;
      } else {
        acc.pending += 1;
      }
      return acc;
    },
    { present: 0, absent: 0, onLeave: 0, pending: 0, missed: 0, openShifts: 0 }
  );

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">Reception Front Desk</h1>
          <p className="text-secondary small mb-0">
            Check staff in/out for {today}, monitor live service waits, and assist walk-in visitors.
          </p>
        </div>
        <div className="d-flex flex-wrap gap-2 qp-no-print">
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={() => window.print()}
          >
            <Printer size={14} />
            <span>Print Sheet</span>
          </button>
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={loadOverview}
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
          <Link
            to="/reception/visitors"
            className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
          >
            <UserPlus size={14} />
            <span>Walk-In / Lookup</span>
          </Link>
          <a
            href="/display"
            target="_blank"
            rel="noreferrer"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
          >
            <Monitor size={14} />
            <span>Lobby TV</span>
          </a>
          <Link to="/reception/attendance?view=history" className="btn qp-btn-primary btn-sm">
            Full Attendance History
          </Link>
        </div>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessAlert message={success} onDismiss={() => setSuccess('')} />

      <DeskCheckInCard onApproved={loadOverview} />

      {holiday && (
        <div className="alert alert-warning py-2 px-3 small d-flex align-items-center gap-2 mb-4">
          <CalendarHeart size={16} className="flex-shrink-0" />
          <span>
            <strong>Today ({today}) is a public holiday:</strong> {holiday.name} ({holiday.type}).
            Check-ins are locked automatically.
          </span>
        </div>
      )}

      {counts.missed > 0 && (
        <div className="alert alert-danger py-2 px-3 small d-flex align-items-center justify-content-between gap-2 mb-4 qp-no-print">
          <div className="d-flex align-items-center gap-2">
            <AlertTriangle size={16} className="flex-shrink-0" />
            <span>
              <strong>{counts.missed}</strong> missed check-out(s) detected. Open Attendance to fix shift end times.
            </span>
          </div>
          <Link to="/reception/attendance?view=history" className="btn btn-outline-danger btn-sm">
            Review
          </Link>
        </div>
      )}

      {loading ? (
        <LoadingState message="Loading today's staff roster..." />
      ) : (
        <>
          <div className="row g-3 mb-4">
            <div className="col-6 col-xl-3">
              <StatCard
                label="Present Today"
                value={counts.present}
                subtext={`${counts.openShifts} still checked in`}
                icon={CalendarCheck}
                iconBg="#dcfce7"
                iconColor="#15803d"
              />
            </div>
            <div className="col-6 col-xl-3">
              <StatCard
                label="Pending Check-In"
                value={counts.pending}
                subtext="Awaiting reception"
                icon={Clock}
                iconBg="#eff6ff"
                iconColor="#2563eb"
              />
            </div>
            <div className="col-6 col-xl-3">
              <StatCard
                label="On Leave Today"
                value={counts.onLeave}
                subtext="Full-day approved leave"
                icon={CalendarOff}
                iconBg="#fef3c7"
                iconColor="#b45309"
              />
            </div>
            <div className="col-6 col-xl-3">
              <StatCard
                label="Absent Today"
                value={counts.absent}
                subtext={holiday ? `Holiday: ${holiday.name}` : 'Marked absent'}
                icon={CalendarX}
                iconBg="#fee2e2"
                iconColor="#b91c1c"
              />
            </div>
          </div>

          {/* Live Service Load Strip */}
          {liveServices.length > 0 && (
            <div className="mb-4 qp-no-print">
              <div className="d-flex align-items-center gap-2 mb-2">
                <Activity size={16} className="text-primary" />
                <h2 className="h6 fw-bold mb-0">Live Service Load</h2>
              </div>
              <div className="row g-2">
                {liveServices.map((svc) => (
                  <div key={svc._id} className="col-6 col-lg-3">
                    <div className="qp-card p-3 h-100">
                      <div className="d-flex align-items-center justify-content-between mb-1">
                        <span className="fw-bold small text-truncate">{svc.name}</span>
                        <span className="badge text-bg-light border text-dark">{svc.code}</span>
                      </div>
                      <div className="small text-secondary">
                        <strong>{svc.waitingCount}</strong> waiting • Est. {formatMinutes(svc.estimatedWaitMinutes)}
                      </div>
                      <div className="small mt-1">
                        {svc.servingItems?.length ? (
                          <span className="text-primary fw-semibold">
                            Serving: {svc.servingItems.map((i) => i.displayCode).join(', ')}
                          </span>
                        ) : (
                          <span className="text-secondary">No active counter</span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
            <h2 className="h6 fw-bold mb-0">Quick Check-In / Check-Out ({today})</h2>
            <div className="d-flex align-items-center gap-2 qp-no-print">
              {counts.openShifts > 0 && (
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                  onClick={() => setBulkOpen(true)}
                >
                  <LogOut size={13} />
                  <span>Check Out All ({counts.openShifts})</span>
                </button>
              )}
              <Link to="/reception/leaves" className="small text-decoration-none fw-medium">
                View Staff Leaves & Holidays →
              </Link>
            </div>
          </div>

          {roster.length === 0 ? (
            <EmptyState
              title="No active staff found"
              message="Ask an administrator to add staff accounts."
            />
          ) : (
            <div className="qp-card overflow-hidden">
              <div className="table-responsive">
                <table className="table table-hover mb-0 small">
                  <thead className="table-light">
                    <tr>
                      <th>Staff Member</th>
                      <th>Status</th>
                      <th>Check In / Out</th>
                      <th>Marked By</th>
                      <th className="qp-no-print">Note (opt.)</th>
                      <th className="text-end qp-no-print">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roster.map(({ staff, record, onFullDayLeave, leaves }) => {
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
                            <div className="fw-semibold">{staff.name}</div>
                            <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
                              {(staff.assignedServices || []).map((s) => s.code).join(', ') || staff.email}
                            </div>
                          </td>
                          <td>
                            <span className={`badge rounded-pill px-2 py-1 ${badgeCls}`}>
                              {statusLabel}
                            </span>
                            {leaves?.length > 0 && !onFullDayLeave && (
                              <div className="text-warning" style={{ fontSize: '0.7rem' }}>
                                Partial leave
                              </div>
                            )}
                          </td>
                          <td className="text-secondary text-nowrap">
                            <div>In: {formatTimeOnly(record?.checkInAt)}</div>
                            <div>Out: {formatTimeOnly(record?.checkOutAt)}</div>
                          </td>
                          <td className="text-secondary">
                            {record?.markedBy?.name || '—'}
                            {record?.notes && (
                              <div className="text-secondary fst-italic" style={{ fontSize: '0.7rem' }}>
                                “{record.notes}”
                              </div>
                            )}
                          </td>
                          <td className="qp-no-print" style={{ minWidth: '150px' }}>
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              maxLength={120}
                              placeholder="Late / sick note..."
                              value={noteByStaff[staff._id] || ''}
                              disabled={Boolean(holiday)}
                              onChange={(e) =>
                                setNoteByStaff((p) => ({ ...p, [staff._id]: e.target.value }))
                              }
                            />
                          </td>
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
                                <span>Check In</span>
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
                                <button
                                  type="button"
                                  className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
                                  disabled={busyId === `checkout-${record._id}`}
                                  onClick={() => handleCheckOut(record._id)}
                                >
                                  <LogOut size={13} />
                                  <span>Check Out</span>
                                </button>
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
      )}

      <ConfirmModal
        open={bulkOpen}
        title="Check out all remaining staff?"
        message={`All ${counts.openShifts} staff member(s) currently checked in today (${today}) will be checked out now.`}
        confirmLabel="Yes, Check Out All"
        confirmVariant="primary"
        loading={bulking}
        onConfirm={handleBulkCheckOut}
        onCancel={() => setBulkOpen(false)}
      />
    </div>
  );
}
