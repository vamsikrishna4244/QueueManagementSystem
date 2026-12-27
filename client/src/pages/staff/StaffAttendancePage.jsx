import { useCallback, useEffect, useState } from 'react';
import {
  CalendarCheck,
  CalendarHeart,
  CalendarOff,
  CalendarX,
  Clock,
  Download,
  Printer,
  ShieldAlert,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import StatCard from '../../components/StatCard.jsx';
import DeskCheckInCard from '../../components/DeskCheckInCard.jsx';
import { EmptyState, ErrorAlert, LoadingState } from '../../components/States.jsx';
import { formatTimeOnly, getTodayDateInput } from '../../utils/format.js';
import { downloadCsv } from '../../utils/csv.js';

const STATUS_BADGE_MAP = {
  Present: 'qp-badge-completed',
  Absent: 'qp-badge-cancelled',
  'On Leave': 'qp-badge-waiting',
  'Partial Leave': 'qp-badge-waiting',
  Holiday: 'qp-badge-called',
  'Pending Reception': 'qp-badge-skipped',
};

const getDaysAgoInput = (daysAgo) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
};

export default function StaffAttendancePage() {
  const { user } = useAuth();
  const [mode, setMode] = useState('month');
  const [month, setMonth] = useState(() => getTodayDateInput().slice(0, 7));
  const [startDate, setStartDate] = useState(() => getDaysAgoInput(6));
  const [endDate, setEndDate] = useState(() => getTodayDateInput());
  const [appliedRange, setAppliedRange] = useState({
    startDate: getDaysAgoInput(6),
    endDate: getTodayDateInput(),
  });

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params =
        mode === 'custom'
          ? { startDate: appliedRange.startDate, endDate: appliedRange.endDate }
          : { month };
      const res = await api.get('/attendance/my', { params });
      setData(res.data.data);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load attendance.'));
    } finally {
      setLoading(false);
    }
  }, [mode, month, appliedRange]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  const handleApplyCustom = (e) => {
    e.preventDefault();
    if (!startDate || !endDate || startDate > endDate) {
      setError('Start date cannot be after end date.');
      return;
    }
    setAppliedRange({ startDate, endDate });
  };

  const handleExportCsv = () => {
    const header = ['Date', 'Status', 'Check In', 'Check Out', 'Total Hours', 'Notes'];
    const rows = (data?.records || []).map((r) => [
      r.date,
      r.status,
      r.checkInAt ? formatTimeOnly(r.checkInAt) : '',
      r.checkOutAt ? formatTimeOnly(r.checkOutAt) : '',
      r.totalHours || 0,
      r.note || '',
    ]);
    const suffix = mode === 'custom' ? `${appliedRange.startDate}-to-${appliedRange.endDate}` : month;
    downloadCsv(`queuepilot-attendance-${suffix}.csv`, header, rows);
  };

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">My Attendance</h1>
          <p className="text-secondary small mb-0">
            View and download your Present, Absent, Leave, and Holiday attendance record.
          </p>
        </div>
        <div className="d-flex flex-wrap align-items-center gap-2">
          <select
            className="form-select form-select-sm"
            style={{ width: '140px' }}
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            <option value="month">Monthly</option>
            <option value="custom">Custom range</option>
          </select>
          <div className="btn-group btn-group-sm qp-no-print" role="group">
            <button
              type="button"
              className="btn btn-light border"
              onClick={() => {
                setMode('month');
                setMonth(getTodayDateInput().slice(0, 7));
              }}
            >
              This Month
            </button>
            <button
              type="button"
              className="btn btn-light border"
              onClick={() => {
                const s = getDaysAgoInput(29);
                const e = getTodayDateInput();
                setMode('custom');
                setStartDate(s);
                setEndDate(e);
                setAppliedRange({ startDate: s, endDate: e });
              }}
            >
              Last 30d
            </button>
            <button
              type="button"
              className="btn btn-light border"
              onClick={() => {
                setMode('custom');
                setStartDate('2026-01-01');
                setEndDate('2026-12-31');
                setAppliedRange({ startDate: '2026-01-01', endDate: '2026-12-31' });
              }}
            >
              Full Year 2026
            </button>
          </div>
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1 qp-no-print"
            onClick={() => window.print()}
          >
            <Printer size={14} />
            <span>Print</span>
          </button>

          {mode === 'month' ? (
            <input
              type="month"
              className="form-control form-control-sm"
              style={{ width: '155px' }}
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
          ) : (
            <form onSubmit={handleApplyCustom} className="d-flex align-items-center gap-2">
              <input
                type="date"
                className="form-control form-control-sm"
                style={{ width: '145px' }}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
              />
              <span className="small text-secondary">to</span>
              <input
                type="date"
                className="form-control form-control-sm"
                style={{ width: '145px' }}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
              />
              <button type="submit" className="btn qp-btn-primary btn-sm">
                Apply
              </button>
            </form>
          )}

          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={handleExportCsv}
            disabled={!data?.records?.length}
          >
            <Download size={14} />
            <span>Download CSV</span>
          </button>
        </div>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />

      {/* Clear policy banner — no self check-in */}
      <div className="alert alert-info py-2 px-3 small d-flex align-items-center gap-2 mb-4">
        <ShieldAlert size={16} className="flex-shrink-0" />
        <span>
          <strong>Read-only view:</strong> Staff cannot self check-in. Attendance is recorded strictly by{' '}
          <strong>Reception / Front Desk (Admin)</strong>, and holidays are locked automatically.
        </span>
      </div>

      {user?.role === 'receptionist' && <DeskCheckInCard onApproved={loadAttendance} />}

      {data?.todayHoliday && (
        <div className="alert alert-warning py-2 px-3 small d-flex align-items-center gap-2 mb-4">
          <CalendarHeart size={16} className="flex-shrink-0" />
          <span>
            Today ({data.today}) is a holiday: <strong>{data.todayHoliday.name}</strong> ({data.todayHoliday.type}).
          </span>
        </div>
      )}

      {loading ? (
        <LoadingState message="Loading attendance records..." />
      ) : (
        <>
          <div className="row g-3 mb-4">
            <div className="col-6 col-xl-3">
              <StatCard
                label="Present Days"
                value={data?.summary?.presentDays ?? 0}
                icon={CalendarCheck}
                iconBg="#dcfce7"
                iconColor="#15803d"
              />
            </div>
            <div className="col-6 col-xl-3">
              <StatCard
                label="Absent Days"
                value={data?.summary?.absentDays ?? 0}
                icon={CalendarX}
                iconBg="#fee2e2"
                iconColor="#b91c1c"
              />
            </div>
            <div className="col-6 col-xl-3">
              <StatCard
                label="Leave Days"
                value={data?.summary?.leaveDays ?? 0}
                icon={CalendarOff}
                iconBg="#fef3c7"
                iconColor="#b45309"
              />
            </div>
            <div className="col-6 col-xl-3">
              <StatCard
                label="Hours Logged"
                value={`${data?.summary?.totalHours ?? 0}h`}
                subtext={`${data?.summary?.holidayDays ?? 0} holiday(s)`}
                icon={Clock}
                iconBg="#eff6ff"
                iconColor="#2563eb"
              />
            </div>
          </div>

          {!data?.records?.length ? (
            <EmptyState
              icon={CalendarHeart}
              title="No attendance entries in this range"
              message="Choose a different month or custom date range."
            />
          ) : (
            <div className="qp-card overflow-hidden">
              <div className="table-responsive">
                <table className="table table-hover mb-0 small">
                  <thead className="table-light">
                    <tr>
                      <th>Date</th>
                      <th>Status</th>
                      <th>Check In</th>
                      <th>Check Out</th>
                      <th>Hours</th>
                      <th>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.records.map((r) => (
                      <tr key={r.date}>
                        <td className="fw-semibold">{r.date}</td>
                        <td>
                          <span
                            className={`badge rounded-pill px-2 py-1 ${
                              STATUS_BADGE_MAP[r.status] || 'text-bg-light'
                            }`}
                          >
                            {r.status}
                          </span>
                          {r.missedCheckOut && (
                            <span
                              className="badge rounded-pill bg-warning-subtle text-warning-emphasis border border-warning-subtle ms-1"
                              title="Please ask Reception to correct your check-out time"
                            >
                              Missed Check-Out
                            </span>
                          )}
                        </td>
                        <td className="text-secondary">{formatTimeOnly(r.checkInAt)}</td>
                        <td className="text-secondary">{formatTimeOnly(r.checkOutAt)}</td>
                        <td>{r.totalHours ? `${r.totalHours}h` : '—'}</td>
                        <td className="text-secondary">{r.note || '—'}</td>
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
