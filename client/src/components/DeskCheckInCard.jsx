import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  KeyRound,
  MonitorCheck,
  MonitorOff,
  Send,
  XCircle,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../services/api.js';
import { formatTimeOnly } from '../utils/format.js';

export const DESK_TOKEN_STORAGE_KEY = 'queuepilot_desk_device_token';

export default function DeskCheckInCard({ onApproved }) {
  const [status, setStatus] = useState(null);
  const [myData, setMyData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState('');
  const [enrollCode, setEnrollCode] = useState('');
  const [showBindForm, setShowBindForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [devRes, reqRes] = await Promise.all([
        api.get('/check-in-requests/device-status'),
        api.get('/check-in-requests/my'),
      ]);
      setStatus(devRes.data.data);
      setMyData(reqRes.data.data);
    } catch {
      // Keep quiet on transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleBindDevice = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const { data } = await api.post('/check-in-requests/bind-device', {
        enrollCode: enrollCode.trim().toUpperCase(),
      });
      localStorage.setItem(DESK_TOKEN_STORAGE_KEY, data.data.deviceToken);
      setSuccess(data.message || 'This browser is now authorized as a Front Desk device.');
      setEnrollCode('');
      setShowBindForm(false);
      await loadAll();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Invalid or expired enrollment code.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSendRequest = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const { data } = await api.post('/check-in-requests', { note: note.trim() });
      setSuccess(data.message || 'Check-in request sent.');
      setNote('');
      await loadAll();
      if (onApproved) onApproved();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not send check-in request.'));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return null;

  const authorized = Boolean(status?.authorized);
  const deviceLabel = status?.device?.label || '';
  const todayReq = myData?.todayRequest || null;

  return (
    <div
      className={`qp-card p-3 p-md-4 mb-4 border ${
        authorized ? 'border-success-subtle' : 'border-warning-subtle'
      }`}
    >
      <div className="d-flex flex-wrap align-items-start justify-content-between gap-3">
        <div className="d-flex align-items-start gap-3">
          <div
            className="qp-stat-icon flex-shrink-0"
            style={{
              backgroundColor: authorized ? '#dcfce7' : '#fef3c7',
              color: authorized ? '#15803d' : '#b45309',
            }}
          >
            {authorized ? <MonitorCheck size={20} /> : <MonitorOff size={20} />}
          </div>
          <div>
            <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
              <h2 className="h6 fw-bold mb-0">My Front-Desk Check-In Request</h2>
              <span
                className={`badge rounded-pill ${
                  authorized ? 'qp-badge-completed' : 'qp-badge-waiting'
                }`}
              >
                {authorized ? `Authorized: ${deviceLabel}` : 'Unauthorized Device'}
              </span>
            </div>
            <p className="text-secondary small mb-0">
              {authorized
                ? 'Send a check-in request for today from this authorized Front Desk computer. Admin will approve it.'
                : 'For security, check-in requests are blocked on personal phones/laptops and allowed ONLY from the registered Front Desk computer.'}
            </p>
          </div>
        </div>

        {!authorized && (
          <button
            type="button"
            className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
            onClick={() => setShowBindForm((v) => !v)}
          >
            <KeyRound size={14} />
            <span>{showBindForm ? 'Hide Code Form' : 'Authorize This Desk PC'}</span>
          </button>
        )}
      </div>

      {error && (
        <div className="alert alert-danger py-2 px-3 small mt-3 mb-0">{error}</div>
      )}
      {success && (
        <div className="alert alert-success py-2 px-3 small mt-3 mb-0">{success}</div>
      )}

      {!authorized && showBindForm && (
        <form onSubmit={handleBindDevice} className="mt-3 pt-3 border-top">
          <label className="form-label small fw-semibold">
            One-Time Enrollment Code (generated by Admin in Admin → Attendance)
          </label>
          <div className="d-flex flex-wrap gap-2">
            <input
              type="text"
              className="form-control form-control-sm"
              style={{ maxWidth: '240px', letterSpacing: '0.06em' }}
              placeholder="DESK-XXXX-XXXX"
              value={enrollCode}
              onChange={(e) => setEnrollCode(e.target.value.toUpperCase())}
              required
            />
            <button
              type="submit"
              className="btn qp-btn-primary btn-sm"
              disabled={busy || !enrollCode.trim()}
            >
              {busy ? 'Binding...' : 'Bind This Device'}
            </button>
          </div>
          <div className="text-secondary mt-1" style={{ fontSize: '0.72rem' }}>
            Each code works only once and expires in 15 minutes.
          </div>
        </form>
      )}

      {authorized && (
        <div className="mt-3 pt-3 border-top">
          {todayReq ? (
            <div className="d-flex flex-wrap align-items-center gap-2 small">
              {todayReq.status === 'Pending' && (
                <>
                  <Clock size={16} className="text-warning" />
                  <span>
                    Check-in request sent at <strong>{formatTimeOnly(todayReq.createdAt)}</strong>{' '}
                    from <strong>{todayReq.deviceLabel}</strong> —{' '}
                    <span className="badge rounded-pill qp-badge-waiting">Pending Admin Approval</span>
                  </span>
                </>
              )}
              {todayReq.status === 'Approved' && (
                <>
                  <CheckCircle2 size={16} className="text-success" />
                  <span>
                    Check-in <strong>Approved</strong> by{' '}
                    <strong>{todayReq.reviewedBy?.name || 'Admin'}</strong> at{' '}
                    {formatTimeOnly(todayReq.reviewedAt)}!
                  </span>
                </>
              )}
              {todayReq.status === 'Rejected' && (
                <>
                  <XCircle size={16} className="text-danger" />
                  <span>
                    Check-in request for today was <strong>Rejected</strong>
                    {todayReq.reviewNote ? ` (${todayReq.reviewNote})` : ''}. Contact Admin if needed.
                  </span>
                </>
              )}
            </div>
          ) : (
            <form onSubmit={handleSendRequest} className="d-flex flex-wrap align-items-center gap-2">
              <input
                type="text"
                className="form-control form-control-sm"
                style={{ maxWidth: '300px' }}
                maxLength={150}
                placeholder="Optional note (e.g. Arrived at front desk)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <button
                type="submit"
                className="btn qp-btn-primary btn-sm d-inline-flex align-items-center gap-1"
                disabled={busy}
              >
                <Send size={14} />
                <span>{busy ? 'Sending...' : 'Send Check-In Request'}</span>
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
