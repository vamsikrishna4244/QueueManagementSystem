import { useCallback, useEffect, useState } from 'react';
import {
  CalendarCheck2,
  CalendarHeart,
  CalendarOff,
  Download,
  Plus,
  XCircle,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import StatCard from '../../components/StatCard.jsx';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import HolidayCalendar from '../../components/HolidayCalendar.jsx';
import {
  EmptyState,
  ErrorAlert,
  LoadingState,
  SuccessAlert,
} from '../../components/States.jsx';
import { formatDateTime, getTodayDateInput } from '../../utils/format.js';
import { downloadCsv } from '../../utils/csv.js';

export default function StaffLeavePage() {
  const [leaves, setLeaves] = useState([]);
  const [quota, setQuota] = useState({ year: '', totalLeaves: 20, usedLeaves: 0, remainingLeaves: 20 });
  const [holidays, setHolidays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [form, setForm] = useState({
    date: getTodayDateInput(),
    isFullDay: true,
    startTime: '14:00',
    endTime: '17:00',
    reason: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const [leaveYear, setLeaveYear] = useState(() => getTodayDateInput().slice(0, 4));
  const [leaveFilterStart, setLeaveFilterStart] = useState('');
  const [leaveFilterEnd, setLeaveFilterEnd] = useState('');

  const loadLeaves = useCallback(async () => {
    setError('');
    try {
      const { data } = await api.get('/leaves/my', { params: { year: leaveYear } });
      setLeaves(data.data.leaves || []);
      setQuota(data.data.quota || { year: leaveYear, totalLeaves: 20, usedLeaves: 0, remainingLeaves: 20 });
      setHolidays(data.data.holidays || []);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load leaves.'));
    } finally {
      setLoading(false);
    }
  }, [leaveYear]);

  useEffect(() => {
    loadLeaves();
  }, [loadLeaves]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!form.isFullDay && (!form.startTime || !form.endTime || form.endTime <= form.startTime)) {
      setError('End time must be after start time for partial-day leave.');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post('/leaves', {
        date: form.date,
        isFullDay: form.isFullDay,
        startTime: form.isFullDay ? '' : form.startTime,
        endTime: form.isFullDay ? '' : form.endTime,
        reason: form.reason.trim(),
      });
      setSuccess(data.message || 'Leave applied.');
      setForm((p) => ({ ...p, reason: '' }));
      loadLeaves();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to apply for leave.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelLeave = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    setError('');
    try {
      await api.patch(`/leaves/${cancelTarget._id}/cancel`);
      setSuccess(`Cancelled leave on ${cancelTarget.date}.`);
      setCancelTarget(null);
      loadLeaves();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not cancel leave.'));
    } finally {
      setCancelling(false);
    }
  };

  const filteredLeaves = leaves.filter((lv) => {
    if (leaveFilterStart && lv.date < leaveFilterStart) return false;
    if (leaveFilterEnd && lv.date > leaveFilterEnd) return false;
    return true;
  });

  const handleExportCsv = () => {
    const header = ['Leave Date', 'Type', 'Time Window', 'Reason', 'Status', 'Applied On'];
    const rows = filteredLeaves.map((lv) => [
      lv.date,
      lv.isFullDay ? 'Full Day' : 'Partial Day',
      lv.windowLabel,
      lv.reason || '',
      lv.status,
      formatDateTime(lv.createdAt),
    ]);
    const suffix =
      leaveFilterStart || leaveFilterEnd
        ? `${leaveFilterStart || 'start'}-to-${leaveFilterEnd || 'end'}`
        : quota.year || 'all';
    downloadCsv(`queuepilot-my-leaves-${suffix}.csv`, header, rows);
  };

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">My Leave Schedule & Holidays</h1>
          <p className="text-secondary small mb-0">
            Track your leave balance, public holidays, and apply for full-day or specific-time leave.
          </p>
        </div>
        <div className="d-flex flex-wrap align-items-center gap-2">
          <select
            className="form-select form-select-sm"
            style={{ width: '98px' }}
            value={leaveYear}
            onChange={(e) => setLeaveYear(e.target.value)}
            title="Select leave quota year"
          >
            <option value="2026">2026</option>
            <option value="2027">2027</option>
            <option value="2028">2028</option>
          </select>
          <input
            type="date"
            className="form-control form-control-sm"
            style={{ width: '145px' }}
            value={leaveFilterStart}
            onChange={(e) => setLeaveFilterStart(e.target.value)}
            title="Filter start date"
          />
          <span className="small text-secondary">to</span>
          <input
            type="date"
            className="form-control form-control-sm"
            style={{ width: '145px' }}
            value={leaveFilterEnd}
            onChange={(e) => setLeaveFilterEnd(e.target.value)}
            title="Filter end date"
          />
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={handleExportCsv}
            disabled={filteredLeaves.length === 0}
          >
            <Download size={14} />
            <span>Download CSV</span>
          </button>
        </div>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessAlert message={success} onDismiss={() => setSuccess('')} />

      {/* Leave Balance & Holidays KPIs */}
      <div className="row g-3 mb-4">
        <div className="col-sm-6 col-xl-3">
          <StatCard
            label={`Total Leaves (${quota.year || 'Year'})`}
            value={quota.totalLeaves}
            subtext="Annual allowance"
            icon={CalendarCheck2}
            iconBg="#eef2ff"
            iconColor="#4f46e5"
          />
        </div>
        <div className="col-sm-6 col-xl-3">
          <StatCard
            label="Leaves Taken"
            value={quota.usedLeaves}
            subtext="Full = 1, Partial = 0.5"
            icon={CalendarOff}
            iconBg="#fef3c7"
            iconColor="#b45309"
          />
        </div>
        <div className="col-sm-6 col-xl-3">
          <StatCard
            label="Remaining Leaves"
            value={quota.remainingLeaves}
            subtext="Available this year"
            icon={CalendarCheck2}
            iconBg="#dcfce7"
            iconColor="#15803d"
          />
        </div>
        <div className="col-sm-6 col-xl-3">
          <StatCard
            label="Public Holidays"
            value={holidays.length}
            subtext={`Scheduled in ${quota.year || '2026'}`}
            icon={CalendarHeart}
            iconBg="#eff6ff"
            iconColor="#2563eb"
          />
        </div>
      </div>

      {/* Apply Form */}
      <div className="qp-card p-4 mb-4">
        <h2 className="h6 fw-bold mb-3 d-flex align-items-center gap-2">
          <Plus size={17} className="text-primary" />
          <span>Apply for Leave</span>
        </h2>

        <form onSubmit={handleSubmit}>
          <div className="row g-3 align-items-end">
            <div className="col-md-3">
              <label htmlFor="leave-date" className="form-label small fw-semibold">
                Date
              </label>
              <input
                id="leave-date"
                type="date"
                className="form-control form-control-sm"
                min={getTodayDateInput()}
                value={form.date}
                onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                required
              />
            </div>

            <div className="col-md-3">
              <label htmlFor="leave-type" className="form-label small fw-semibold">
                Leave Type
              </label>
              <select
                id="leave-type"
                className="form-select form-select-sm"
                value={form.isFullDay ? 'full' : 'partial'}
                onChange={(e) =>
                  setForm((p) => ({ ...p, isFullDay: e.target.value === 'full' }))
                }
              >
                <option value="full">Full Day (1.0)</option>
                <option value="partial">Specific Time Range (0.5)</option>
              </select>
            </div>

            {!form.isFullDay && (
              <>
                <div className="col-6 col-md-2">
                  <label htmlFor="leave-start" className="form-label small fw-semibold">
                    From
                  </label>
                  <input
                    id="leave-start"
                    type="time"
                    className="form-control form-control-sm"
                    value={form.startTime}
                    onChange={(e) => setForm((p) => ({ ...p, startTime: e.target.value }))}
                    required
                  />
                </div>
                <div className="col-6 col-md-2">
                  <label htmlFor="leave-end" className="form-label small fw-semibold">
                    To
                  </label>
                  <input
                    id="leave-end"
                    type="time"
                    className="form-control form-control-sm"
                    value={form.endTime}
                    onChange={(e) => setForm((p) => ({ ...p, endTime: e.target.value }))}
                    required
                  />
                </div>
              </>
            )}

            <div className={form.isFullDay ? 'col-md-4' : 'col-md-8'}>
              <label htmlFor="leave-reason" className="form-label small fw-semibold">
                Reason <span className="text-secondary fw-normal">(optional)</span>
              </label>
              <input
                id="leave-reason"
                type="text"
                className="form-control form-control-sm"
                maxLength={200}
                placeholder="e.g. Personal errand, medical appointment..."
                value={form.reason}
                onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
              />
            </div>

            <div className={form.isFullDay ? 'col-md-2' : 'col-md-4'}>
              <button
                type="submit"
                className="btn qp-btn-primary btn-sm w-100"
                disabled={submitting}
              >
                {submitting ? 'Applying...' : 'Apply Leave'}
              </button>
            </div>
          </div>

          {(form.isFullDay ? 1 : 0.5) > quota.remainingLeaves && (
            <div className="alert alert-warning py-2 px-3 small mb-0 mt-3">
              <strong>Over-quota notice:</strong> You have{' '}
              <strong>{quota.remainingLeaves}</strong> paid leave day(s) remaining for{' '}
              {quota.year || 'this year'}. Applying this{' '}
              <strong>{form.isFullDay ? '1.0' : '0.5'}</strong> day leave will exceed your annual
              allowance and may be counted as unpaid leave.
            </div>
          )}
        </form>
      </div>

      {/* Leave History Table */}
      <h2 className="h6 fw-bold mb-3">Your Leave History</h2>
      {loading ? (
        <LoadingState message="Loading leave history..." />
      ) : leaves.length === 0 ? (
        <EmptyState
          icon={CalendarOff}
          title="No leaves scheduled"
          message="You are marked available for all assigned services."
        />
      ) : (
        <div className="qp-card overflow-hidden mb-4">
          <div className="table-responsive">
            <table className="table table-hover mb-0 small">
              <thead className="table-light">
                <tr>
                  <th>Leave Date</th>
                  <th>Time Window</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th>Applied On</th>
                  <th className="text-end">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredLeaves.map((lv) => (
                  <tr key={lv._id}>
                    <td className="fw-semibold">{lv.date}</td>
                    <td>{lv.windowLabel}</td>
                    <td className="text-secondary">{lv.reason || '—'}</td>
                    <td>
                      <span
                        className={`badge rounded-pill px-2 py-1 ${
                          lv.status === 'Active' ? 'qp-badge-waiting' : 'qp-badge-skipped'
                        }`}
                      >
                        {lv.status === 'Active' ? 'On Leave' : 'Cancelled'}
                      </span>
                    </td>
                    <td className="text-secondary">{formatDateTime(lv.createdAt)}</td>
                    <td className="text-end">
                      {lv.status === 'Active' && lv.date >= getTodayDateInput() ? (
                        <button
                          type="button"
                          className="btn btn-outline-danger btn-sm d-inline-flex align-items-center gap-1"
                          onClick={() => setCancelTarget(lv)}
                        >
                          <XCircle size={13} />
                          <span>Cancel</span>
                        </button>
                      ) : (
                        <span className="text-secondary small">
                          {lv.status === 'Active' ? 'Past' : '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Organization Holidays Calendar */}
      <h2 className="h6 fw-bold mb-3 d-flex align-items-center gap-2">
        <CalendarHeart size={17} className="text-primary" />
        <span>Organization Holidays Calendar</span>
      </h2>
      <HolidayCalendar holidays={holidays} />

      <ConfirmModal
        open={Boolean(cancelTarget)}
        title="Cancel this leave?"
        message={
          cancelTarget
            ? `Your leave on ${cancelTarget.date} (${cancelTarget.windowLabel}) will be cancelled and slots will reopen for booking.`
            : ''
        }
        confirmLabel="Yes, cancel leave"
        confirmVariant="danger"
        loading={cancelling}
        onConfirm={handleCancelLeave}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
