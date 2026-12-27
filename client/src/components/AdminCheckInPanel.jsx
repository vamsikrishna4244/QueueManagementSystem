import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  MonitorCheck,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../services/api.js';
import { formatDateTime } from '../utils/format.js';
import { DESK_TOKEN_STORAGE_KEY } from './DeskCheckInCard.jsx';

export default function AdminCheckInPanel({ onReviewed }) {
  const [requests, setRequests] = useState([]);
  const [devices, setDevices] = useState([]);
  const [ipRestrictionActive, setIpRestrictionActive] = useState(false);
  const [label, setLabel] = useState('Main Reception Desk PC');
  const [generatedCode, setGeneratedCode] = useState(null);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [reqRes, devRes] = await Promise.all([
        api.get('/check-in-requests'),
        api.get('/check-in-requests/devices'),
      ]);
      setRequests(reqRes.data.data.requests || []);
      setDevices(devRes.data.data.devices || []);
      setIpRestrictionActive(Boolean(devRes.data.data.ipRestrictionActive));
    } catch {
      // Quiet fallback if unauthorized
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleGenerateCode = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusyId('gen');
    try {
      const { data } = await api.post('/check-in-requests/devices', { label: label.trim() });
      setGeneratedCode({
        code: data.data.enrollCode,
        label: data.data.device.label,
        expiresAt: data.data.expiresAt,
      });
      setSuccess(data.message);
      await loadData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not generate enrollment code.'));
    } finally {
      setBusyId('');
    }
  };

  const handleBindCurrentBrowser = async () => {
    if (!generatedCode?.code) return;
    setError('');
    setSuccess('');
    setBusyId('bind-here');
    try {
      const { data } = await api.post('/check-in-requests/bind-device', {
        enrollCode: generatedCode.code,
      });
      localStorage.setItem(DESK_TOKEN_STORAGE_KEY, data.data.deviceToken);
      setSuccess(`This browser is now authorized as "${data.data.device.label}".`);
      setGeneratedCode(null);
      await loadData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to bind current browser.'));
    } finally {
      setBusyId('');
    }
  };

  const handleRevoke = async (device) => {
    setError('');
    setSuccess('');
    setBusyId(`rev-${device._id}`);
    try {
      const { data } = await api.patch(`/check-in-requests/devices/${device._id}/revoke`);
      setSuccess(data.message);
      await loadData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to revoke device.'));
    } finally {
      setBusyId('');
    }
  };

  const handleReview = async (reqId, decision) => {
    setError('');
    setSuccess('');
    setBusyId(`${reqId}-${decision}`);
    try {
      const reviewNote =
        decision === 'Rejected'
          ? window.prompt('Optional rejection reason:') || ''
          : '';
      const { data } = await api.patch(`/check-in-requests/${reqId}/review`, {
        decision,
        reviewNote,
      });
      setSuccess(data.message);
      await loadData();
      if (onReviewed) onReviewed();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to review request.'));
    } finally {
      setBusyId('');
    }
  };

  const pendingRequests = requests.filter((r) => r.status === 'Pending');

  return (
    <div className="d-flex flex-column gap-3 mb-4 qp-no-print">
      {error && <div className="alert alert-danger py-2 px-3 small mb-0">{error}</div>}
      {success && <div className="alert alert-success py-2 px-3 small mb-0">{success}</div>}

      {/* Pending Receptionist Check-In Approvals */}
      <div className="qp-card overflow-hidden">
        <div className="px-3 py-2 bg-light border-bottom d-flex flex-wrap align-items-center justify-content-between gap-2">
          <div className="d-flex align-items-center gap-2">
            <ShieldAlert size={16} className="text-primary" />
            <span className="fw-bold small">Receptionist Check-In Requests</span>
            {pendingRequests.length > 0 && (
              <span className="badge rounded-pill bg-danger">{pendingRequests.length} pending</span>
            )}
          </div>
          <span className="text-secondary" style={{ fontSize: '0.72rem' }}>
            Only requests from authorized Front Desk devices appear here
          </span>
        </div>

        {requests.length === 0 ? (
          <div className="p-3 text-secondary small">No check-in requests yet.</div>
        ) : (
          <div className="table-responsive">
            <table className="table table-hover mb-0 small">
              <thead className="table-light">
                <tr>
                  <th>Receptionist</th>
                  <th>Date & Time</th>
                  <th>Authorized Device</th>
                  <th>Note</th>
                  <th>Status</th>
                  <th className="text-end">Decision</th>
                </tr>
              </thead>
              <tbody>
                {requests.slice(0, 10).map((r) => (
                  <tr key={r._id}>
                    <td>
                      <div className="fw-semibold">{r.staffId?.name || 'Receptionist'}</div>
                      <div className="text-secondary" style={{ fontSize: '0.7rem' }}>
                        {r.staffId?.email || ''}
                      </div>
                    </td>
                    <td className="text-nowrap">
                      <div className="fw-semibold">{r.date}</div>
                      <div className="text-secondary" style={{ fontSize: '0.7rem' }}>
                        {formatDateTime(r.createdAt)}
                      </div>
                    </td>
                    <td>
                      <span className="badge rounded-pill qp-badge-completed">
                        {r.deviceLabel || 'Front Desk'}
                      </span>
                      <div className="text-secondary" style={{ fontSize: '0.68rem' }}>
                        IP: {r.requestIp || '—'}
                      </div>
                    </td>
                    <td className="text-secondary">{r.note || '—'}</td>
                    <td>
                      <span
                        className={`badge rounded-pill px-2 py-1 ${
                          r.status === 'Approved'
                            ? 'qp-badge-completed'
                            : r.status === 'Rejected'
                              ? 'qp-badge-cancelled'
                              : 'qp-badge-waiting'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="text-end">
                      {r.status === 'Pending' ? (
                        <div className="d-inline-flex gap-1">
                          <button
                            type="button"
                            className="btn btn-outline-success btn-sm d-inline-flex align-items-center gap-1"
                            disabled={busyId === `${r._id}-Approved`}
                            onClick={() => handleReview(r._id, 'Approved')}
                          >
                            <CheckCircle2 size={13} />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-danger btn-sm d-inline-flex align-items-center gap-1"
                            disabled={busyId === `${r._id}-Rejected`}
                            onClick={() => handleReview(r._id, 'Rejected')}
                          >
                            <XCircle size={13} />
                            <span>Reject</span>
                          </button>
                        </div>
                      ) : (
                        <span className="text-secondary" style={{ fontSize: '0.72rem' }}>
                          {r.reviewedBy?.name || 'Admin'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Authorized Front-Desk Devices Manager */}
      <div className="qp-card p-3">
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
          <div className="d-flex align-items-center gap-2">
            <MonitorCheck size={16} className="text-primary" />
            <span className="fw-bold small">Authorized Front-Desk Devices</span>
          </div>
          <span className="text-secondary" style={{ fontSize: '0.72rem' }}>
            IP Allowlist: {ipRestrictionActive ? 'Active' : 'Optional (set ALLOWED_DESK_IPS in .env)'}
          </span>
        </div>

        <form onSubmit={handleGenerateCode} className="d-flex flex-wrap gap-2 mb-3">
          <input
            type="text"
            className="form-control form-control-sm"
            style={{ maxWidth: '250px' }}
            placeholder="Device label (e.g. Main Desk PC)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            required
          />
          <button
            type="submit"
            className="btn qp-btn-primary btn-sm d-inline-flex align-items-center gap-1"
            disabled={busyId === 'gen'}
          >
            <KeyRound size={14} />
            <span>{busyId === 'gen' ? 'Generating...' : 'Generate One-Time Desk Code'}</span>
          </button>
        </form>

        {generatedCode && (
          <div className="alert alert-info py-2 px-3 small mb-3">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div>
                One-time code for <strong>{generatedCode.label}</strong>:{' '}
                <code className="fw-bold fs-6 ms-1">{generatedCode.code}</code>
                <span className="text-secondary ms-2">(expires in 15 min, single-use)</span>
              </div>
              <div className="d-flex gap-2">
                <button
                  type="button"
                  className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
                  onClick={() => navigator.clipboard?.writeText(generatedCode.code)}
                >
                  <Copy size={13} />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busyId === 'bind-here'}
                  onClick={handleBindCurrentBrowser}
                >
                  Authorize This Browser Now
                </button>
              </div>
            </div>
          </div>
        )}

        {devices.length === 0 ? (
          <div className="text-secondary small">
            No Front Desk devices registered yet. Generate a one-time code to bind the Reception PC.
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table table-sm mb-0 small">
              <thead className="table-light">
                <tr>
                  <th>Device Label</th>
                  <th>Status</th>
                  <th>Last Used</th>
                  <th>Last IP</th>
                  <th className="text-end">Action</th>
                </tr>
              </thead>
              <tbody>
                {devices.map((d) => {
                  const statusText = !d.isActive
                    ? 'Revoked'
                    : d.boundAt
                      ? 'Active'
                      : 'Pending Code';
                  return (
                    <tr key={d._id}>
                      <td className="fw-semibold">{d.label}</td>
                      <td>
                        <span
                          className={`badge rounded-pill ${
                            statusText === 'Active'
                              ? 'qp-badge-completed'
                              : statusText === 'Revoked'
                                ? 'qp-badge-cancelled'
                                : 'qp-badge-waiting'
                          }`}
                        >
                          {statusText}
                        </span>
                      </td>
                      <td className="text-secondary">{d.lastUsedAt ? formatDateTime(d.lastUsedAt) : '—'}</td>
                      <td className="text-secondary">{d.lastIp || '—'}</td>
                      <td className="text-end">
                        {d.isActive ? (
                          <button
                            type="button"
                            className="btn btn-outline-danger btn-sm py-0 px-2 d-inline-flex align-items-center gap-1"
                            disabled={busyId === `rev-${d._id}`}
                            onClick={() => handleRevoke(d)}
                          >
                            <Trash2 size={12} />
                            <span>Revoke</span>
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
        )}
      </div>
    </div>
  );
}
