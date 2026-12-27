import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  BellRing,
  CalendarOff,
  CheckCircle2,
  Megaphone,
  Play,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Users,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocket } from '../../context/SocketContext.jsx';
import { StatusBadge } from '../../components/StatusBadge.jsx';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import {
  EmptyState,
  ErrorAlert,
  LoadingState,
  SuccessAlert,
} from '../../components/States.jsx';
import {
  formatSlotLabel,
  formatTimeOnly,
  getTodayDateInput,
} from '../../utils/format.js';

export default function StaffQueuePage() {
  const { user } = useAuth();
  const { socket, connected, joinServiceRoom, leaveServiceRoom } = useSocket();
  const [searchParams, setSearchParams] = useSearchParams();
  const [services, setServices] = useState([]);
  const [selectedServiceId, setSelectedServiceId] = useState(
    searchParams.get('serviceId') || ''
  );
  const [queueDate, setQueueDate] = useState(getTodayDateInput());
  const [counterLabel, setCounterLabel] = useState(
    () => localStorage.getItem('queuepilot_counter_label') || ''
  );
  const [board, setBoard] = useState(null);
  const [loadingServices, setLoadingServices] = useState(true);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [skipTarget, setSkipTarget] = useState(null);
  const [releaseTarget, setReleaseTarget] = useState(null);

  useEffect(() => {
    const fetchServices = async () => {
      try {
        const { data } = await api.get('/queue/staff/services');
        const list = data.data.services || [];
        setServices(list);
        if (!selectedServiceId && list.length > 0) {
          setSelectedServiceId(list[0]._id);
        }
      } catch (err) {
        setError(getApiErrorMessage(err, 'Failed to load assigned services.'));
      } finally {
        setLoadingServices(false);
      }
    };
    fetchServices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadBoard = useCallback(async () => {
    if (!selectedServiceId) return;
    setLoadingBoard(true);
    setError('');
    try {
      const { data } = await api.get(`/queue/staff/${selectedServiceId}`, {
        params: { date: queueDate },
      });
      setBoard(data.data);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load queue.'));
    } finally {
      setLoadingBoard(false);
    }
  }, [selectedServiceId, queueDate]);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  useEffect(() => {
    if (!socket || !selectedServiceId || !queueDate) return undefined;
    joinServiceRoom(selectedServiceId, queueDate);

    const handleUpdate = (event) => {
      if (
        String(event?.serviceId) === String(selectedServiceId) &&
        event?.queueDate === queueDate
      ) {
        loadBoard();
      }
    };
    socket.on('queue:updated', handleUpdate);

    return () => {
      socket.off('queue:updated', handleUpdate);
      leaveServiceRoom(selectedServiceId, queueDate);
    };
  }, [socket, selectedServiceId, queueDate, joinServiceRoom, leaveServiceRoom, loadBoard]);

  useEffect(() => {
    if (connected || !selectedServiceId) return undefined;
    const timer = setInterval(() => loadBoard(), 15000);
    return () => clearInterval(timer);
  }, [connected, selectedServiceId, loadBoard]);

  const handleServiceChange = (id) => {
    setSelectedServiceId(id);
    setSearchParams({ serviceId: id });
  };

  const handleCallNext = async () => {
    if (!selectedServiceId) return;
    setBusyId('call-next');
    setError('');
    setSuccess('');
    try {
      const cleanCounter = counterLabel.trim();
      localStorage.setItem('queuepilot_counter_label', cleanCounter);
      const { data } = await api.post(`/queue/staff/${selectedServiceId}/call-next`, {
        queueDate,
        counterLabel: cleanCounter,
      });
      setSuccess(data.message || 'Called next token.');
      await loadBoard();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not call next token.'));
    } finally {
      setBusyId('');
    }
  };

  const handleReannounce = async (tokenId) => {
    setBusyId(`reannounce-${tokenId}`);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.patch(`/queue/tokens/${tokenId}/reannounce`);
      setSuccess(data.message || 'Token re-announced!');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not re-announce token.'));
    } finally {
      setBusyId('');
    }
  };

  const handleTransition = async (tokenId, action) => {
    setBusyId(tokenId);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.patch(`/queue/tokens/${tokenId}/${action}`);
      setSuccess(data.message || 'Status updated.');
      setSkipTarget(null);
      setReleaseTarget(null);
      await loadBoard();
    } catch (err) {
      setError(getApiErrorMessage(err, `Failed to ${action} token.`));
      await loadBoard();
    } finally {
      setBusyId('');
    }
  };

  if (loadingServices) {
    return <LoadingState message="Loading your assigned services..." />;
  }

  if (services.length === 0) {
    return (
      <EmptyState
        title="No assigned services"
        message="Ask an administrator to assign you to a service before managing queues."
      />
    );
  }

  const currentStaffToken = board?.currentStaffToken || null;
  const myLeavesToday = board?.myLeavesToday || [];
  const eligibleWaitingCount = (board?.waiting || []).filter(
    (t) => !t.preferredStaffId || String(t.preferredStaffId._id) === String(user?._id)
  ).length;

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">Live Queue Board</h1>
          <p className="text-secondary small mb-0">
            Call, re-announce, serve, complete, or skip tokens safely for your assigned service.
          </p>
        </div>

        <div className="d-flex flex-wrap gap-2">
          <select
            className="form-select form-select-sm"
            style={{ width: '210px' }}
            value={selectedServiceId}
            onChange={(e) => handleServiceChange(e.target.value)}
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
          <input
            type="text"
            className="form-control form-control-sm"
            style={{ width: '130px' }}
            maxLength={40}
            placeholder="Counter # (opt.)"
            value={counterLabel}
            onChange={(e) => setCounterLabel(e.target.value)}
            title="Shown to customers when you call their token"
          />
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={loadBoard}
            disabled={loadingBoard}
          >
            <RefreshCw size={15} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            className="btn qp-btn-primary btn-sm d-inline-flex align-items-center gap-1"
            onClick={handleCallNext}
            disabled={
              busyId === 'call-next' ||
              eligibleWaitingCount === 0 ||
              Boolean(currentStaffToken)
            }
            title={
              currentStaffToken
                ? `Finish ${currentStaffToken.displayCode} first`
                : eligibleWaitingCount === 0
                  ? 'No eligible waiting tokens for you'
                  : 'Call next waiting token'
            }
          >
            <BellRing size={15} />
            <span>
              {busyId === 'call-next'
                ? 'Calling...'
                : `Call Next (${eligibleWaitingCount})`}
            </span>
          </button>
        </div>
      </div>

      {myLeavesToday.length > 0 && (
        <div className="alert alert-warning py-2 px-3 small d-flex align-items-start gap-2 mb-3">
          <CalendarOff size={16} className="flex-shrink-0 mt-1" />
          <div>
            <strong>Leave scheduled on {queueDate}:</strong>{' '}
            {myLeavesToday
              .map((lv) => `${lv.windowLabel}${lv.reason ? ` (${lv.reason})` : ''}`)
              .join(', ')}
            . Please release or complete active tokens before your leave window starts.
          </div>
        </div>
      )}

      {currentStaffToken && (
        <div className="alert alert-info py-2 px-3 small d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
          <div className="d-flex align-items-center gap-2">
            <AlertCircle size={16} className="flex-shrink-0" />
            <span>
              You are currently handling <strong>{currentStaffToken.displayCode}</strong> ({currentStaffToken.status}
              {currentStaffToken.serviceId?.name ? ` • ${currentStaffToken.serviceId.name}` : ''}).
              Complete or skip it before calling the next token.
            </span>
          </div>
          {String(currentStaffToken.serviceId?._id) !== String(selectedServiceId) && (
            <button
              type="button"
              className="btn btn-sm btn-outline-primary"
              onClick={() => handleServiceChange(currentStaffToken.serviceId._id)}
            >
              Switch to {currentStaffToken.serviceId.code}
            </button>
          )}
        </div>
      )}

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessAlert message={success} onDismiss={() => setSuccess('')} />

      {loadingBoard && !board ? (
        <LoadingState message="Loading queue board..." />
      ) : (
        <div className="row g-3">
          {/* Serving & Called */}
          <div className="col-lg-5 d-flex flex-column gap-3">
            <div className="qp-card p-3 p-md-4">
              <div className="d-flex align-items-center justify-content-between mb-3">
                <h2 className="h6 fw-bold mb-0">Currently Serving</h2>
                <span className="badge rounded-pill qp-badge-serving">
                  {board?.serving?.length || 0}
                </span>
              </div>
              {board?.serving?.length ? (
                <div className="d-flex flex-column gap-2">
                  {board.serving.map((token) => (
                    <div key={token._id} className="border rounded-3 p-3 bg-light">
                      <div className="d-flex align-items-start justify-content-between gap-2 mb-2">
                        <div>
                          <span className="qp-token-chip">{token.displayCode}</span>
                          <div className="fw-semibold mt-1">{token.customerId?.name || 'Customer'}</div>
                          <div className="text-secondary small">
                            {token.customerId?.phone || token.customerId?.email || ''}
                            {token.counterLabel ? ` • ${token.counterLabel}` : ''}
                          </div>
                          {token.appointmentId?.notes && (
                            <div className="text-secondary small mt-1 fst-italic">
                              “{token.appointmentId.notes}”
                            </div>
                          )}
                        </div>
                        <StatusBadge status={token.status} />
                      </div>
                      <div className="d-flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="btn btn-success btn-sm flex-grow-1 d-inline-flex align-items-center justify-content-center gap-1"
                          disabled={busyId === token._id}
                          onClick={() => handleTransition(token._id, 'complete')}
                        >
                          <CheckCircle2 size={15} />
                          <span>{busyId === token._id ? 'Completing...' : 'Complete Service'}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                          disabled={busyId === token._id}
                          onClick={() => setReleaseTarget(token)}
                          title="Shift handover: return token to Waiting queue"
                        >
                          <RotateCcw size={14} />
                          <span>Release</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-secondary small mb-0">No token currently being served.</p>
              )}
            </div>

            <div className="qp-card p-3 p-md-4">
              <div className="d-flex align-items-center justify-content-between mb-3">
                <h2 className="h6 fw-bold mb-0">Called — Awaiting Customer</h2>
                <span className="badge rounded-pill qp-badge-called">
                  {board?.called?.length || 0}
                </span>
              </div>
              {board?.called?.length ? (
                <div className="d-flex flex-column gap-2">
                  {board.called.map((token) => (
                    <div key={token._id} className="border rounded-3 p-3">
                      <div className="d-flex align-items-start justify-content-between gap-2 mb-2">
                        <div>
                          <span className="qp-token-chip">{token.displayCode}</span>
                          <div className="fw-semibold mt-1">{token.customerId?.name || 'Customer'}</div>
                          <div className="text-secondary small">
                            Called at {formatTimeOnly(token.calledAt)}
                            {token.counterLabel ? ` • ${token.counterLabel}` : ''}
                          </div>
                        </div>
                        <StatusBadge status={token.status} />
                      </div>
                      <div className="d-flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="btn qp-btn-primary btn-sm flex-grow-1 d-inline-flex align-items-center justify-content-center gap-1"
                          disabled={busyId === token._id}
                          onClick={() => handleTransition(token._id, 'serve')}
                        >
                          <Play size={14} />
                          <span>Start Serving</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
                          disabled={busyId === `reannounce-${token._id}`}
                          onClick={() => handleReannounce(token._id)}
                          title="Send another live alert & chime to customer"
                        >
                          <Megaphone size={14} />
                          <span>Call Again</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                          disabled={busyId === token._id}
                          onClick={() => setSkipTarget(token)}
                        >
                          <SkipForward size={14} />
                          <span>Skip</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                          disabled={busyId === token._id}
                          onClick={() => setReleaseTarget(token)}
                          title="Shift handover: return token to Waiting queue"
                        >
                          <RotateCcw size={14} />
                          <span>Release</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-secondary small mb-0">No called tokens right now.</p>
              )}
            </div>
          </div>

          {/* Waiting Queue */}
          <div className="col-lg-7">
            <div className="qp-card overflow-hidden h-100">
              <div className="d-flex align-items-center justify-content-between p-3 p-md-4 border-bottom">
                <div className="d-flex align-items-center gap-2">
                  <Users size={18} className="text-primary" />
                  <h2 className="h6 fw-bold mb-0">Waiting Queue</h2>
                </div>
                <div className="d-flex gap-2">
                  <span className="badge rounded-pill qp-badge-waiting">
                    {board?.waiting?.length || 0} total
                  </span>
                  <span className="badge rounded-pill qp-badge-called">
                    {eligibleWaitingCount} for you
                  </span>
                </div>
              </div>
              {board?.waiting?.length ? (
                <div className="table-responsive">
                  <table className="table table-hover mb-0 small">
                    <thead className="table-light">
                      <tr>
                        <th>#</th>
                        <th>Token</th>
                        <th>Customer & Notes</th>
                        <th>Slot</th>
                        <th>Contact</th>
                      </tr>
                    </thead>
                    <tbody>
                      {board.waiting.map((token, idx) => {
                        const forOther =
                          token.preferredStaffId &&
                          String(token.preferredStaffId._id) !== String(user?._id);
                        return (
                          <tr key={token._id} className={forOther ? 'opacity-75' : ''}>
                            <td className="text-secondary">{idx + 1}</td>
                            <td>
                              <span className="qp-token-chip">{token.displayCode}</span>
                            </td>
                            <td className="fw-medium">
                              <div>{token.customerId?.name || 'Customer'}</div>
                              {token.preferredStaffId?.name && (
                                <div
                                  className={forOther ? 'text-warning' : 'text-primary'}
                                  style={{ fontSize: '0.72rem' }}
                                >
                                  {forOther
                                    ? `Reserved for ${token.preferredStaffId.name}`
                                    : `Requested you`}
                                </div>
                              )}
                              {token.appointmentId?.notes && (
                                <div
                                  className="text-secondary fw-normal text-truncate"
                                  style={{ maxWidth: '220px', fontSize: '0.74rem' }}
                                >
                                  {token.appointmentId.notes}
                                </div>
                              )}
                            </td>
                            <td className="text-nowrap">
                              {token.appointmentId?.timeSlot
                                ? formatSlotLabel(token.appointmentId.timeSlot)
                                : formatTimeOnly(token.createdAt)}
                            </td>
                            <td className="text-secondary">
                              {token.customerId?.phone || token.customerId?.email || '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-5 text-center text-secondary small">
                  Queue is empty for {queueDate}.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(skipTarget)}
        title="Skip this token?"
        message={
          skipTarget
            ? `Token ${skipTarget.displayCode} (${skipTarget.customerId?.name || 'Customer'}) will be marked as Skipped.`
            : ''
        }
        confirmLabel="Yes, skip"
        confirmVariant="warning"
        loading={Boolean(skipTarget && busyId === skipTarget._id)}
        onConfirm={() => skipTarget && handleTransition(skipTarget._id, 'skip')}
        onCancel={() => setSkipTarget(null)}
      />

      <ConfirmModal
        open={Boolean(releaseTarget)}
        title="Release token back to queue?"
        message={
          releaseTarget
            ? `Token ${releaseTarget.displayCode} (${releaseTarget.customerId?.name || 'Customer'}) will return to the Waiting queue for another staff member to pick up. The customer will be notified.`
            : ''
        }
        confirmLabel="Release to Queue"
        confirmVariant="primary"
        loading={Boolean(releaseTarget && busyId === releaseTarget._id)}
        onConfirm={() => releaseTarget && handleTransition(releaseTarget._id, 'release')}
        onCancel={() => setReleaseTarget(null)}
      />
    </div>
  );
}
