import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  LayoutGrid,
  List,
  Plus,
  Printer,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import StatCard from '../../components/StatCard.jsx';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import {
  EmptyState,
  ErrorAlert,
  LoadingState,
  SuccessAlert,
} from '../../components/States.jsx';
import { formatDateTime, getTodayDateInput } from '../../utils/format.js';
import { downloadCsv } from '../../utils/csv.js';

const formatINR = (amount) =>
  `₹${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function AdminSalariesPage() {
  const [salaries, setSalaries] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // View & filter state
  const [viewMode, setViewMode] = useState('month'); // 'month' | 'staff' | 'table'
  const [monthFilter, setMonthFilter] = useState('');
  const [staffFilter, setStaffFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    staffId: '',
    month: getTodayDateInput().slice(0, 7),
    baseSalary: 40000,
    bonus: 0,
    deductions: 0,
    notes: '',
    transactionRef: '',
    creditNow: false,
  });
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  const [creditTarget, setCreditTarget] = useState(null);
  const [txRef, setTxRef] = useState('');
  const [crediting, setCrediting] = useState(false);

  const [genMonth, setGenMonth] = useState(getTodayDateInput().slice(0, 7));
  const [genOpen, setGenOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [bulkCreditOpen, setBulkCreditOpen] = useState(false);
  const [bulkCrediting, setBulkCrediting] = useState(false);
  const [payslipTarget, setPayslipTarget] = useState(null);
  const [orgName, setOrgName] = useState('QueuePilot Clinic');

  const loadData = useCallback(async () => {
    setError('');
    try {
      const [salRes, staffRes, holRes] = await Promise.all([
        api.get('/salaries'),
        api.get('/admin/users', { params: { role: 'team', limit: 100 } }),
        api.get('/holidays'),
      ]);
      setSalaries(salRes.data.data.salaries || []);
      const st = staffRes.data.data.users || [];
      setStaffList(st);
      if (holRes.data?.data?.settings?.organizationName) {
        setOrgName(holRes.data.data.settings.organizationName);
      }
      setForm((p) => (p.staffId ? p : { ...p, staffId: st[0]?._id || '' }));
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load salaries.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredSalaries = useMemo(
    () =>
      salaries.filter((s) => {
        if (monthFilter && s.month !== monthFilter) return false;
        if (staffFilter && String(s.staffId?._id || s.staffId) !== staffFilter) return false;
        if (statusFilter && s.status !== statusFilter) return false;
        return true;
      }),
    [salaries, monthFilter, staffFilter, statusFilter]
  );

  const totals = useMemo(
    () =>
      filteredSalaries.reduce(
        (acc, s) => {
          if (s.status === 'Credited') {
            acc.paidAmount += s.netSalary || 0;
            acc.paidCount += 1;
          } else {
            acc.pendingAmount += s.netSalary || 0;
            acc.pendingCount += 1;
          }
          return acc;
        },
        { paidAmount: 0, paidCount: 0, pendingAmount: 0, pendingCount: 0 }
      ),
    [filteredSalaries]
  );

  const monthsAvailable = useMemo(
    () => Array.from(new Set(salaries.map((s) => s.month))).sort((a, b) => b.localeCompare(a)),
    [salaries]
  );

  const grouped = useMemo(() => {
    const map = new Map();
    for (const sal of filteredSalaries) {
      const key =
        viewMode === 'staff'
          ? String(sal.staffId?._id || sal.staffId)
          : sal.month;
      const title =
        viewMode === 'staff'
          ? sal.staffId?.name || 'Staff'
          : sal.month;
      const subtitle =
        viewMode === 'staff'
          ? sal.staffId?.email || ''
          : '';
      if (!map.has(key)) {
        map.set(key, { key, title, subtitle, paid: 0, pending: 0, items: [] });
      }
      const g = map.get(key);
      if (sal.status === 'Credited') g.paid += sal.netSalary || 0;
      else g.pending += sal.netSalary || 0;
      g.items.push(sal);
    }
    return Array.from(map.values()).sort((a, b) =>
      viewMode === 'staff' ? a.title.localeCompare(b.title) : b.key.localeCompare(a.key)
    );
  }, [filteredSalaries, viewMode]);

  const handleSave = async (e) => {
    e.preventDefault();
    setModalError('');
    setSaving(true);
    try {
      const { data } = await api.post('/salaries', {
        ...form,
        baseSalary: Number(form.baseSalary),
        bonus: Number(form.bonus || 0),
        deductions: Number(form.deductions || 0),
      });
      setSuccess(data.message || 'Salary saved.');
      setModalOpen(false);
      loadData();
    } catch (err) {
      setModalError(getApiErrorMessage(err, 'Failed to save salary.'));
    } finally {
      setSaving(false);
    }
  };

  const handleCredit = async () => {
    if (!creditTarget) return;
    setCrediting(true);
    setError('');
    try {
      const { data } = await api.patch(`/salaries/${creditTarget._id}/credit`, {
        transactionRef: txRef.trim(),
      });
      setSuccess(data.message || 'Salary credited!');
      setCreditTarget(null);
      setTxRef('');
      loadData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not credit salary.'));
    } finally {
      setCrediting(false);
    }
  };

  const handleGenerateMonth = async (e) => {
    e.preventDefault();
    setGenerating(true);
    setError('');
    try {
      const { data } = await api.post('/salaries/generate-month', { month: genMonth });
      setSuccess(data.message || 'Payroll generated.');
      setGenOpen(false);
      loadData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not generate payroll.'));
    } finally {
      setGenerating(false);
    }
  };

  const handleBulkCredit = async () => {
    setBulkCrediting(true);
    setError('');
    try {
      const { data } = await api.patch('/salaries/credit-all', {
        ...(monthFilter ? { month: monthFilter } : {}),
      });
      setSuccess(data.message || 'All pending salaries credited!');
      setBulkCreditOpen(false);
      loadData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not bulk credit salaries.'));
    } finally {
      setBulkCrediting(false);
    }
  };

  const handleExportCsv = () => {
    const header = ['Staff', 'Month', 'Base', 'Bonus', 'Deductions', 'Net Salary', 'Status', 'Credited On', 'Ref'];
    const rows = filteredSalaries.map((s) => [
      s.staffId?.name || '',
      s.month,
      s.baseSalary,
      s.bonus,
      s.deductions,
      s.netSalary,
      s.status,
      s.creditedAt ? formatDateTime(s.creditedAt) : '',
      s.transactionRef || '',
    ]);
    downloadCsv('queuepilot-salaries.csv', header, rows);
  };

  const netPreview =
    Number(form.baseSalary || 0) + Number(form.bonus || 0) - Number(form.deductions || 0);

  const renderSalaryRow = (sal) => (
    <tr key={sal._id}>
      {viewMode !== 'staff' && (
        <td>
          <div className="fw-semibold">{sal.staffId?.name || 'Staff'}</div>
          <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
            {sal.staffId?.email || ''}
          </div>
        </td>
      )}
      {viewMode !== 'month' && <td className="fw-semibold">{sal.month}</td>}
      <td>{formatINR(sal.baseSalary)}</td>
      <td className="text-success">+{formatINR(sal.bonus)}</td>
      <td className="text-danger">−{formatINR(sal.deductions)}</td>
      <td className="fw-bold">{formatINR(sal.netSalary)}</td>
      <td>
        <span
          className={`badge rounded-pill px-2 py-1 ${
            sal.status === 'Credited' ? 'qp-badge-completed' : 'qp-badge-waiting'
          }`}
        >
          {sal.status}
        </span>
      </td>
      <td className="text-secondary text-nowrap">
        {sal.creditedAt ? formatDateTime(sal.creditedAt) : 'Pending'}
      </td>
      <td className="text-end">
        <div className="d-inline-flex align-items-center gap-1">
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={() => setPayslipTarget(sal)}
            title="View & print payslip"
          >
            <FileText size={13} />
            <span>Payslip</span>
          </button>
          {sal.status === 'Pending' ? (
            <button
              type="button"
              className="btn btn-outline-success btn-sm d-inline-flex align-items-center gap-1"
              onClick={() => {
                setCreditTarget(sal);
                setTxRef('');
              }}
            >
              <CheckCircle2 size={13} />
              <span>Credit</span>
            </button>
          ) : (
            <span className="font-monospace small text-secondary d-none d-xl-inline ms-1">
              {sal.transactionRef || 'Credited'}
            </span>
          )}
        </div>
      </td>
    </tr>
  );

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">Team Salaries & Payouts</h1>
          <p className="text-secondary small mb-0">
            Grouped monthly payroll summaries, staff payout history, and instant crediting.
          </p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <div className="btn-group btn-group-sm" role="group">
            <button
              type="button"
              className={`btn d-inline-flex align-items-center gap-1 ${viewMode === 'month' ? 'qp-btn-primary' : 'btn-light border'}`}
              onClick={() => setViewMode('month')}
            >
              <LayoutGrid size={13} />
              <span>By Month</span>
            </button>
            <button
              type="button"
              className={`btn d-inline-flex align-items-center gap-1 ${viewMode === 'staff' ? 'qp-btn-primary' : 'btn-light border'}`}
              onClick={() => setViewMode('staff')}
            >
              <Users size={13} />
              <span>By Staff</span>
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
            disabled={filteredSalaries.length === 0}
          >
            <Download size={14} />
            <span>CSV</span>
          </button>
          <button
            type="button"
            className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
            onClick={() => setGenOpen(true)}
          >
            <Users size={14} />
            <span>Generate Month</span>
          </button>
          {totals.pendingCount > 0 && (
            <button
              type="button"
              className="btn btn-outline-success btn-sm d-inline-flex align-items-center gap-1"
              onClick={() => setBulkCreditOpen(true)}
            >
              <CheckCircle2 size={14} />
              <span>Credit All ({totals.pendingCount})</span>
            </button>
          )}
          <button
            type="button"
            className="btn qp-btn-primary btn-sm d-inline-flex align-items-center gap-1"
            onClick={() => {
              setModalError('');
              setModalOpen(true);
            }}
          >
            <Plus size={16} />
            <span>Add Salary</span>
          </button>
        </div>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessAlert message={success} onDismiss={() => setSuccess('')} />

      {/* Payroll KPIs */}
      <div className="row g-3 mb-4">
        <div className="col-6 col-xl-3">
          <StatCard
            label="Total Credited"
            value={formatINR(totals.paidAmount)}
            subtext={`${totals.paidCount} payout(s)`}
            icon={CheckCircle2}
            iconBg="#dcfce7"
            iconColor="#15803d"
          />
        </div>
        <div className="col-6 col-xl-3">
          <StatCard
            label="Total Pending"
            value={formatINR(totals.pendingAmount)}
            subtext={`${totals.pendingCount} awaiting credit`}
            icon={Clock}
            iconBg="#fef3c7"
            iconColor="#b45309"
          />
        </div>
        <div className="col-6 col-xl-3">
          <StatCard
            label="Total Records"
            value={filteredSalaries.length}
            subtext={`${monthsAvailable.length} month(s)`}
            icon={Wallet}
            iconBg="#eff6ff"
            iconColor="#2563eb"
          />
        </div>
        <div className="col-6 col-xl-3">
          <StatCard
            label="Team Members"
            value={staffList.length}
            subtext="Staff & Reception"
            icon={Users}
            iconBg="#eef2ff"
            iconColor="#4f46e5"
          />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="qp-card p-3 mb-3 d-flex flex-wrap align-items-center gap-2">
        <select
          className="form-select form-select-sm"
          style={{ width: '150px' }}
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
        >
          <option value="">All months</option>
          {monthsAvailable.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <select
          className="form-select form-select-sm"
          style={{ width: '185px' }}
          value={staffFilter}
          onChange={(e) => setStaffFilter(e.target.value)}
        >
          <option value="">All team members</option>
          {staffList.map((st) => (
            <option key={st._id} value={st._id}>
              {st.name} {st.role === 'receptionist' ? '(Reception)' : ''}
            </option>
          ))}
        </select>
        <select
          className="form-select form-select-sm"
          style={{ width: '140px' }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="Credited">Credited</option>
          <option value="Pending">Pending</option>
        </select>
        {(monthFilter || staffFilter || statusFilter) && (
          <button
            type="button"
            className="btn btn-light border btn-sm"
            onClick={() => {
              setMonthFilter('');
              setStaffFilter('');
              setStatusFilter('');
            }}
          >
            Clear Filters
          </button>
        )}
      </div>

      {loading ? (
        <LoadingState message="Loading payroll records..." />
      ) : filteredSalaries.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No salary records match your filters"
          message="Try clearing filters or add a new monthly salary."
        />
      ) : viewMode === 'table' ? (
        <div className="qp-card overflow-hidden">
          <div className="table-responsive">
            <table className="table table-hover mb-0 small">
              <thead className="table-light">
                <tr>
                  <th>Staff</th>
                  <th>Month</th>
                  <th>Base</th>
                  <th>Bonus</th>
                  <th>Deductions</th>
                  <th>Net Salary</th>
                  <th>Status</th>
                  <th>Credited On</th>
                  <th className="text-end">Action</th>
                </tr>
              </thead>
              <tbody>{filteredSalaries.map(renderSalaryRow)}</tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="d-flex flex-column gap-3">
          {grouped.map((g) => (
            <div key={g.key} className="qp-card overflow-hidden">
              <div className="px-3 py-2 bg-light border-bottom d-flex flex-wrap align-items-center justify-content-between gap-2">
                <div>
                  <span className="fw-bold">{g.title}</span>
                  {g.subtitle && <span className="text-secondary small ms-2">{g.subtitle}</span>}
                </div>
                <div className="d-flex flex-wrap gap-2 small">
                  <span className="badge rounded-pill qp-badge-completed">
                    Paid: {formatINR(g.paid)}
                  </span>
                  {g.pending > 0 && (
                    <span className="badge rounded-pill qp-badge-waiting">
                      Pending: {formatINR(g.pending)}
                    </span>
                  )}
                  <span className="badge rounded-pill text-bg-light border text-dark">
                    {g.items.length} record{g.items.length === 1 ? '' : 's'}
                  </span>
                </div>
              </div>
              <div className="table-responsive">
                <table className="table table-hover mb-0 small">
                  <thead className="table-light">
                    <tr>
                      {viewMode !== 'staff' && <th>Staff</th>}
                      {viewMode !== 'month' && <th>Month</th>}
                      <th>Base</th>
                      <th>Bonus</th>
                      <th>Deductions</th>
                      <th>Net Salary</th>
                      <th>Status</th>
                      <th>Credited On</th>
                      <th className="text-end">Action</th>
                    </tr>
                  </thead>
                  <tbody>{g.items.map(renderSalaryRow)}</tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="qp-modal-backdrop" role="dialog" aria-modal="true">
          <div className="qp-card qp-modal-dialog p-4 shadow-lg">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold mb-0">Add / Update Team Salary</h5>
              <button
                type="button"
                className="btn btn-sm btn-light"
                onClick={() => setModalOpen(false)}
                disabled={saving}
              >
                <X size={16} />
              </button>
            </div>
            <ErrorAlert message={modalError} onDismiss={() => setModalError('')} />
            <form onSubmit={handleSave}>
              <div className="row g-3 mb-3">
                <div className="col-sm-7">
                  <label className="form-label small fw-semibold">Team Member</label>
                  <select
                    className="form-select"
                    value={form.staffId}
                    onChange={(e) => setForm((p) => ({ ...p, staffId: e.target.value }))}
                    required
                  >
                    {staffList.map((st) => (
                      <option key={st._id} value={st._id}>
                        {st.name} {st.role === 'receptionist' ? '(Receptionist)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-sm-5">
                  <label className="form-label small fw-semibold">Month</label>
                  <input
                    type="month"
                    className="form-control"
                    value={form.month}
                    onChange={(e) => setForm((p) => ({ ...p, month: e.target.value }))}
                    required
                  />
                </div>
              </div>

              <div className="row g-3 mb-3">
                <div className="col-sm-4">
                  <label className="form-label small fw-semibold">Base Salary (₹)</label>
                  <input
                    type="number"
                    min={0}
                    className="form-control"
                    value={form.baseSalary}
                    onChange={(e) => setForm((p) => ({ ...p, baseSalary: e.target.value }))}
                    required
                  />
                </div>
                <div className="col-sm-4">
                  <label className="form-label small fw-semibold">Bonus (₹)</label>
                  <input
                    type="number"
                    min={0}
                    className="form-control"
                    value={form.bonus}
                    onChange={(e) => setForm((p) => ({ ...p, bonus: e.target.value }))}
                  />
                </div>
                <div className="col-sm-4">
                  <label className="form-label small fw-semibold">Deductions (₹)</label>
                  <input
                    type="number"
                    min={0}
                    className="form-control"
                    value={form.deductions}
                    onChange={(e) => setForm((p) => ({ ...p, deductions: e.target.value }))}
                  />
                </div>
              </div>

              <div className="bg-light border rounded-3 px-3 py-2 small mb-3 d-flex justify-content-between">
                <span>Calculated Net Salary</span>
                <strong className={netPreview >= 0 ? 'text-primary' : 'text-danger'}>
                  {formatINR(netPreview)}
                </strong>
              </div>

              <div className="mb-3">
                <label className="form-label small fw-semibold">Notes (optional)</label>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  maxLength={200}
                  value={form.notes}
                  onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                />
              </div>

              <label className="form-check small mb-3">
                <input
                  type="checkbox"
                  className="form-check-input"
                  checked={form.creditNow}
                  onChange={(e) => setForm((p) => ({ ...p, creditNow: e.target.checked }))}
                />
                <span className="form-check-label fw-semibold">
                  Mark as Credited immediately (notifies staff with timestamp)
                </span>
              </label>

              {form.creditNow && (
                <div className="mb-3">
                  <label className="form-label small fw-semibold">Transaction Ref (optional)</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="Auto-generated if empty"
                    value={form.transactionRef}
                    onChange={(e) => setForm((p) => ({ ...p, transactionRef: e.target.value }))}
                  />
                </div>
              )}

              <div className="d-flex justify-content-end gap-2 mt-3">
                <button
                  type="button"
                  className="btn btn-light border"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn qp-btn-primary" disabled={saving || netPreview < 0}>
                  {saving ? 'Saving...' : 'Save Salary'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(creditTarget)}
        title="Credit salary?"
        message={
          creditTarget
            ? `Credit ${formatINR(creditTarget.netSalary)} to ${creditTarget.staffId?.name} for ${creditTarget.month}? This records the exact date & time and notifies the team member.`
            : ''
        }
        confirmLabel="Confirm Credit"
        confirmVariant="success"
        loading={crediting}
        onConfirm={handleCredit}
        onCancel={() => setCreditTarget(null)}
      >
        <input
          type="text"
          className="form-control form-control-sm"
          placeholder="Optional transaction reference (auto-generated if empty)"
          value={txRef}
          onChange={(e) => setTxRef(e.target.value)}
        />
      </ConfirmModal>

      {/* Generate Month Payroll Modal */}
      {genOpen && (
        <div className="qp-modal-backdrop" role="dialog" aria-modal="true">
          <div className="qp-card qp-modal-dialog p-4 shadow-lg" style={{ maxWidth: '420px' }}>
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold mb-0">Generate Month Payroll</h5>
              <button type="button" className="btn btn-sm btn-light" onClick={() => setGenOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <p className="small text-secondary">
              Creates <strong>Pending</strong> payroll entries for all active staff &amp; receptionists missing a record for the chosen month (using each member&apos;s latest base salary).
            </p>
            <form onSubmit={handleGenerateMonth}>
              <label className="form-label small fw-semibold">Payroll Month</label>
              <input
                type="month"
                className="form-control mb-3"
                value={genMonth}
                onChange={(e) => setGenMonth(e.target.value)}
                required
              />
              <div className="d-flex justify-content-end gap-2">
                <button type="button" className="btn btn-light border btn-sm" onClick={() => setGenOpen(false)}>Cancel</button>
                <button type="submit" className="btn qp-btn-primary btn-sm" disabled={generating}>
                  {generating ? 'Generating...' : 'Generate Payroll'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Credit Confirm Modal */}
      <ConfirmModal
        open={bulkCreditOpen}
        title="Credit all pending salaries?"
        message={`This will atomically credit ${totals.pendingCount} pending salary record(s)${monthFilter ? ` for ${monthFilter}` : ''}, totaling ${formatINR(totals.pendingAmount)}, and notify each team member.`}
        confirmLabel="Credit All Pending"
        confirmVariant="success"
        loading={bulkCrediting}
        onConfirm={handleBulkCredit}
        onCancel={() => setBulkCreditOpen(false)}
      />

      {/* Printable Payslip Modal */}
      {payslipTarget && (
        <div className="qp-modal-backdrop" role="dialog" aria-modal="true">
          <div className="qp-card qp-modal-dialog p-4 shadow-lg" style={{ maxWidth: '520px' }}>
            <div className="d-flex align-items-start justify-content-between border-bottom pb-3 mb-3">
              <div>
                <h5 className="fw-bold mb-0">{orgName} — Payslip</h5>
                <div className="small text-secondary">Salary Month: <strong>{payslipTarget.month}</strong></div>
              </div>
              <button type="button" className="btn btn-sm btn-light qp-no-print" onClick={() => setPayslipTarget(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="row g-2 small mb-3">
              <div className="col-6">
                <div className="text-secondary">Employee</div>
                <div className="fw-semibold">{payslipTarget.staffId?.name || 'Team Member'}</div>
              </div>
              <div className="col-6 text-end">
                <div className="text-secondary">Email</div>
                <div>{payslipTarget.staffId?.email || '—'}</div>
              </div>
              <div className="col-6">
                <div className="text-secondary">Status</div>
                <span className={`badge rounded-pill ${payslipTarget.status === 'Credited' ? 'qp-badge-completed' : 'qp-badge-waiting'}`}>
                  {payslipTarget.status}
                </span>
              </div>
              <div className="col-6 text-end">
                <div className="text-secondary">Reference #</div>
                <div className="font-monospace">{payslipTarget.transactionRef || 'Pending'}</div>
              </div>
            </div>
            <table className="table table-bordered table-sm small mb-3">
              <tbody>
                <tr><td>Base Salary</td><td className="text-end">{formatINR(payslipTarget.baseSalary)}</td></tr>
                <tr><td>Bonus</td><td className="text-end text-success">+{formatINR(payslipTarget.bonus)}</td></tr>
                <tr><td>Deductions</td><td className="text-end text-danger">−{formatINR(payslipTarget.deductions)}</td></tr>
                <tr className="table-light fw-bold">
                  <td>Net Pay</td>
                  <td className="text-end text-primary">{formatINR(payslipTarget.netSalary)}</td>
                </tr>
              </tbody>
            </table>
            {payslipTarget.notes && (
              <div className="small text-secondary mb-3">
                <strong>Notes:</strong> {payslipTarget.notes}
              </div>
            )}
            <div className="small text-secondary mb-3">
              {payslipTarget.creditedAt
                ? `Credited on ${formatDateTime(payslipTarget.creditedAt)}`
                : 'Awaiting payout confirmation'}
            </div>
            <div className="d-flex justify-content-end gap-2 qp-no-print">
              <button type="button" className="btn btn-light border btn-sm" onClick={() => setPayslipTarget(null)}>Close</button>
              <button
                type="button"
                className="btn qp-btn-primary btn-sm d-inline-flex align-items-center gap-1"
                onClick={() => window.print()}
              >
                <Printer size={14} />
                <span>Print Payslip</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
