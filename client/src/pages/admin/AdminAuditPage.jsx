import { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import { EmptyState, ErrorAlert, LoadingState } from '../../components/States.jsx';
import { formatDateTime, getTodayDateInput } from '../../utils/format.js';
import { downloadCsv } from '../../utils/csv.js';

export default function AdminAuditPage() {
  const [logs, setLogs] = useState([]);
  const [availableActions, setAvailableActions] = useState([]);
  const [actionFilter, setActionFilter] = useState('');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/admin/audit-logs', {
        params: {
          page,
          limit: 25,
          ...(actionFilter ? { action: actionFilter } : {}),
          ...(appliedSearch ? { search: appliedSearch } : {}),
          ...(startDate ? { startDate } : {}),
          ...(endDate ? { endDate } : {}),
        },
      });
      setLogs(data.data.logs || []);
      setAvailableActions(data.data.availableActions || []);
      setPagination(data.data.pagination || { totalPages: 1, total: 0 });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load audit logs.'));
    } finally {
      setLoading(false);
    }
  }, [page, actionFilter, appliedSearch, startDate, endDate]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const handleExportCsv = () => {
    if (!logs.length) return;
    downloadCsv(
      `queuepilot-audit-page${page}-${getTodayDateInput()}.csv`,
      ['Time', 'Actor', 'Role', 'Action', 'Details'],
      logs.map((e) => [
        formatDateTime(e.createdAt),
        e.actorName,
        e.actorRole,
        e.action,
        e.summary,
      ])
    );
  };

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">Audit Log</h1>
          <p className="text-secondary small mb-0">
            Trace every administrative, payroll, holiday, check-in, and queue override action.
          </p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={handleExportCsv}
            disabled={!logs.length}
          >
            <Download size={14} />
            <span>CSV</span>
          </button>
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={loadLogs}
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="qp-card p-3 mb-3">
        <form
          className="d-flex flex-wrap align-items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setAppliedSearch(search.trim());
          }}
        >
          <div className="input-group input-group-sm" style={{ maxWidth: '240px' }}>
            <span className="input-group-text bg-white">
              <Search size={13} className="text-secondary" />
            </span>
            <input
              type="text"
              className="form-control"
              placeholder="Search actor or details..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="form-select form-select-sm"
            style={{ width: '210px' }}
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All actions ({availableActions.length})</option>
            {availableActions.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>
          <input
            type="date"
            className="form-control form-control-sm"
            style={{ width: '145px' }}
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            title="From date"
          />
          <span className="small text-secondary">to</span>
          <input
            type="date"
            className="form-control form-control-sm"
            style={{ width: '145px' }}
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
            title="To date"
          />
          <button type="submit" className="btn qp-btn-primary btn-sm">
            Apply
          </button>
          {(actionFilter || appliedSearch || startDate || endDate) && (
            <button
              type="button"
              className="btn btn-light border btn-sm"
              onClick={() => {
                setActionFilter('');
                setSearch('');
                setAppliedSearch('');
                setStartDate('');
                setEndDate('');
                setPage(1);
              }}
            >
              Clear
            </button>
          )}
        </form>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />

      {loading ? (
        <LoadingState message="Loading activity log..." />
      ) : logs.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No matching audit entries"
          message="Try clearing filters or perform an administrative action."
        />
      ) : (
        <div className="qp-card overflow-hidden">
          <div className="table-responsive">
            <table className="table table-hover mb-0 small">
              <thead className="table-light">
                <tr>
                  <th>Time</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((entry) => (
                  <tr key={entry._id}>
                    <td className="text-secondary text-nowrap">
                      {formatDateTime(entry.createdAt)}
                    </td>
                    <td>
                      <div className="fw-semibold">{entry.actorName}</div>
                      <div className="text-secondary text-capitalize" style={{ fontSize: '0.72rem' }}>
                        {entry.actorRole}
                      </div>
                    </td>
                    <td>
                      <span className="badge rounded-pill text-bg-light border text-dark">
                        {entry.action}
                      </span>
                    </td>
                    <td>{entry.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pagination.totalPages > 1 && (
            <div className="d-flex align-items-center justify-content-between px-3 py-2 border-top bg-light small">
              <span className="text-secondary">
                Page {page} of {pagination.totalPages} ({pagination.total} entries)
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
        </div>
      )}
    </div>
  );
}
