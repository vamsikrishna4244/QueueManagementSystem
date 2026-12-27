import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Power,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import StatCard from '../../components/StatCard.jsx';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import { ActiveBadge } from '../../components/StatusBadge.jsx';
import {
  EmptyState,
  ErrorAlert,
  LoadingState,
  SuccessAlert,
} from '../../components/States.jsx';
import { formatDateTime, getTodayDateInput } from '../../utils/format.js';
import { downloadCsv } from '../../utils/csv.js';

export default function AdminCustomersPage() {
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [toggleTarget, setToggleTarget] = useState(null);
  const [toggling, setToggling] = useState(false);

  const loadCustomers = useCallback(async (q = search.trim(), st = statusFilter) => {
    setError('');
    try {
      const params = {};
      if (q) params.search = q;
      if (st) params.isActive = st;
      const { data } = await api.get('/admin/customers', { params });
      setCustomers(data.data.customers || []);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load customers.'));
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    loadCustomers('', statusFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const handleToggle = async () => {
    if (!toggleTarget) return;
    setToggling(true);
    setError('');
    try {
      const next = !toggleTarget.isActive;
      await api.patch(`/admin/customers/${toggleTarget._id}/status`, { isActive: next });
      setSuccess(`${toggleTarget.name} ${next ? 'activated' : 'deactivated'}.`);
      setToggleTarget(null);
      loadCustomers();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not update customer status.'));
    } finally {
      setToggling(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      `queuepilot-customers-${getTodayDateInput()}.csv`,
      ['Name', 'Email', 'Phone', 'Status', 'Joined', 'Total Bookings', 'Completed', 'Cancelled', 'Ratings Given', 'Last Visit'],
      customers.map((c) => [
        c.name,
        c.email,
        c.phone || '',
        c.isActive ? 'Active' : 'Inactive',
        c.createdAt ? c.createdAt.slice(0, 10) : '',
        c.stats.total,
        c.stats.completed,
        c.stats.cancelled,
        c.stats.ratingsGiven,
        c.stats.lastVisitDate || '',
      ])
    );
  };

  const activeCount = customers.filter((c) => c.isActive).length;
  const totalBookings = customers.reduce((s, c) => s + (c.stats?.total || 0), 0);
  const totalCompleted = customers.reduce((s, c) => s + (c.stats?.completed || 0), 0);
  const totalCancelled = customers.reduce((s, c) => s + (c.stats?.cancelled || 0), 0);

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">Customers Directory</h1>
          <p className="text-secondary small mb-0">
            Browse registered customers, lifetime bookings, cancellations, and account access.
          </p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={handleExportCsv}
            disabled={!customers.length}
          >
            <Download size={14} />
            <span>CSV</span>
          </button>
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={() => loadCustomers()}
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessAlert message={success} onDismiss={() => setSuccess('')} />

      <div className="row g-3 mb-4">
        <div className="col-6 col-xl-3">
          <StatCard
            label="Customers"
            value={customers.length}
            subtext={`${activeCount} active`}
            icon={Users}
            iconBg="#eef2ff"
            iconColor="#4f46e5"
          />
        </div>
        <div className="col-6 col-xl-3">
          <StatCard
            label="Total Bookings"
            value={totalBookings}
            subtext="All-time appointments"
            icon={UserCheck}
            iconBg="#eff6ff"
            iconColor="#2563eb"
          />
        </div>
        <div className="col-6 col-xl-3">
          <StatCard
            label="Completed Visits"
            value={totalCompleted}
            subtext="Served successfully"
            icon={CheckCircle2}
            iconBg="#dcfce7"
            iconColor="#15803d"
          />
        </div>
        <div className="col-6 col-xl-3">
          <StatCard
            label="Cancellations"
            value={totalCancelled}
            subtext="Cancelled by customer/admin"
            icon={XCircle}
            iconBg="#fee2e2"
            iconColor="#b91c1c"
          />
        </div>
      </div>

      {/* Filters */}
      <div className="qp-card p-3 mb-3 d-flex flex-wrap align-items-center gap-2">
        <form
          className="d-flex flex-wrap gap-2 flex-grow-1"
          onSubmit={(e) => {
            e.preventDefault();
            loadCustomers(search.trim(), statusFilter);
          }}
        >
          <div className="input-group input-group-sm" style={{ maxWidth: '300px' }}>
            <span className="input-group-text bg-white">
              <Search size={14} className="text-secondary" />
            </span>
            <input
              type="text"
              className="form-control"
              placeholder="Search name, email, phone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="form-select form-select-sm"
            style={{ width: '150px' }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="true">Active only</option>
            <option value="false">Inactive only</option>
          </select>
          <button type="submit" className="btn qp-btn-primary btn-sm">
            Search
          </button>
          {(search || statusFilter) && (
            <button
              type="button"
              className="btn btn-light border btn-sm"
              onClick={() => {
                setSearch('');
                setStatusFilter('');
                loadCustomers('', '');
              }}
            >
              Clear
            </button>
          )}
        </form>
      </div>

      {loading ? (
        <LoadingState message="Loading customers..." />
      ) : customers.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No customers match your filter"
          message="Try clearing your search or status filter."
        />
      ) : (
        <div className="qp-card overflow-hidden">
          <div className="table-responsive">
            <table className="table table-hover mb-0 small">
              <thead className="table-light">
                <tr>
                  <th>Customer</th>
                  <th>Phone</th>
                  <th>Joined</th>
                  <th>Bookings</th>
                  <th>Ratings</th>
                  <th>Last Visit</th>
                  <th>Status</th>
                  <th className="text-end">Action</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => (
                  <tr key={c._id}>
                    <td>
                      <div className="fw-semibold">{c.name}</div>
                      <div className="text-secondary" style={{ fontSize: '0.74rem' }}>
                        {c.email}
                      </div>
                    </td>
                    <td className="text-secondary">{c.phone || '—'}</td>
                    <td className="text-secondary text-nowrap">
                      {c.createdAt ? formatDateTime(c.createdAt).split(',')[0] : '—'}
                    </td>
                    <td>
                      <div className="d-flex flex-wrap gap-1" style={{ fontSize: '0.72rem' }}>
                        <span className="badge rounded-pill text-bg-light border text-dark">
                          {c.stats.total} total
                        </span>
                        <span className="badge rounded-pill qp-badge-completed">
                          {c.stats.completed} done
                        </span>
                        {c.stats.cancelled > 0 && (
                          <span className="badge rounded-pill qp-badge-cancelled">
                            {c.stats.cancelled} cancel
                          </span>
                        )}
                        {c.stats.activeCount > 0 && (
                          <span className="badge rounded-pill qp-badge-called">
                            Live: {c.stats.nextToken || c.stats.activeCount}
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      {c.stats.ratingsGiven > 0 ? (
                        <span className="fw-semibold text-warning-emphasis">
                          ★ {c.stats.ratingsGiven}
                        </span>
                      ) : (
                        <span className="text-secondary">—</span>
                      )}
                    </td>
                    <td className="text-secondary text-nowrap">
                      {c.stats.lastVisitDate || '—'}
                    </td>
                    <td>
                      <ActiveBadge isActive={c.isActive} />
                    </td>
                    <td className="text-end">
                      <button
                        type="button"
                        className={`btn btn-sm d-inline-flex align-items-center gap-1 ${
                          c.isActive ? 'btn-outline-danger' : 'btn-outline-success'
                        }`}
                        onClick={() => setToggleTarget(c)}
                      >
                        <Power size={13} />
                        <span>{c.isActive ? 'Deactivate' : 'Activate'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(toggleTarget)}
        title={`${toggleTarget?.isActive ? 'Deactivate' : 'Activate'} ${toggleTarget?.name}?`}
        message={
          toggleTarget?.isActive
            ? 'This customer will not be able to sign in or book new appointments until reactivated.'
            : 'This customer will regain access to book appointments.'
        }
        confirmLabel={toggleTarget?.isActive ? 'Deactivate' : 'Activate'}
        confirmVariant={toggleTarget?.isActive ? 'danger' : 'primary'}
        loading={toggling}
        onCancel={() => setToggleTarget(null)}
        onConfirm={handleToggle}
      />
    </div>
  );
}
