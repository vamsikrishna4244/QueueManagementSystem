import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  IndianRupee,
  Printer,
  Wallet,
  X,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import StatCard from '../../components/StatCard.jsx';
import { EmptyState, ErrorAlert, LoadingState } from '../../components/States.jsx';
import { formatDateTime } from '../../utils/format.js';
import { downloadCsv } from '../../utils/csv.js';

const formatINR = (amount) =>
  `₹${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function StaffSalaryPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [payslip, setPayslip] = useState(null);

  const loadSalaries = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/salaries/my');
      setData(res.data.data);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load salary history.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSalaries();
  }, [loadSalaries]);

  const handleExportCsv = () => {
    const header = [
      'Month',
      'Base Salary',
      'Bonus',
      'Deductions',
      'Net Salary',
      'Status',
      'Credited On (Date & Time)',
      'Transaction Ref',
      'Notes',
    ];
    const rows = (data?.salaries || []).map((s) => [
      s.month,
      s.baseSalary,
      s.bonus,
      s.deductions,
      s.netSalary,
      s.status,
      s.creditedAt ? formatDateTime(s.creditedAt) : 'Not credited yet',
      s.transactionRef || '',
      s.notes || '',
    ]);
    downloadCsv('queuepilot-salary-history.csv', header, rows);
  };

  const summary = data?.summary;
  const salaries = data?.salaries || [];

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">My Salary & Payout History</h1>
          <p className="text-secondary small mb-0">
            Track monthly salary, credited status, exact credit date & time, and download payslips.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
          onClick={handleExportCsv}
          disabled={salaries.length === 0}
        >
          <Download size={14} />
          <span>Download Salary CSV</span>
        </button>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />

      {loading ? (
        <LoadingState message="Loading salary history..." />
      ) : (
        <>
          <div className="row g-3 mb-4">
            <div className="col-sm-6 col-xl-3">
              <StatCard
                label="Latest Net Salary"
                value={formatINR(summary?.latestNetSalary)}
                subtext={summary?.latestMonth ? `Month: ${summary.latestMonth}` : 'No records yet'}
                icon={IndianRupee}
                iconBg="#eef2ff"
                iconColor="#4f46e5"
              />
            </div>
            <div className="col-sm-6 col-xl-3">
              <StatCard
                label="Total Credited"
                value={formatINR(summary?.totalCredited)}
                subtext={`${summary?.creditedCount ?? 0} payout(s) received`}
                icon={Wallet}
                iconBg="#dcfce7"
                iconColor="#15803d"
              />
            </div>
            <div className="col-sm-6 col-xl-3">
              <StatCard
                label="Last Credited"
                value={summary?.lastCreditedAt ? formatDateTime(summary.lastCreditedAt).split(',')[0] : '—'}
                subtext={summary?.lastCreditedAt ? formatDateTime(summary.lastCreditedAt) : 'Not credited yet'}
                icon={CheckCircle2}
                iconBg="#eff6ff"
                iconColor="#2563eb"
              />
            </div>
            <div className="col-sm-6 col-xl-3">
              <StatCard
                label="Pending Months"
                value={summary?.pendingCount ?? 0}
                subtext="Awaiting payout"
                icon={Clock}
                iconBg="#fef3c7"
                iconColor="#b45309"
              />
            </div>
          </div>

          {salaries.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title="No salary records yet"
              message="Your monthly salary records will appear here once added by Admin."
            />
          ) : (
            <div className="qp-card overflow-hidden">
              <div className="table-responsive">
                <table className="table table-hover mb-0 small">
                  <thead className="table-light">
                    <tr>
                      <th>Month</th>
                      <th>Base</th>
                      <th>Bonus</th>
                      <th>Deductions</th>
                      <th>Net Salary</th>
                      <th>Status</th>
                      <th>Credited Date & Time</th>
                      <th>Ref #</th>
                      <th className="text-end">Payslip</th>
                    </tr>
                  </thead>
                  <tbody>
                    {salaries.map((sal) => (
                      <tr key={sal._id}>
                        <td className="fw-semibold">{sal.month}</td>
                        <td>{formatINR(sal.baseSalary)}</td>
                        <td className="text-success">+{formatINR(sal.bonus)}</td>
                        <td className="text-danger">−{formatINR(sal.deductions)}</td>
                        <td className="fw-bold">{formatINR(sal.netSalary)}</td>
                        <td>
                          <span
                            className={`badge rounded-pill px-2 py-1 ${
                              sal.status === 'Credited'
                                ? 'qp-badge-completed'
                                : 'qp-badge-waiting'
                            }`}
                          >
                            {sal.status}
                          </span>
                        </td>
                        <td className="text-secondary text-nowrap">
                          {sal.creditedAt ? formatDateTime(sal.creditedAt) : 'Not credited yet'}
                        </td>
                        <td className="font-monospace small text-secondary">
                          {sal.transactionRef || '—'}
                        </td>
                        <td className="text-end">
                          <button
                            type="button"
                            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
                            onClick={() => setPayslip(sal)}
                          >
                            <Printer size={13} />
                            <span>Slip</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Printable Payslip Modal */}
      {payslip && (
        <div className="qp-modal-backdrop" role="dialog" aria-modal="true">
          <div className="qp-card qp-modal-dialog p-4 shadow-lg" style={{ maxWidth: '460px' }}>
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold mb-0">Salary Payslip — {payslip.month}</h5>
              <button
                type="button"
                className="btn btn-sm btn-light"
                onClick={() => setPayslip(null)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="bg-light border rounded-3 p-3 small mb-4">
              <div className="d-flex justify-content-between py-1">
                <span className="text-secondary">Base Salary</span>
                <span className="fw-semibold">{formatINR(payslip.baseSalary)}</span>
              </div>
              <div className="d-flex justify-content-between py-1">
                <span className="text-secondary">Bonus</span>
                <span className="text-success fw-semibold">+{formatINR(payslip.bonus)}</span>
              </div>
              <div className="d-flex justify-content-between py-1">
                <span className="text-secondary">Deductions</span>
                <span className="text-danger fw-semibold">−{formatINR(payslip.deductions)}</span>
              </div>
              <div className="d-flex justify-content-between py-2 mt-2 border-top fs-6">
                <span className="fw-bold">Net Salary</span>
                <span className="fw-bold text-primary">{formatINR(payslip.netSalary)}</span>
              </div>
              <div className="border-top pt-2 mt-2 text-secondary">
                <div>Status: <strong className="text-dark">{payslip.status}</strong></div>
                <div>
                  Credited On:{' '}
                  <strong className="text-dark">
                    {payslip.creditedAt ? formatDateTime(payslip.creditedAt) : 'Pending payout'}
                  </strong>
                </div>
                {payslip.transactionRef && (
                  <div>
                    Transaction Ref:{' '}
                    <strong className="font-monospace text-dark">{payslip.transactionRef}</strong>
                  </div>
                )}
                {payslip.notes && <div className="mt-1">Notes: {payslip.notes}</div>}
              </div>
            </div>

            <div className="d-flex justify-content-end gap-2">
              <button
                type="button"
                className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
                onClick={() => window.print()}
              >
                <Printer size={14} />
                <span>Print</span>
              </button>
              <button
                type="button"
                className="btn qp-btn-primary btn-sm"
                onClick={() => setPayslip(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
