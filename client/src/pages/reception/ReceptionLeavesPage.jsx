import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarHeart,
  CalendarOff,
  Download,
  LayoutGrid,
  List,
  RefreshCw,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import { EmptyState, ErrorAlert, LoadingState } from '../../components/States.jsx';
import HolidayCalendar from '../../components/HolidayCalendar.jsx';
import { formatDateTime, getTodayDateInput } from '../../utils/format.js';
import { downloadCsv } from '../../utils/csv.js';

export default function ReceptionLeavesPage() {
  const [leaves, setLeaves] = useState([]);
  const [staffSummary, setStaffSummary] = useState([]);
  const [annualQuota, setAnnualQuota] = useState(20);
  const [year, setYear] = useState(() => getTodayDateInput().slice(0, 4));
  const [holidays, setHolidays] = useState([]);

  const [staffFilter, setStaffFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [layoutMode, setLayoutMode] = useState('grouped');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { year };
      if (staffFilter) params.staffId = staffFilter;
      if (statusFilter) params.status = statusFilter;
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;

      const [lvRes, attRes] = await Promise.all([
        api.get('/leaves', { params }),
        api.get('/attendance', { params: { date: getTodayDateInput() } }),
      ]);
      setLeaves(lvRes.data.data.leaves || []);
      setStaffSummary(lvRes.data.data.staffSummary || []);
      setAnnualQuota(lvRes.data.data.annualQuota || 20);
      setHolidays(attRes.data.data.holidays || []);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load staff leaves.'));
    } finally {
      setLoading(false);
    }
  }, [year, staffFilter, statusFilter, startDate, endDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const applyRangePreset = (preset) => {
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
    } else if (preset === 'year2026') {
      setYear('2026');
      setStartDate('2026-01-01');
      setEndDate('2026-12-31');
    } else if (preset === 'thisMonth') {
      const m = getTodayDateInput().slice(0, 7);
      setYear(m.slice(0, 4));
      setStartDate(`${m}-01`);
      setEndDate(getTodayDateInput());
    } else if (preset === 'dec2026') {
      setYear('2026');
      setStartDate('2026-12-01');
      setEndDate('2026-12-31');
    } else if (preset === 'jan2027') {
      setYear('2027');
      setStartDate('2027-01-01');
      setEndDate('2027-01-31');
    }
  };

  const groupedByStaff = useMemo(() => {
    const map = new Map();
    for (const lv of leaves) {
      const key = String(lv.staffId?._id || lv.staffId);
      if (!map.has(key)) {
        const sum = staffSummary.find((s) => String(s.staffId) === key);
        map.set(key, {
          staffId: key,
          name: lv.staffId?.name || sum?.name || 'Staff',
          email: lv.staffId?.email || sum?.email || '',
          summary: sum || null,
          items: [],
        });
      }
      map.get(key).items.push(lv);
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [leaves, staffSummary]);

  const handleExportCsv = () => {
    const header = ['Staff Name', 'Email', 'Leave Date', 'Type', 'Window', 'Reason', 'Status', 'Applied On'];
    const rows = leaves.map((lv) => [
      lv.staffId?.name || '',
      lv.staffId?.email || '',
      lv.date,
      lv.isFullDay ? 'Full Day' : 'Partial Day',
      lv.windowLabel,
      lv.reason || '',
      lv.status,
      formatDateTime(lv.createdAt),
    ]);
    downloadCsv('queuepilot-staff-leaves.csv', header, rows);
  };

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">Staff Leaves & Balance Summary</h1>
          <p className="text-secondary small mb-0">
            See total leaves taken, remaining quota, and grouped schedules per staff member at a glance.
          </p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <div className="btn-group btn-group-sm" role="group" aria-label="View mode">
            <button
              type="button"
              className={`btn d-inline-flex align-items-center gap-1 ${
                layoutMode === 'grouped' ? 'qp-btn-primary' : 'btn-light border'
              }`}
              onClick={() => setLayoutMode('grouped')}
            >
              <LayoutGrid size={14} />
              <span>By Staff</span>
            </button>
            <button
              type="button"
              className={`btn d-inline-flex align-items-center gap-1 ${
                layoutMode === 'table' ? 'qp-btn-primary' : 'btn-light border'
              }`}
              onClick={() => setLayoutMode('table')}
            >
              <List size={14} />
              <span>Table</span>
            </button>
          </div>
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={handleExportCsv}
            disabled={leaves.length === 0}
          >
            <Download size={14} />
            <span>CSV</span>
          </button>
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={loadData}
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />

      {/* Per-Staff Leave Balance Summary Cards */}
      {staffSummary.length > 0 && (
        <div className="row g-3 mb-4">
          {staffSummary.map((st) => {
            const selected = staffFilter === String(st.staffId);
            const pct = Math.min(100, Math.round((st.usedThisYear / st.totalQuota) * 100));
            return (
              <div key={st.staffId} className="col-md-6 col-xl-4">
                <button
                  type="button"
                  onClick={() => setStaffFilter(selected ? '' : String(st.staffId))}
                  className={`qp-card p-3 w-100 h-100 text-start ${
                    selected ? 'border-primary shadow-sm' : ''
                  }`}
                  style={{
                    borderWidth: selected ? '2px' : '1px',
                    backgroundColor: selected ? '#f8faff' : '#ffffff',
                  }}
                >
                  <div className="d-flex align-items-start justify-content-between gap-2 mb-2">
                    <div>
                      <div className="fw-bold">{st.name}</div>
                      <div className="text-secondary" style={{ fontSize: '0.74rem' }}>
                        {st.services.map((s) => s.code).join(', ') || st.email}
                      </div>
                    </div>
                    <span className="badge rounded-pill qp-badge-waiting">
                      {st.usedThisYear} / {st.totalQuota} used
                    </span>
                  </div>

                  <div className="progress mb-2" style={{ height: '7px' }}>
                    <div
                      className="progress-bar"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: pct >= 80 ? '#dc2626' : pct >= 50 ? '#f59e0b' : '#2563eb',
                      }}
                    />
                  </div>

                  <div className="row g-2 text-center small pt-1">
                    <div className="col-3">
                      <div className="fw-bold text-success">{st.remainingThisYear}</div>
                      <div className="text-secondary" style={{ fontSize: '0.68rem' }}>Remaining</div>
                    </div>
                    <div className="col-3">
                      <div className="fw-bold">{st.fullDayCount}</div>
                      <div className="text-secondary" style={{ fontSize: '0.68rem' }}>Full Day</div>
                    </div>
                    <div className="col-3">
                      <div className="fw-bold">{st.partialDayCount}</div>
                      <div className="text-secondary" style={{ fontSize: '0.68rem' }}>Partial</div>
                    </div>
                    <div className="col-3">
                      <div className="fw-bold text-primary">{st.upcomingCount}</div>
                      <div className="text-secondary" style={{ fontSize: '0.68rem' }}>Upcoming</div>
                    </div>
                  </div>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Clean Range + Staff + Status Filter Bar */}
      <div className="qp-card p-3 mb-4">
        <div className="d-flex flex-wrap align-items-center gap-2">
          <select
            className="form-select form-select-sm"
            style={{ width: '95px' }}
            value={year}
            onChange={(e) => setYear(e.target.value)}
            title="Select quota year"
          >
            <option value="2026">2026</option>
            <option value="2027">2027</option>
            <option value="2028">2028</option>
          </select>
          <div className="btn-group btn-group-sm" role="group">
            <button type="button" className="btn btn-light border" onClick={() => applyRangePreset('all')}>All</button>
            <button type="button" className="btn btn-light border" onClick={() => applyRangePreset('thisMonth')}>This Month</button>
            <button type="button" className="btn btn-light border" onClick={() => applyRangePreset('year2026')}>2026</button>
            <button type="button" className="btn btn-light border" onClick={() => applyRangePreset('jan2027')}>Jan 2027</button>
          </div>

          <select
            className="form-select form-select-sm"
            style={{ width: '175px' }}
            value={staffFilter}
            onChange={(e) => setStaffFilter(e.target.value)}
          >
            <option value="">All staff members</option>
            {staffSummary.map((st) => (
              <option key={st.staffId} value={st.staffId}>
                {st.name}
              </option>
            ))}
          </select>

          <select
            className="form-select form-select-sm"
            style={{ width: '145px' }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="Active">Active / On Leave</option>
            <option value="Cancelled">Cancelled</option>
          </select>

          <input
            type="date"
            className="form-control form-control-sm"
            style={{ width: '145px' }}
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            title="Start date"
          />
          <span className="small text-secondary">to</span>
          <input
            type="date"
            className="form-control form-control-sm"
            style={{ width: '145px' }}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            title="End date"
          />

          <div className="btn-group btn-group-sm ms-md-auto">
            <button
              type="button"
              className="btn btn-light border"
              onClick={() => applyRangePreset('all')}
            >
              All Dates
            </button>
            <button
              type="button"
              className="btn btn-light border"
              onClick={() => applyRangePreset('dec2026')}
            >
              Dec 2026
            </button>
            <button
              type="button"
              className="btn btn-light border"
              onClick={() => applyRangePreset('jan2027')}
            >
              Jan 2027
            </button>
          </div>
        </div>
        <div className="small text-secondary mt-2">
          Showing <strong>{leaves.length}</strong> leave record(s) • Annual quota ({year}):{' '}
          <strong>{annualQuota}</strong> days (Full day = 1.0, Partial day = 0.5). Click a staff card above to focus on one person.
        </div>
      </div>

      {loading ? (
        <LoadingState message="Loading leave summaries..." />
      ) : leaves.length === 0 ? (
        <EmptyState
          icon={CalendarOff}
          title="No leave records match your filters"
          message="Try clicking 'All Dates' or clearing the staff filter."
        />
      ) : layoutMode === 'grouped' ? (
        <div className="d-flex flex-column gap-3 mb-4">
          {groupedByStaff.map((group) => (
            <div key={group.staffId} className="qp-card overflow-hidden">
              <div className="px-3 py-2 bg-light border-bottom d-flex flex-wrap align-items-center justify-content-between gap-2">
                <div>
                  <span className="fw-bold">{group.name}</span>
                  <span className="text-secondary small ms-2">{group.email}</span>
                </div>
                <div className="d-flex flex-wrap gap-2 small">
                  {group.summary && (
                    <>
                      <span className="badge rounded-pill qp-badge-waiting">
                        {group.summary.usedThisYear} taken in {year}
                      </span>
                      <span className="badge rounded-pill qp-badge-completed">
                        {group.summary.remainingThisYear} remaining
                      </span>
                    </>
                  )}
                  <span className="badge rounded-pill text-bg-light border text-dark">
                    {group.items.length} shown
                  </span>
                </div>
              </div>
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
                    {group.items.map((lv) => (
                      <tr key={lv._id}>
                        <td className="fw-semibold text-nowrap">{lv.date}</td>
                        <td>
                          <span className="fw-medium">{lv.isFullDay ? 'Full Day' : 'Partial Day'}</span>{' '}
                          <span className="text-secondary">({lv.windowLabel})</span>
                        </td>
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
                        <td className="text-secondary text-nowrap">{formatDateTime(lv.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="qp-card overflow-hidden mb-4">
          <div className="table-responsive">
            <table className="table table-hover mb-0 small">
              <thead className="table-light">
                <tr>
                  <th>Staff Member</th>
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
                    <td>
                      <div className="fw-semibold">{lv.staffId?.name || 'Staff'}</div>
                      <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
                        {lv.staffId?.email || ''}
                      </div>
                    </td>
                    <td className="fw-semibold text-nowrap">{lv.date}</td>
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
                    <td className="text-secondary text-nowrap">{formatDateTime(lv.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <h2 className="h6 fw-bold mb-3 d-flex align-items-center gap-2">
        <CalendarHeart size={17} className="text-primary" />
        <span>Organization Holidays Calendar</span>
      </h2>
      <HolidayCalendar holidays={holidays} />
    </div>
  );
}
