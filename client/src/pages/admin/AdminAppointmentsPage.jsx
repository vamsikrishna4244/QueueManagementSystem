import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  LayoutGrid,
  List,
  Search,
  XCircle,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import StatCard from '../../components/StatCard.jsx';
import { StatusBadge } from '../../components/StatusBadge.jsx';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import {
  EmptyState,
  ErrorAlert,
  LoadingState,
  SuccessAlert,
} from '../../components/States.jsx';
import { formatSlotLabel, getTodayDateInput } from '../../utils/format.js';
import { downloadCsv } from '../../utils/csv.js';

const STATUSES = ['', 'Waiting', 'Called', 'Serving', 'Completed', 'Skipped', 'Cancelled'];

export default function AdminAppointmentsPage() {
  const [appointments, setAppointments] = useState([]);
  const [services, setServices] = useState([]);
  const [viewMode, setViewMode] = useState('date'); // 'date' | 'table'
  const [filters, setFilters] = useState({
    status: '',
    serviceId: '',
    startDate: '',
    endDate: '',
    search: '',
  });
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    api.get('/services').then(({ data }) => setServices(data.data.services || [])).catch(() => {});
  }, []);

  const loadAppointments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/appointments', {
        params: {
          page,
          limit: 50,
          ...(filters.status ? { status: filters.status } : {}),
          ...(filters.serviceId ? { serviceId: filters.serviceId } : {}),
          ...(filters.startDate ? { startDate: filters.startDate } : {}),
          ...(filters.endDate ? { endDate: filters.endDate } : {}),
          ...(filters.search ? { search: filters.search } : {}),
        },
      });
      setAppointments(data.data.appointments || []);
      setPagination(data.data.pagination || { totalPages: 1, total: 0 });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load appointments.'));
    } finally {
      setLoading(false);
    }
  }, [page, filters]);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  const applyPreset = (preset) => {
    const today = getTodayDateInput();
    if (preset === 'all') {
      setFilters((p) => ({ ...p, startDate: '', endDate: '' }));
    } else if (preset === 'today') {
      setFilters((p) => ({ ...p, startDate: today, endDate: today }));
    } else if (preset === 'dec2026') {
      setFilters((p) => ({ ...p, startDate: '2026-12-01', endDate: '2026-12-31' }));
    } else if (preset === 'jan2027') {
      setFilters((p) => ({ ...p, startDate: '2027-01-01', endDate: '2027-01-31' }));
    }
    setPage(1);
  };

  const summary = useMemo(
    () =>
      appointments.reduce(
        (acc, a) => {
          if (a.status === 'Waiting') acc.waiting += 1;
          else if (a.status === 'Called' || a.status === 'Serving') acc.ongoing += 1;
          else if (a.status === 'Completed') acc.completed += 1;
          else acc.other += 1;
          return acc;
        },
        { waiting: 0, ongoing: 0, completed: 0, other: 0 }
      ),
    [appointments]
  );

  const groupedByDate = useMemo(() => {
    const map = new Map();
    for (const appt of appointments) {
      const key = appt.appointmentDate;
      if (!map.has(key)) {
        map.set(key, { date: key, waiting: 0, completed: 0, ongoing: 0, items: [] });
      }
      const g = map.get(key);
      if (appt.status === 'Waiting') g.waiting += 1;
      else if (appt.status === 'Completed') g.completed += 1;
      else if (appt.status === 'Called' || appt.status === 'Serving') g.ongoing += 1;
      g.items.push(appt);
    }
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [appointments]);

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    setError('');
    try {
      const { data } = await api.patch(`/appointments/${cancelTarget._id}/cancel`, {
        cancelReason: cancelReason.trim() || 'Cancelled by administrator',
      });
      setSuccess(data.message || 'Appointment cancelled.');
      setCancelTarget(null);
      setCancelReason('');
      loadAppointments();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to cancel appointment.'));
    } finally {
      setCancelling(false);
    }
  };

  const handleExportCsv = () => {
    const header = ['Token', 'Customer', 'Email', 'Service', 'Staff', 'Date', 'Slot', 'Status'];
    const rows = appointments.map((a) => [
      a.tokenId?.displayCode || '',
      a.customerId?.name || '',
      a.customerId?.email || '',
      a.serviceId?.name || '',
      a.preferredStaffId?.name || '',
      a.appointmentDate,
      a.timeSlot || '',
      a.status,
    ]);
    downloadCsv(`queuepilot-appointments-page-${page}.csv`, header, rows);
  };

  const renderRow = (appt, showDate = true) => {
    const canCancel = ['Waiting', 'Called'].includes(appt.status);
    return (
      <tr key={appt._id}>
        <td>
          {appt.tokenId?.displayCode ? (
            <span className="qp-token-chip">{appt.tokenId.displayCode}</span>
          ) : (
            '—'
          )}
        </td>
        <td>
          <div className="fw-medium">{appt.customerId?.name || '—'}</div>
          <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
            {appt.customerId?.email || ''}
          </div>
        </td>
        <td>
          <div className="fw-medium">{appt.serviceId?.name || '—'}</div>
          <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
            {appt.preferredStaffId?.name ? `Staff: ${appt.preferredStaffId.name}` : 'Any staff'}
          </div>
        </td>
        <td className="text-nowrap">
          {showDate ? `${appt.appointmentDate} • ` : ''}
          {appt.timeSlot ? formatSlotLabel(appt.timeSlot) : '—'}
        </td>
        <td>
          <StatusBadge status={appt.status} />
        </td>
        <td className="text-end">
          {canCancel ? (
            <button
              type="button"
              className="btn btn-outline-danger btn-sm d-inline-flex align-items-center gap-1"
              onClick={() => {
                setCancelTarget(appt);
                setCancelReason('');
              }}
            >
              <XCircle size={14} />
              <span>Cancel</span>
            </button>
          ) : (
            <span className="text-secondary">—</span>
          )}
        </td>
      </tr>
    );
  };

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">All Appointments</h1>
          <p className="text-secondary small mb-0">
            Grouped by date for fast scanning, with instant presets and staff/status summaries.
          </p>
        </div>

        <div className="d-flex flex-wrap gap-2">
          <div className="btn-group btn-group-sm" role="group">
            <button
              type="button"
              className={`btn d-inline-flex align-items-center gap-1 ${viewMode === 'date' ? 'qp-btn-primary' : 'btn-light border'}`}
              onClick={() => setViewMode('date')}
            >
              <LayoutGrid size={13} />
              <span>By Date</span>
            </button>
            <button
              type="button"
              className={`btn d-inline-flex align-items-center gap-1 ${viewMode === 'table' ? 'qp-btn-primary' : 'btn-light border'}`}
              onClick={() => setViewMode('table')}
            >
              <List size={13} />
              <span>Table</span>
            </button>
          </div>
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={handleExportCsv}
            disabled={appointments.length === 0}
          >
            <Download size={14} />
            <span>CSV</span>
          </button>
        </div>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessAlert message={success} onDismiss={() => setSuccess('')} />

      {/* Summary KPIs for current view */}
      <div className="row g-3 mb-4">
        <div className="col-6 col-xl-3">
          <StatCard
            label="Matching Total"
            value={pagination.total}
            subtext={`Showing ${appointments.length} on page ${page}`}
            icon={CalendarDays}
            iconBg="#eef2ff"
            iconColor="#4f46e5"
          />
        </div>
        <div className="col-6 col-xl-3">
          <StatCard
            label="Upcoming (Waiting)"
            value={summary.waiting}
            subtext="On current page"
            icon={Clock}
            iconBg="#fef3c7"
            iconColor="#b45309"
          />
        </div>
        <div className="col-6 col-xl-3">
          <StatCard
            label="Ongoing (Called/Serving)"
            value={summary.ongoing}
            subtext="On current page"
            icon={Activity}
            iconBg="#eff6ff"
            iconColor="#2563eb"
          />
        </div>
        <div className="col-6 col-xl-3">
          <StatCard
            label="Completed"
            value={summary.completed}
            subtext={`${summary.other} skipped/cancelled`}
            icon={CheckCircle2}
            iconBg="#dcfce7"
            iconColor="#15803d"
          />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="qp-card p-3 mb-3">
        <div className="d-flex flex-wrap align-items-center gap-2">
          <form
            className="d-flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              setFilters((p) => ({ ...p, search: searchInput.trim() }));
              setPage(1);
            }}
          >
            <div className="input-group input-group-sm" style={{ width: '205px' }}>
              <span className="input-group-text bg-white">
                <Search size={14} className="text-secondary" />
              </span>
              <input
                type="text"
                className="form-control"
                placeholder="Name, email, or token..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-light border btn-sm">
              Go
            </button>
          </form>

          <select
            className="form-select form-select-sm"
            style={{ width: '165px' }}
            value={filters.serviceId}
            onChange={(e) => {
              setFilters((p) => ({ ...p, serviceId: e.target.value }));
              setPage(1);
            }}
          >
            <option value="">All services</option>
            {services.map((s) => (
              <option key={s._id} value={s._id}>{s.name}</option>
            ))}
          </select>

          <select
            className="form-select form-select-sm"
            style={{ width: '140px' }}
            value={filters.status}
            onChange={(e) => {
              setFilters((p) => ({ ...p, status: e.target.value }));
              setPage(1);
            }}
          >
            {STATUSES.map((s) => (
              <option key={s || 'all'} value={s}>{s || 'All statuses'}</option>
            ))}
          </select>

          <input
            type="date"
            className="form-control form-control-sm"
            style={{ width: '145px' }}
            value={filters.startDate}
            onChange={(e) => {
              setFilters((p) => ({ ...p, startDate: e.target.value }));
              setPage(1);
            }}
            title="Start date"
          />
          <span className="small text-secondary">to</span>
          <input
            type="date"
            className="form-control form-control-sm"
            style={{ width: '145px' }}
            value={filters.endDate}
            onChange={(e) => {
              setFilters((p) => ({ ...p, endDate: e.target.value }));
              setPage(1);
            }}
            title="End date"
          />

          <div className="btn-group btn-group-sm ms-xl-auto">
            <button type="button" className="btn btn-light border" onClick={() => applyPreset('all')}>All</button>
            <button type="button" className="btn btn-light border" onClick={() => applyPreset('today')}>Today</button>
            <button type="button" className="btn btn-light border" onClick={() => applyPreset('dec2026')}>Dec 2026</button>
            <button type="button" className="btn btn-light border" onClick={() => applyPreset('jan2027')}>Jan 2027</button>
          </div>
        </div>
      </div>

      {loading ? (
        <LoadingState message="Loading appointments..." />
      ) : appointments.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No appointments match these filters"
          message="Try adjusting your date range or status filter."
        />
      ) : viewMode === 'table' ? (
        <div className="qp-card overflow-hidden">
          <div className="table-responsive">
            <table className="table table-hover mb-0 small">
              <thead className="table-light">
                <tr>
                  <th>Token</th>
                  <th>Customer</th>
                  <th>Service & Staff</th>
                  <th>Date & Slot</th>
                  <th>Status</th>
                  <th className="text-end">Action</th>
                </tr>
              </thead>
              <tbody>{appointments.map((a) => renderRow(a, true))}</tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="d-flex flex-column gap-3">
          {groupedByDate.map((group) => (
            <div key={group.date} className="qp-card overflow-hidden">
              <div className="px-3 py-2 bg-light border-bottom d-flex flex-wrap align-items-center justify-content-between gap-2">
                <div className="fw-bold d-flex align-items-center gap-2">
                  <CalendarDays size={15} className="text-primary" />
                  <span>{group.date}</span>
                  {group.date === getTodayDateInput() && (
                    <span className="badge rounded-pill qp-badge-called">Today</span>
                  )}
                </div>
                <div className="d-flex flex-wrap gap-2 small">
                  <span className="badge rounded-pill text-bg-light border text-dark">
                    {group.items.length} total
                  </span>
                  {group.waiting > 0 && (
                    <span className="badge rounded-pill qp-badge-waiting">
                      {group.waiting} waiting
                    </span>
                  )}
                  {group.ongoing > 0 && (
                    <span className="badge rounded-pill qp-badge-called">
                      {group.ongoing} ongoing
                    </span>
                  )}
                  {group.completed > 0 && (
                    <span className="badge rounded-pill qp-badge-completed">
                      {group.completed} completed
                    </span>
                  )}
                </div>
              </div>
              <div className="table-responsive">
                <table className="table table-hover mb-0 small">
                  <thead className="table-light">
                    <tr>
                      <th>Token</th>
                      <th>Customer</th>
                      <th>Service & Staff</th>
                      <th>Time Slot</th>
                      <th>Status</th>
                      <th className="text-end">Action</th>
                    </tr>
                  </thead>
                  <tbody>{group.items.map((a) => renderRow(a, false))}</tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {pagination.totalPages > 1 && (
        <div className="qp-card mt-3 px-3 py-2 d-flex align-items-center justify-content-between small bg-light">
          <span className="text-secondary">
            Page {page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <div className="d-flex gap-2">
            <button
              type="button"
              className="btn btn-sm btn-light border"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              className="btn btn-sm btn-light border"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(cancelTarget)}
        title="Cancel appointment (Admin)?"
        message={
          cancelTarget
            ? `Token ${cancelTarget.tokenId?.displayCode || ''} for ${cancelTarget.customerId?.name || ''} will be cancelled.`
            : ''
        }
        confirmLabel="Cancel Appointment"
        confirmVariant="danger"
        loading={cancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTarget(null)}
      >
        <input
          type="text"
          className="form-control form-control-sm"
          maxLength={200}
          placeholder="Optional reason..."
          value={cancelReason}
          onChange={(e) => setCancelReason(e.target.value)}
        />
      </ConfirmModal>
    </div>
  );
}
