import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Clock, Download, Printer } from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import { EmptyState, ErrorAlert, LoadingState } from '../../components/States.jsx';
import { formatMinutes, getTodayDateInput } from '../../utils/format.js';
import { downloadCsv } from '../../utils/csv.js';

const STATUS_COLORS = {
  Waiting: '#f59e0b',
  Called: '#2563eb',
  Serving: '#4f46e5',
  Completed: '#16a34a',
  Skipped: '#64748b',
  Cancelled: '#dc2626',
};

const SERVICE_BAR_COLORS = [
  '#2563eb',
  '#4f46e5',
  '#16a34a',
  '#f59e0b',
  '#dc2626',
  '#0891b2',
  '#7c3aed',
  '#ea580c',
];

const getDaysAgoInput = (daysAgo) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
};

export default function AdminAnalyticsPage() {
  const [rangeMode, setRangeMode] = useState('7');
  const [customStart, setCustomStart] = useState(() => getDaysAgoInput(6));
  const [customEnd, setCustomEnd] = useState(() => getTodayDateInput());
  const [appliedCustom, setAppliedCustom] = useState({
    startDate: getDaysAgoInput(6),
    endDate: getTodayDateInput(),
  });

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      let params;
      if (rangeMode === 'custom') {
        params = { startDate: appliedCustom.startDate, endDate: appliedCustom.endDate };
      } else if (rangeMode === 'this-month') {
        const today = getTodayDateInput();
        params = { startDate: `${today.slice(0, 7)}-01`, endDate: today };
      } else if (rangeMode === 'year-2026') {
        params = { startDate: '2026-01-01', endDate: '2026-12-31' };
      } else {
        params = { days: Number(rangeMode) };
      }
      const res = await api.get('/admin/analytics', { params });
      setData(res.data.data);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load analytics.'));
    } finally {
      setLoading(false);
    }
  }, [rangeMode, appliedCustom]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handleApplyCustom = (e) => {
    e.preventDefault();
    if (!customStart || !customEnd) {
      setError('Please select both start and end dates.');
      return;
    }
    if (customStart > customEnd) {
      setError('Start date cannot be after end date.');
      return;
    }
    setAppliedCustom({ startDate: customStart, endDate: customEnd });
  };

  const nonZeroStatuses = (data?.statusBreakdown || []).filter((s) => s.count > 0);
  const peakHourServices = data?.peakHourServices || [];
  const activePeakHours = (data?.peakHours || [])
    .filter((h) => h.count > 0)
    .sort((a, b) => b.count - a.count);

  const rawDaily = data?.dailyVolume || [];
  const isMonthlyGrouped = rawDaily.length > 60;
  const chartVolume = isMonthlyGrouped
    ? Object.values(
        rawDaily.reduce((acc, row) => {
          const month = row.date.slice(0, 7);
          if (!acc[month]) acc[month] = { date: month, total: 0, completed: 0, cancelled: 0, skipped: 0 };
          acc[month].total += row.total || 0;
          acc[month].completed += row.completed || 0;
          acc[month].cancelled += row.cancelled || 0;
          acc[month].skipped += row.skipped || 0;
          return acc;
        }, {})
      ).sort((a, b) => a.date.localeCompare(b.date))
    : rawDaily;
  const showPointLabels = chartVolume.length <= 31;

  const handleExportCsv = () => {
    if (!chartVolume.length) return;
    downloadCsv(
      `queuepilot-analytics-${rangeMode}-${getTodayDateInput()}.csv`,
      [isMonthlyGrouped ? 'Month' : 'Date', 'Total', 'Completed', 'Cancelled', 'Skipped'],
      chartVolume.map((r) => [r.date, r.total, r.completed, r.cancelled, r.skipped])
    );
  };

  const rangeLabel =
    rangeMode === 'custom'
      ? `${data?.range?.startDate || appliedCustom.startDate} to ${data?.range?.endDate || appliedCustom.endDate}`
      : rangeMode === 'this-month'
        ? 'This Month'
        : rangeMode === 'year-2026'
          ? 'Full Year 2026'
          : `Last ${rangeMode} days`;

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">Analytics & Service Performance</h1>
          <p className="text-secondary small mb-0">
            Live metrics aggregated directly from MongoDB ({rangeLabel}).
              {data?.summary?.ratingCount > 0 && (
                <span className="badge rounded-pill qp-badge-completed ms-2">
                  ★ {data.summary.avgRating}/5 ({data.summary.ratingCount} ratings)
                </span>
              )}
          </p>
        </div>

        <div className="d-flex flex-wrap align-items-center gap-2 qp-no-print">
          <select
            className="form-select form-select-sm"
            style={{ width: '165px' }}
            value={rangeMode}
            onChange={(e) => setRangeMode(e.target.value)}
          >
            <option value="7">Last 7 days</option>
            <option value="14">Last 14 days</option>
            <option value="30">Last 30 days</option>
            <option value="this-month">This Month</option>
            <option value="90">Last 90 days</option>
            <option value="year-2026">Full Year 2026</option>
            <option value="custom">Custom range</option>
          </select>
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={handleExportCsv}
            disabled={!chartVolume.length}
          >
            <Download size={14} />
            <span>CSV</span>
          </button>
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={() => window.print()}
          >
            <Printer size={14} />
            <span>Print</span>
          </button>

          {rangeMode === 'custom' && (
            <form onSubmit={handleApplyCustom} className="d-flex flex-wrap align-items-center gap-2">
              <input
                type="date"
                className="form-control form-control-sm"
                style={{ width: '150px' }}
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                required
              />
              <span className="small text-secondary">to</span>
              <input
                type="date"
                className="form-control form-control-sm"
                style={{ width: '150px' }}
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                required
              />
              <button type="submit" className="btn qp-btn-primary btn-sm">
                Apply
              </button>
            </form>
          )}
        </div>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />

      {loading ? (
        <LoadingState message="Calculating analytics..." />
      ) : !data || data.summary.totalAppointments === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="No analytics data in this date range"
          message="Try expanding your date range or wait for new bookings."
        />
      ) : (
        <div className="d-flex flex-column gap-4">
          <div className="row g-3">
            <div className="col-lg-7">
              <div className="qp-card p-4 h-100">
                <div className="d-flex align-items-center justify-content-between mb-3">
                  <h2 className="h6 fw-bold mb-0">
                    {isMonthlyGrouped ? 'Monthly Volume' : 'Daily Volume'} ({rangeLabel})
                  </h2>
                  {isMonthlyGrouped && (
                    <span className="badge rounded-pill text-bg-light border text-secondary">
                      Auto-grouped monthly
                    </span>
                  )}
                </div>
                <div style={{ width: '100%', height: 300 }}>
                  <ResponsiveContainer>
                    <LineChart data={chartVolume} margin={{ top: 20, right: 20, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="total"
                        name="Total"
                        stroke="#2563eb"
                        strokeWidth={2.5}
                        dot={{ r: showPointLabels ? 4 : 2 }}
                      >
                        {showPointLabels && (
                          <LabelList dataKey="total" position="top" fontSize={11} fill="#1e40af" offset={8} />
                        )}
                      </Line>
                      <Line
                        type="monotone"
                        dataKey="completed"
                        name="Completed"
                        stroke="#16a34a"
                        strokeWidth={2}
                        dot={{ r: showPointLabels ? 3 : 2 }}
                      >
                        {showPointLabels && (
                          <LabelList dataKey="completed" position="bottom" fontSize={10} fill="#166534" offset={6} />
                        )}
                      </Line>
                      <Line
                        type="monotone"
                        dataKey="cancelled"
                        name="Cancelled"
                        stroke="#dc2626"
                        strokeWidth={2}
                        dot={{ r: showPointLabels ? 3 : 2 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="col-lg-5">
              <div className="qp-card p-4 h-100">
                <h2 className="h6 fw-bold mb-3">Status Breakdown</h2>
                <div style={{ width: '100%', height: 300 }}>
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie
                        data={nonZeroStatuses}
                        dataKey="count"
                        nameKey="status"
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={82}
                        paddingAngle={2}
                        label={({ status, count }) => `${status}: ${count}`}
                        labelLine={true}
                      >
                        {nonZeroStatuses.map((entry) => (
                          <Cell
                            key={entry.status}
                            fill={STATUS_COLORS[entry.status] || '#94a3b8'}
                          />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>

          <div className="qp-card p-4">
            <h2 className="h6 fw-bold mb-3">Service Performance</h2>
            <div style={{ width: '100%', height: 290 }}>
              <ResponsiveContainer>
                <BarChart data={data.servicePerformance} margin={{ top: 22, right: 20, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="total" name="Total" fill="#4f46e5" radius={[4, 4, 0, 0]}>
                    <LabelList dataKey="total" position="top" fontSize={11} fill="#3730a3" />
                  </Bar>
                  <Bar dataKey="completed" name="Completed" fill="#16a34a" radius={[4, 4, 0, 0]}>
                    <LabelList dataKey="completed" position="top" fontSize={11} fill="#166534" />
                  </Bar>
                  <Bar dataKey="waiting" name="Waiting" fill="#f59e0b" radius={[4, 4, 0, 0]}>
                    <LabelList dataKey="waiting" position="top" fontSize={11} fill="#92400e" />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="qp-card p-4">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
              <div className="d-flex align-items-center gap-2">
                <Clock size={18} className="text-primary" />
                <h2 className="h6 fw-bold mb-0">Peak Booking Hours (by Service)</h2>
              </div>
              {activePeakHours[0] && (
                <span className="badge rounded-pill qp-badge-called">
                  Busiest Hour: {activePeakHours[0].hour} ({activePeakHours[0].count} tokens)
                </span>
              )}
            </div>

            <div style={{ width: '100%', height: 270 }}>
              <ResponsiveContainer>
                <BarChart data={data.peakHours} margin={{ top: 22, right: 20, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="hour" tick={{ fontSize: 11 }} interval={1} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  {peakHourServices.map((svc, idx) => (
                    <Bar
                      key={svc.code}
                      dataKey={svc.code}
                      name={`${svc.name} (${svc.code})`}
                      stackId="services"
                      fill={SERVICE_BAR_COLORS[idx % SERVICE_BAR_COLORS.length]}
                    >
                      {idx === peakHourServices.length - 1 && (
                        <LabelList
                          dataKey="count"
                          position="top"
                          fontSize={11}
                          fill="#0f172a"
                          formatter={(val) => (val > 0 ? val : '')}
                        />
                      )}
                    </Bar>
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>

            {activePeakHours.length > 0 && (
              <div className="mt-3 pt-3 border-top">
                <div className="small fw-semibold text-secondary mb-2">
                  Services booked during peak hours:
                </div>
                <div className="d-flex flex-wrap gap-2">
                  {activePeakHours.slice(0, 6).map((bucket) => (
                    <div key={bucket.hour} className="border rounded-3 px-3 py-2 bg-light small">
                      <span className="fw-bold">{bucket.hour}</span> —{' '}
                      <span className="text-primary fw-semibold">{bucket.count} total</span>
                      <div className="text-secondary" style={{ fontSize: '0.75rem' }}>
                        {peakHourServices
                          .filter((s) => bucket[s.code] > 0)
                          .map((s) => `${s.code}: ${bucket[s.code]}`)
                          .join(' • ')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="qp-card overflow-hidden">
            <div className="px-4 py-3 border-bottom">
              <h2 className="h6 fw-bold mb-0">Service Summary</h2>
            </div>
            <div className="table-responsive">
              <table className="table table-hover mb-0 small">
                <thead className="table-light">
                  <tr>
                    <th>Service</th>
                    <th>Total</th>
                    <th>Waiting</th>
                    <th>Completed</th>
                    <th>Skipped</th>
                    <th>Cancelled</th>
                    <th>Avg Wait</th>
                  </tr>
                </thead>
                <tbody>
                  {data.servicePerformance.map((row) => (
                    <tr key={row.serviceId}>
                      <td>
                        <span className="fw-semibold">{row.name}</span>{' '}
                        <span className="text-secondary">({row.code})</span>
                      </td>
                      <td className="fw-bold">{row.total}</td>
                      <td>{row.waiting}</td>
                      <td className="text-success fw-semibold">{row.completed}</td>
                      <td>{row.skipped}</td>
                      <td className="text-danger">{row.cancelled}</td>
                      <td>{formatMinutes(row.avgWaitMinutes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {data.staffPerformance?.length > 0 && (
            <div className="qp-card overflow-hidden">
              <div className="px-4 py-3 border-bottom">
                <h2 className="h6 fw-bold mb-0">Staff Performance</h2>
              </div>
              <div className="table-responsive">
                <table className="table table-hover mb-0 small">
                  <thead className="table-light">
                    <tr>
                      <th>Staff Member</th>
                      <th>Handled</th>
                      <th>Completed</th>
                      <th>Skipped</th>
                      <th>Avg Service Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.staffPerformance.map((row) => (
                      <tr key={row.staffId}>
                        <td>
                          <div className="fw-semibold">{row.name}</div>
                          <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
                            {row.email}
                          </div>
                        </td>
                        <td className="fw-bold">{row.handled}</td>
                        <td className="text-success fw-semibold">{row.completed}</td>
                        <td>{row.skipped}</td>
                        <td>{formatMinutes(row.avgServiceMinutes)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
