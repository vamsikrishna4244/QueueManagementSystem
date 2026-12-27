import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, CalendarDays, Download, Eye, Search, Star, X, XCircle } from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import { downloadCalendarInvite } from '../../utils/calendar.js';
import { downloadCsv } from '../../utils/csv.js';
import { StatusBadge } from '../../components/StatusBadge.jsx';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import {
  EmptyState,
  ErrorAlert,
  LoadingState,
  SuccessAlert,
} from '../../components/States.jsx';
import {
  formatDateTime,
  formatSlotLabel,
  getTodayDateInput,
} from '../../utils/format.js';

const STATUSES = ['', 'Waiting', 'Called', 'Serving', 'Completed', 'Skipped', 'Cancelled'];

export default function CustomerAppointmentsPage() {
  const [appointments, setAppointments] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchText, setSearchText] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [detailTarget, setDetailTarget] = useState(null);

  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  // Reschedule modal state
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState(getTodayDateInput());
  const [rescheduleStaffId, setRescheduleStaffId] = useState('');
  const [rescheduleSlot, setRescheduleSlot] = useState('');
  const [availability, setAvailability] = useState(null);
  const [loadingAvail, setLoadingAvail] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [rescheduleError, setRescheduleError] = useState('');

  // Rating modal state
  const [rateTarget, setRateTarget] = useState(null);
  const [ratingValue, setRatingValue] = useState(5);
  const [feedbackText, setFeedbackText] = useState('');
  const [receptionRatingValue, setReceptionRatingValue] = useState(5);
  const [receptionFeedbackText, setReceptionFeedbackText] = useState('');
  const [ratingSaving, setRatingSaving] = useState(false);

  const handleSubmitRating = async (e) => {
    e.preventDefault();
    if (!rateTarget) return;
    setRatingSaving(true);
    setError('');
    try {
      const { data } = await api.patch(`/appointments/${rateTarget._id}/rate`, {
        rating: ratingValue,
        feedback: feedbackText.trim(),
        ...(rateTarget.bookedBy
          ? {
              receptionRating: receptionRatingValue,
              receptionFeedback: receptionFeedbackText.trim(),
            }
          : {}),
      });
      setSuccess(data.message || 'Thank you for your feedback!');
      setRateTarget(null);
      setReceptionRatingValue(5);
      setReceptionFeedbackText('');
      loadAppointments();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not submit rating.'));
    } finally {
      setRatingSaving(false);
    }
  };

  const loadAppointments = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const { data } = await api.get('/appointments/my', {
        params: {
          page,
          limit: 10,
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(appliedSearch ? { search: appliedSearch } : {}),
          ...(startDate ? { startDate } : {}),
          ...(endDate ? { endDate } : {}),
        },
      });
      setAppointments(data.data.appointments || []);
      setPagination(data.data.pagination || { totalPages: 1, total: 0 });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load appointments.'));
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, appliedSearch, startDate, endDate]);

  const handleExportCsv = () => {
    if (!appointments.length) return;
    downloadCsv(
      `queuepilot-my-appointments-page${page}.csv`,
      ['Token', 'Service', 'Date', 'Slot', 'Preferred Staff', 'Status', 'Rating', 'Booked On'],
      appointments.map((a) => [
        a.tokenId?.displayCode || '',
        a.serviceId?.name || '',
        a.appointmentDate,
        a.timeSlot ? formatSlotLabel(a.timeSlot) : '',
        a.preferredStaffId?.name || 'Any',
        a.status,
        a.rating ? `${a.rating}/5` : '',
        formatDateTime(a.createdAt),
      ])
    );
  };

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  useEffect(() => {
    if (!rescheduleTarget || !rescheduleDate) return;
    const serviceId = rescheduleTarget.serviceId?._id;
    if (!serviceId) return;

    const loadAvail = async () => {
      setLoadingAvail(true);
      setRescheduleError('');
      try {
        const { data } = await api.get(`/services/${serviceId}/availability`, {
          params: {
            date: rescheduleDate,
            ...(rescheduleStaffId ? { staffId: rescheduleStaffId } : {}),
          },
        });
        setAvailability(data.data);
        const firstOpen = (data.data.slots || []).find((s) => s.available);
        setRescheduleSlot((prev) =>
          (data.data.slots || []).some((s) => s.slot === prev && s.available)
            ? prev
            : firstOpen?.slot || ''
        );
      } catch (err) {
        setRescheduleError(getApiErrorMessage(err, 'Could not load slots.'));
      } finally {
        setLoadingAvail(false);
      }
    };
    loadAvail();
  }, [rescheduleTarget, rescheduleDate, rescheduleStaffId]);

  const openReschedule = (appt) => {
    setRescheduleTarget(appt);
    setRescheduleDate(appt.appointmentDate >= getTodayDateInput() ? appt.appointmentDate : getTodayDateInput());
    setRescheduleStaffId(appt.preferredStaffId?._id || '');
    setRescheduleSlot(appt.timeSlot || '');
    setRescheduleError('');
    setAvailability(null);
  };

  const handleConfirmReschedule = async (e) => {
    e.preventDefault();
    if (!rescheduleTarget || !rescheduleSlot) {
      setRescheduleError('Please select an available time slot.');
      return;
    }
    setRescheduling(true);
    setRescheduleError('');
    try {
      const { data } = await api.patch(`/appointments/${rescheduleTarget._id}/reschedule`, {
        appointmentDate: rescheduleDate,
        timeSlot: rescheduleSlot,
        ...(rescheduleStaffId ? { preferredStaffId: rescheduleStaffId } : {}),
      });
      setSuccess(data.message || 'Appointment rescheduled.');
      setRescheduleTarget(null);
      loadAppointments();
    } catch (err) {
      setRescheduleError(getApiErrorMessage(err, 'Failed to reschedule appointment.'));
    } finally {
      setRescheduling(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    setError('');
    try {
      const { data } = await api.patch(`/appointments/${cancelTarget._id}/cancel`, {
        cancelReason: cancelReason.trim(),
      });
      setSuccess(data.message || 'Appointment cancelled.');
      setCancelTarget(null);
      setCancelReason('');
      loadAppointments();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to cancel appointment.'));
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">My Appointments</h1>
          <p className="text-secondary small mb-0">
            View ticket details, reschedule waiting bookings, or cancel eligible tokens.
          </p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <form
            className="d-flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setAppliedSearch(searchText.trim());
            }}
          >
            <div className="input-group input-group-sm" style={{ width: '190px' }}>
              <span className="input-group-text bg-white">
                <Search size={13} className="text-secondary" />
              </span>
              <input
                type="text"
                className="form-control"
                placeholder="Token or service..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-light border btn-sm">
              Go
            </button>
          </form>
          <input
            type="date"
            className="form-control form-control-sm"
            style={{ width: '140px' }}
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            title="From date"
          />
          <input
            type="date"
            className="form-control form-control-sm"
            style={{ width: '140px' }}
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
            title="To date"
          />
          <select
            className="form-select form-select-sm"
            style={{ width: '145px' }}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            {STATUSES.map((s) => (
              <option key={s || 'all'} value={s}>
                {s || 'All statuses'}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={handleExportCsv}
            disabled={!appointments.length}
          >
            <Download size={13} />
            <span>CSV</span>
          </button>
          {(statusFilter || appliedSearch || startDate || endDate) && (
            <button
              type="button"
              className="btn btn-link btn-sm p-0 text-decoration-none"
              onClick={() => {
                setStatusFilter('');
                setSearchText('');
                setAppliedSearch('');
                setStartDate('');
                setEndDate('');
                setPage(1);
              }}
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessAlert message={success} onDismiss={() => setSuccess('')} />

      {loading ? (
        <LoadingState message="Loading appointments..." />
      ) : appointments.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No appointments found"
          message="Book a service to get started or clear your filters."
          action={
            <Link to="/customer/services" className="btn qp-btn-primary btn-sm">
              Book Service
            </Link>
          }
        />
      ) : (
        <div className="qp-card overflow-hidden">
          <div className="table-responsive">
            <table className="table table-hover mb-0 small">
              <thead className="table-light">
                <tr>
                  <th>Token</th>
                  <th>Service</th>
                  <th>Date & Slot</th>
                  <th>Status</th>
                  <th>Booked On</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {appointments.map((appt) => {
                  const canCancel = ['Waiting', 'Called'].includes(appt.status);
                  const canReschedule = appt.status === 'Waiting' && appt.serviceId?.isActive;
                  return (
                    <tr key={appt._id}>
                      <td>
                        {appt.tokenId?.displayCode ? (
                          <span className="qp-token-chip">{appt.tokenId.displayCode}</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <div className="fw-medium">{appt.serviceId?.name || '—'}</div>
                        {appt.preferredStaffId?.name && (
                          <div className="text-primary" style={{ fontSize: '0.75rem' }}>
                            Staff: {appt.preferredStaffId.name}
                          </div>
                        )}
                      </td>
                      <td>
                        {appt.appointmentDate}
                        {appt.timeSlot ? ` • ${formatSlotLabel(appt.timeSlot)}` : ''}
                      </td>
                      <td>
                        <StatusBadge status={appt.status} />
                      </td>
                      <td className="text-secondary">{formatDateTime(appt.createdAt)}</td>
                      <td className="text-end">
                        <div className="d-inline-flex flex-wrap justify-content-end gap-1">
                          <button
                            type="button"
                            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
                            onClick={() => setDetailTarget(appt)}
                            title="View ticket details"
                          >
                            <Eye size={13} />
                            <span>Details</span>
                          </button>
                          {canReschedule && (
                            <button
                              type="button"
                              className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
                              onClick={() => openReschedule(appt)}
                            >
                              <CalendarClock size={13} />
                              <span>Reschedule</span>
                            </button>
                          )}
                          {appt.status === 'Completed' && !appt.rating && (
                            <button
                              type="button"
                              className="btn btn-outline-warning btn-sm d-inline-flex align-items-center gap-1"
                              onClick={() => {
                                setRateTarget(appt);
                                setRatingValue(5);
                                setFeedbackText('');
                              }}
                            >
                              <Star size={13} />
                              <span>Rate</span>
                            </button>
                          )}
                          {appt.rating && (
                            <span
                              className="badge rounded-pill text-bg-light border text-warning d-inline-flex align-items-center gap-1"
                              title={appt.feedback || 'Your rating'}
                            >
                              <Star size={11} fill="#f59e0b" />
                              <span className="text-dark">{appt.rating}/5</span>
                            </span>
                          )}
                          {canCancel ? (
                            <button
                              type="button"
                              className="btn btn-outline-danger btn-sm d-inline-flex align-items-center gap-1"
                              onClick={() => {
                                setCancelTarget(appt);
                                setCancelReason('');
                              }}
                            >
                              <XCircle size={13} />
                              <span>Cancel</span>
                            </button>
                          ) : appt.serviceId?.isActive ? (
                            <Link
                              to={`/customer/services?book=${appt.serviceId._id}`}
                              className="btn btn-outline-primary btn-sm"
                            >
                              Book Again
                            </Link>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {pagination.totalPages > 1 && (
            <div className="d-flex align-items-center justify-content-between px-3 py-2 border-top bg-light small">
              <span className="text-secondary">
                Page {page} of {pagination.totalPages} ({pagination.total} total)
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

      {/* Details Modal */}
      {detailTarget && (
        <div className="qp-modal-backdrop" role="dialog" aria-modal="true">
          <div className="qp-card qp-modal-dialog p-4 shadow-lg" style={{ maxWidth: '480px' }}>
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold mb-0">Appointment Ticket Details</h5>
              <button
                type="button"
                className="btn btn-sm btn-light"
                onClick={() => setDetailTarget(null)}
              >
                <X size={16} />
              </button>
            </div>
            <div className="small d-flex flex-column gap-2">
              <div className="d-flex justify-content-between border-bottom pb-2">
                <span className="text-secondary">Token</span>
                <span className="qp-token-chip">{detailTarget.tokenId?.displayCode || '—'}</span>
              </div>
              <div className="d-flex justify-content-between">
                <span className="text-secondary">Service</span>
                <span className="fw-semibold">{detailTarget.serviceId?.name || '—'}</span>
              </div>
              <div className="d-flex justify-content-between">
                <span className="text-secondary">Status</span>
                <StatusBadge status={detailTarget.status} />
              </div>
              <div className="d-flex justify-content-between">
                <span className="text-secondary">Scheduled</span>
                <span>
                  {detailTarget.appointmentDate}
                  {detailTarget.timeSlot ? ` • ${formatSlotLabel(detailTarget.timeSlot)}` : ''}
                </span>
              </div>
              <div className="d-flex justify-content-between">
                <span className="text-secondary">Preferred Staff</span>
                <span>{detailTarget.preferredStaffId?.name || 'Any available'}</span>
              </div>
              {detailTarget.notes && (
                <div className="d-flex justify-content-between gap-3">
                  <span className="text-secondary">Notes</span>
                  <span className="text-end">{detailTarget.notes}</span>
                </div>
              )}
              {detailTarget.cancelReason && (
                <div className="alert alert-danger py-2 px-3 mb-0 mt-1">
                  <strong>Cancellation reason:</strong> {detailTarget.cancelReason}
                </div>
              )}
              <div className="border-top pt-2 mt-2 d-flex flex-column gap-1 text-secondary">
                <div>Booked: {formatDateTime(detailTarget.createdAt)}</div>
                <div>Called: {formatDateTime(detailTarget.tokenId?.calledAt)}</div>
                <div>Serving started: {formatDateTime(detailTarget.tokenId?.servingAt)}</div>
                <div>Completed: {formatDateTime(detailTarget.tokenId?.completedAt)}</div>
                {detailTarget.tokenId?.skippedAt && (
                  <div>Skipped: {formatDateTime(detailTarget.tokenId.skippedAt)}</div>
                )}
                {detailTarget.tokenId?.cancelledAt && (
                  <div>Cancelled: {formatDateTime(detailTarget.tokenId.cancelledAt)}</div>
                )}
              </div>
              {detailTarget.rating && (
                <div className="border-top pt-2 mt-2">
                  <div className="text-warning fw-semibold">
                    {'★'.repeat(detailTarget.rating)}{'☆'.repeat(5 - detailTarget.rating)} ({detailTarget.rating}/5)
                  </div>
                  {detailTarget.feedback && (
                    <div className="text-secondary mt-1">{detailTarget.feedback}</div>
                  )}
                </div>
              )}
              {detailTarget.tokenId?.displayCode && (
                <button
                  type="button"
                  className="btn btn-outline-primary btn-sm mt-2 d-inline-flex align-items-center justify-content-center gap-1"
                  onClick={() =>
                    downloadCalendarInvite({
                      displayCode: detailTarget.tokenId.displayCode,
                      serviceName: detailTarget.serviceId?.name || 'Service',
                      date: detailTarget.appointmentDate,
                      timeSlot: detailTarget.timeSlot,
                      durationMinutes: detailTarget.serviceId?.avgDurationMinutes || 30,
                      staffName: detailTarget.preferredStaffId?.name || '',
                    })
                  }
                >
                  <Download size={14} />
                  <span>Add to Calendar (.ics)</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reschedule Modal */}
      {rescheduleTarget && (
        <div className="qp-modal-backdrop" role="dialog" aria-modal="true">
          <div className="qp-card qp-modal-dialog p-4 shadow-lg" style={{ maxWidth: '560px' }}>
            <div className="d-flex align-items-center justify-content-between mb-3">
              <div>
                <h5 className="fw-bold mb-0">
                  Reschedule {rescheduleTarget.tokenId?.displayCode}
                </h5>
                <div className="text-secondary small">{rescheduleTarget.serviceId?.name}</div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-light"
                onClick={() => setRescheduleTarget(null)}
                disabled={rescheduling}
              >
                <X size={16} />
              </button>
            </div>
            <ErrorAlert message={rescheduleError} onDismiss={() => setRescheduleError('')} />
            <form onSubmit={handleConfirmReschedule}>
              <div className="row g-3 mb-3">
                <div className="col-sm-6">
                  <label className="form-label small fw-semibold">New Date</label>
                  <input
                    type="date"
                    className="form-control"
                    min={getTodayDateInput()}
                    value={rescheduleDate}
                    onChange={(e) => setRescheduleDate(e.target.value)}
                    required
                  />
                </div>
                <div className="col-sm-6">
                  <label className="form-label small fw-semibold">Preferred Staff</label>
                  <select
                    className="form-select"
                    value={rescheduleStaffId}
                    onChange={(e) => setRescheduleStaffId(e.target.value)}
                  >
                    <option value="">Any available staff</option>
                    {(availability?.staff || []).map((st) => (
                      <option key={st._id} value={st._id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mb-3">
                <label className="form-label small fw-semibold">Available Time Slots</label>
                {loadingAvail ? (
                  <div className="border rounded-3 p-3 text-center text-secondary small">
                    Loading slots...
                  </div>
                ) : (
                  <div className="d-flex flex-wrap gap-2">
                    {(availability?.slots || []).map((s) => (
                      <button
                        key={s.slot}
                        type="button"
                        disabled={!s.available}
                        title={s.available ? 'Available' : s.reason}
                        onClick={() => setRescheduleSlot(s.slot)}
                        className={`btn btn-sm ${
                          rescheduleSlot === s.slot && s.available
                            ? 'qp-btn-primary'
                            : s.available
                              ? 'btn-outline-primary'
                              : 'btn-light border text-muted text-decoration-line-through'
                        }`}
                        style={{ minWidth: '88px' }}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="d-flex justify-content-end gap-2 mt-4">
                <button
                  type="button"
                  className="btn btn-light border"
                  onClick={() => setRescheduleTarget(null)}
                  disabled={rescheduling}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn qp-btn-primary"
                  disabled={rescheduling || !rescheduleSlot}
                >
                  {rescheduling ? 'Saving...' : 'Confirm Reschedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rating Modal */}
      {rateTarget && (
        <div className="qp-modal-backdrop" role="dialog" aria-modal="true">
          <div className="qp-card qp-modal-dialog p-4 shadow-lg" style={{ maxWidth: '440px' }}>
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold mb-0">Rate Your Visit</h5>
              <button
                type="button"
                className="btn btn-sm btn-light"
                onClick={() => setRateTarget(null)}
                disabled={ratingSaving}
              >
                <X size={16} />
              </button>
            </div>
            <p className="text-secondary small mb-3">
              How was your experience for <strong>{rateTarget.serviceId?.name}</strong> (
              {rateTarget.tokenId?.displayCode})?
            </p>
            <form onSubmit={handleSubmitRating}>
              <div className="d-flex justify-content-center gap-2 mb-3">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    className="btn btn-light border p-2"
                    onClick={() => setRatingValue(star)}
                    aria-label={`Rate ${star} stars`}
                  >
                    <Star
                      size={22}
                      color="#f59e0b"
                      fill={star <= ratingValue ? '#f59e0b' : 'none'}
                    />
                  </button>
                ))}
              </div>
              <div className="mb-3">
                <label className="form-label small fw-semibold">
                  Service Feedback <span className="text-secondary fw-normal">(optional)</span>
                </label>
                <textarea
                  className="form-control"
                  rows={2}
                  maxLength={300}
                  placeholder="Share a quick comment..."
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                />
              </div>

              {rateTarget.bookedBy && (
                <div className="border-top pt-3 mb-3">
                  <div className="small fw-semibold mb-1">
                    Rate Front Desk / Receptionist ({rateTarget.bookedBy.name || 'Reception'})
                  </div>
                  <div className="d-flex justify-content-center gap-2 mb-2">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        className="btn btn-light border p-1 px-2"
                        onClick={() => setReceptionRatingValue(star)}
                        aria-label={`Rate reception ${star} stars`}
                      >
                        <Star
                          size={18}
                          color="#f59e0b"
                          fill={star <= receptionRatingValue ? '#f59e0b' : 'none'}
                        />
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    maxLength={300}
                    placeholder="How was the check-in / token booking at reception?"
                    value={receptionFeedbackText}
                    onChange={(e) => setReceptionFeedbackText(e.target.value)}
                  />
                </div>
              )}
              <div className="d-flex justify-content-end gap-2">
                <button
                  type="button"
                  className="btn btn-light border"
                  onClick={() => setRateTarget(null)}
                  disabled={ratingSaving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn qp-btn-primary" disabled={ratingSaving}>
                  {ratingSaving ? 'Submitting...' : 'Submit Rating'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      <ConfirmModal
        open={Boolean(cancelTarget)}
        title="Cancel appointment?"
        message={
          cancelTarget
            ? `Token ${cancelTarget.tokenId?.displayCode || ''} for ${cancelTarget.serviceId?.name || ''} on ${cancelTarget.appointmentDate} will be cancelled.`
            : ''
        }
        confirmLabel="Yes, cancel"
        confirmVariant="danger"
        loading={cancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTarget(null)}
      >
        <div>
          <label htmlFor="cancel-reason" className="form-label small fw-semibold">
            Reason <span className="text-secondary fw-normal">(optional)</span>
          </label>
          <input
            id="cancel-reason"
            type="text"
            className="form-control form-control-sm"
            maxLength={200}
            placeholder="e.g. Unable to visit today"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
          />
        </div>
      </ConfirmModal>
    </div>
  );
}
