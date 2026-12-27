import { useCallback, useEffect, useState } from 'react';
import { Download, History, RotateCcw, Search, Star } from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import { StatusBadge } from '../../components/StatusBadge.jsx';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import {
  EmptyState,
  ErrorAlert,
  LoadingState,
  SuccessAlert,
} from '../../components/States.jsx';
import { formatMinutes, formatTimeOnly, getTodayDateInput } from '../../utils/format.js';
import { downloadCsv } from '../../utils/csv.js';

const getDurationMinutes = (item) => {
  if (!item.servingAt || !item.completedAt) return null;
  const diff = (new Date(item.completedAt) - new Date(item.servingAt)) / 60000;
  return diff >= 0 ? Math.round(diff) : null;
};

export default function StaffHistoryPage() {
  const [services, setServices] = useState([]);
  const [serviceId, setServiceId] = useState('');
  const [queueDate, setQueueDate] = useState(getTodayDateInput());
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [recallTarget, setRecallTarget] = useState(null);
  const [recalling, setRecalling] = useState(false);

  const [reportPeriod, setReportPeriod] = useState('monthly');
  const [reportMonth, setReportMonth] = useState(() => getTodayDateInput().slice(0, 7));
  const [reportStart, setReportStart] = useState(() => getTodayDateInput());
  const [reportEnd, setReportEnd] = useState(() => getTodayDateInput());
  const [downloadingReport, setDownloadingReport] = useState(false);

  const handleDownloadPeriodReport = async () => {
    setError('');
    setSuccess('');
    if (reportPeriod === 'custom' && (!reportStart || !reportEnd || reportStart > reportEnd)) {
      setError('Start date cannot be after end date for custom report.');
      return;
    }
    setDownloadingReport(true);
    try {
      const { data } = await api.get('/queue/staff/report', {
        params:
          reportPeriod === 'weekly'
            ? { period: 'weekly', endDate: queueDate }
            : reportPeriod === 'custom'
              ? { period: 'custom', startDate: reportStart, endDate: reportEnd }
              : { period: 'monthly', month: reportMonth },
      });
      const { rows, startDate, endDate, summary } = data.data;
      const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
      const header = [
        'Date',
        'Token',
        'Service',
        'Customer',
        'Contact',
        'Counter No',
        'Status',
        'Called Time',
        'Serving Start',
        'Finished Time',
        'Duration (min)',
        'Rating',
      ];
      const csvRows = rows.map((r) => [
        r.queueDate,
        r.displayCode,
        r.serviceName,
        r.customerName,
        r.customerContact,
        r.counterLabel,
        r.status,
        r.calledAt ? formatTimeOnly(r.calledAt) : '',
        r.servingAt ? formatTimeOnly(r.servingAt) : '',
        r.finishedAt ? formatTimeOnly(r.finishedAt) : '',
        r.durationMinutes ?? '',
        r.rating ?? '',
      ]);
      downloadCsv(`queuepilot-${reportPeriod}-report-${startDate}-to-${endDate}.csv`, header, csvRows);
      setSuccess(
        `Downloaded ${reportPeriod} report (${summary.totalHandled} customer(s) handled from ${startDate} to ${endDate}).`
      );
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to download report.'));
    } finally {
      setDownloadingReport(false);
    }
  };

  useEffect(() => {
    const loadServices = async () => {
      try {
        const { data } = await api.get('/queue/staff/services');
        const list = data.data.services || [];
        setServices(list);
        if (list.length > 0) setServiceId(list[0]._id);
        else setLoading(false);
      } catch (err) {
        setError(getApiErrorMessage(err, 'Failed to load services.'));
        setLoading(false);
      }
    };
    loadServices();
  }, []);

  const loadHistory = useCallback(async () => {
    if (!serviceId) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get(`/queue/staff/${serviceId}`, {
        params: { date: queueDate },
      });
      setHistory(data.data.history || []);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load history.'));
    } finally {
      setLoading(false);
    }
  }, [serviceId, queueDate]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleRecall = async () => {
    if (!recallTarget) return;
    setRecalling(true);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.patch(`/queue/tokens/${recallTarget._id}/recall`);
      setSuccess(data.message || 'Token recalled to Waiting queue.');
      setRecallTarget(null);
      loadHistory();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not recall token.'));
    } finally {
      setRecalling(false);
    }
  };

  const filtered = history.filter((item) => {
    if (statusFilter && item.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const matchCode = item.displayCode?.toLowerCase().includes(q);
      const matchName = item.customerId?.name?.toLowerCase().includes(q);
      if (!matchCode && !matchName) return false;
    }
    return true;
  });

  const handleExportCsv = () => {
    const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const header = ['Token', 'Customer', 'Status', 'Duration (min)', 'Rating', 'Called', 'Finished', 'Handled By'];
    const rows = filtered.map((item) => [
      item.displayCode,
      item.customerId?.name || '',
      item.status,
      getDurationMinutes(item) ?? '',
      item.appointmentId?.rating ?? '',
      item.calledAt || '',
      item.completedAt || item.skippedAt || '',
      item.handledBy?.name || '',
    ]);
    downloadCsv(`queuepilot-staff-history-${queueDate}.csv`, header, rows);
  };

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">Completed & Skipped Tokens</h1>
          <p className="text-secondary small mb-0">
            Review finished tokens, durations, ratings, or recall a skipped customer.
          </p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <div className="input-group input-group-sm" style={{ width: '175px' }}>
            <span className="input-group-text bg-white">
              <Search size={13} className="text-secondary" />
            </span>
            <input
              type="text"
              className="form-control"
              placeholder="Token or name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="form-select form-select-sm"
            style={{ width: '130px' }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All</option>
            <option value="Completed">Completed</option>
            <option value="Skipped">Skipped</option>
          </select>
          <select
            className="form-select form-select-sm"
            style={{ width: '190px' }}
            value={serviceId}
            onChange={(e) => setServiceId(e.target.value)}
            disabled={services.length === 0}
          >
            {services.map((s) => (
              <option key={s._id} value={s._id}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
          <input
            type="date"
            className="form-control form-control-sm"
            style={{ width: '150px' }}
            value={queueDate}
            onChange={(e) => setQueueDate(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
          >
            <Download size={14} />
            <span>CSV</span>
          </button>
        </div>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessAlert message={success} onDismiss={() => setSuccess('')} />

      {/* Weekly / Monthly Handled Customers Report Download */}
      <div className="qp-card p-3 p-md-4 mb-4 d-flex flex-wrap align-items-center justify-content-between gap-3">
        <div>
          <div className="fw-bold small">Download Weekly / Monthly Handled Customers Report</div>
          <div className="text-secondary" style={{ fontSize: '0.78rem' }}>
            Includes date, token, service, customer name, counter number, exact times, duration, and rating.
          </div>
        </div>
        <div className="d-flex flex-wrap align-items-center gap-2">
          <select
            className="form-select form-select-sm"
            style={{ width: '140px' }}
            value={reportPeriod}
            onChange={(e) => setReportPeriod(e.target.value)}
          >
            <option value="weekly">Weekly (7 days)</option>
            <option value="monthly">Monthly</option>
            <option value="custom">Custom range</option>
          </select>
          {reportPeriod === 'monthly' && (
            <input
              type="month"
              className="form-control form-control-sm"
              style={{ width: '155px' }}
              value={reportMonth}
              onChange={(e) => setReportMonth(e.target.value)}
            />
          )}
          {reportPeriod === 'custom' && (
            <>
              <input
                type="date"
                className="form-control form-control-sm"
                style={{ width: '145px' }}
                value={reportStart}
                onChange={(e) => setReportStart(e.target.value)}
              />
              <span className="small text-secondary">to</span>
              <input
                type="date"
                className="form-control form-control-sm"
                style={{ width: '145px' }}
                value={reportEnd}
                onChange={(e) => setReportEnd(e.target.value)}
              />
            </>
          )}
          <button
            type="button"
            className="btn qp-btn-primary btn-sm d-inline-flex align-items-center gap-1"
            onClick={handleDownloadPeriodReport}
            disabled={downloadingReport}
          >
            <Download size={14} />
            <span>{downloadingReport ? 'Preparing...' : 'Download Report CSV'}</span>
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingState message="Loading completed & skipped tokens..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={History}
          title="No completed or skipped tokens"
          message={`No matching tokens found for ${queueDate}.`}
        />
      ) : (
        <div className="qp-card overflow-hidden">
          <div className="table-responsive">
            <table className="table table-hover mb-0 small">
              <thead className="table-light">
                <tr>
                  <th>Token</th>
                  <th>Customer</th>
                  <th>Status</th>
                  <th>Duration</th>
                  <th>Rating</th>
                  <th>Finished</th>
                  <th>Handled By</th>
                  <th className="text-end">Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => {
                  const duration = getDurationMinutes(item);
                  const rating = item.appointmentId?.rating;
                  return (
                    <tr key={item._id}>
                      <td>
                        <span className="qp-token-chip">{item.displayCode}</span>
                      </td>
                      <td className="fw-medium">{item.customerId?.name || 'Customer'}</td>
                      <td>
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="text-secondary">
                        {duration !== null ? formatMinutes(duration) : '—'}
                      </td>
                      <td>
                        {rating ? (
                          <span
                            className="badge rounded-pill text-bg-light border d-inline-flex align-items-center gap-1"
                            title={item.appointmentId?.feedback || 'Customer rating'}
                          >
                            <Star size={11} color="#f59e0b" fill="#f59e0b" />
                            <span>{rating}/5</span>
                          </span>
                        ) : (
                          <span className="text-secondary">—</span>
                        )}
                      </td>
                      <td className="text-secondary">
                        {formatTimeOnly(item.completedAt || item.skippedAt)}
                      </td>
                      <td className="text-secondary">{item.handledBy?.name || '—'}</td>
                      <td className="text-end">
                        {item.status === 'Skipped' ? (
                          <button
                            type="button"
                            className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
                            onClick={() => setRecallTarget(item)}
                          >
                            <RotateCcw size={13} />
                            <span>Recall</span>
                          </button>
                        ) : (
                          <span className="text-secondary">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(recallTarget)}
        title="Recall skipped token?"
        message={
          recallTarget
            ? `Token ${recallTarget.displayCode} (${recallTarget.customerId?.name || 'Customer'}) will move back to Waiting status in the live queue.`
            : ''
        }
        confirmLabel="Recall to Queue"
        confirmVariant="primary"
        loading={recalling}
        onConfirm={handleRecall}
        onCancel={() => setRecallTarget(null)}
      />
    </div>
  );
}
