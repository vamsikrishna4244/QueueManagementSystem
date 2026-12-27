import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
  Printer,
  Search,
  Star,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import { useSocket } from '../../context/SocketContext.jsx';
import { downloadCalendarInvite } from '../../utils/calendar.js';
import {
  formatMinutes,
  formatSlotLabel,
  getTodayDateInput,
} from '../../utils/format.js';
import { EmptyState, ErrorAlert, LoadingState } from '../../components/States.jsx';

const getTomorrowDateInput = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
};

export default function CustomerServicesPage() {
  const { pushNotification } = useSocket();
  const [searchParams, setSearchParams] = useSearchParams();
  const [services, setServices] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedService, setSelectedService] = useState(null);
  const [appointmentDate, setAppointmentDate] = useState(getTodayDateInput());
  const [preferredStaffId, setPreferredStaffId] = useState('');
  const [timeSlot, setTimeSlot] = useState('');
  const [notes, setNotes] = useState('');

  const [availability, setAvailability] = useState(null);
  const [loadingAvail, setLoadingAvail] = useState(false);
  const [booking, setBooking] = useState(false);
  const [modalError, setModalError] = useState('');
  const [suggestedSlots, setSuggestedSlots] = useState([]);
  const [receipt, setReceipt] = useState(null);

  const loadServices = useCallback(async (query = '') => {
    setError('');
    try {
      const { data } = await api.get('/services', {
        params: query ? { search: query } : undefined,
      });
      setServices(data.data.services || []);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load services.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadServices();
  }, [loadServices]);

  const loadAvailability = useCallback(async (serviceId, date, staffId) => {
    if (!serviceId || !date) return;
    setLoadingAvail(true);
    setModalError('');
    setSuggestedSlots([]);
    try {
      const { data } = await api.get(`/services/${serviceId}/availability`, {
        params: {
          date,
          ...(staffId ? { staffId } : {}),
        },
      });
      const avail = data.data;
      setAvailability(avail);
      const firstOpen = (avail.slots || []).find((s) => s.available);
      setTimeSlot((prev) => {
        const stillOpen = (avail.slots || []).some((s) => s.slot === prev && s.available);
        return stillOpen ? prev : firstOpen?.slot || '';
      });
      if (avail.closedOrFull) {
        setSuggestedSlots(avail.nextAvailable || []);
      }
    } catch (err) {
      setModalError(getApiErrorMessage(err, 'Could not load slot availability.'));
    } finally {
      setLoadingAvail(false);
    }
  }, []);

  const openBooking = useCallback((service) => {
    const defaultDate = service.closedForToday ? getTomorrowDateInput() : getTodayDateInput();
    setSelectedService(service);
    setAppointmentDate(defaultDate);
    setPreferredStaffId('');
    setTimeSlot('');
    setNotes('');
    setModalError('');
    setSuggestedSlots([]);
    setAvailability(null);
  }, []);

  useEffect(() => {
    if (selectedService) {
      loadAvailability(selectedService._id, appointmentDate, preferredStaffId);
    }
  }, [selectedService, appointmentDate, preferredStaffId, loadAvailability]);

  useEffect(() => {
    const bookId = searchParams.get('book');
    if (bookId && services.length > 0 && !selectedService) {
      const target = services.find((s) => s._id === bookId);
      if (target) {
        openBooking(target);
        setSearchParams({}, { replace: true });
      }
    }
  }, [searchParams, services, selectedService, setSearchParams, openBooking]);

  const handleSearch = (e) => {
    e.preventDefault();
    loadServices(search.trim());
  };

  const handleJumpToSuggestion = (item) => {
    setAppointmentDate(item.date);
    setTimeSlot(item.slot);
    setModalError('');
  };

  const handleBook = async (e) => {
    e.preventDefault();
    if (!selectedService) return;
    setModalError('');
    setSuggestedSlots([]);

    if (!timeSlot) {
      setModalError('No open time slot selected. Please pick an available date and time.');
      setSuggestedSlots(availability?.nextAvailable || []);
      return;
    }

    setBooking(true);
    try {
      const { data } = await api.post('/appointments', {
        serviceId: selectedService._id,
        appointmentDate,
        timeSlot,
        notes: notes.trim(),
        ...(preferredStaffId ? { preferredStaffId } : {}),
      });
      setReceipt({
        displayCode: data.data.token.displayCode,
        serviceName: selectedService.name,
        serviceCode: selectedService.code,
        durationMinutes: selectedService.avgDurationMinutes || 30,
        date: appointmentDate,
        slot: timeSlot,
        timeSlotLabel: formatSlotLabel(timeSlot),
        preferredStaff: data.data.preferredStaff?.name || 'Any available staff',
        queuePosition: data.data.queuePosition,
        estimatedWaitMinutes: data.data.estimatedWaitMinutes,
      });
      pushNotification({
        id: `booked-${data.data.token._id}`,
        title: `Booking Confirmed: ${data.data.token.displayCode}`,
        message: `${selectedService.name} on ${appointmentDate} at ${formatSlotLabel(timeSlot)}.`,
        type: 'info',
      });
      setSelectedService(null);
      loadServices(search.trim());
    } catch (err) {
      const errData = err?.response?.data;
      setModalError(errData?.message || getApiErrorMessage(err, 'Could not complete booking.'));
      if (errData?.details?.nextAvailable?.length) {
        setSuggestedSlots(errData.details.nextAvailable);
      }
    } finally {
      setBooking(false);
    }
  };

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">Book a Service</h1>
          <p className="text-secondary small mb-0">
            Pick a date, preferred staff (optional), and open time slot (9:00 AM – 5:00 PM).
          </p>
        </div>
        <form onSubmit={handleSearch} className="d-flex gap-2">
          <div className="input-group input-group-sm">
            <span className="input-group-text bg-white">
              <Search size={15} className="text-secondary" />
            </span>
            <input
              type="text"
              className="form-control"
              placeholder="Search services..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-light border btn-sm">
            Search
          </button>
        </form>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />

      {loading ? (
        <LoadingState message="Loading available services..." />
      ) : services.length === 0 ? (
        <EmptyState
          title="No active services found"
          message="Try clearing your search or check back later."
        />
      ) : (
        <div className="row g-3">
          {services.map((service) => (
            <div key={service._id} className="col-md-6 col-xl-4">
              <div className="qp-card p-4 h-100 d-flex flex-column">
                <div className="d-flex align-items-start justify-content-between gap-2 mb-2">
                  <h2 className="h6 fw-bold mb-0">{service.name}</h2>
                  <span className="qp-token-chip">{service.code}</span>
                </div>
                <p className="text-secondary small flex-grow-1 mb-3">
                  {service.description || 'Fast digital queue service.'}
                </p>

                <div className="d-flex flex-wrap gap-2 mb-3">
                  {service.ratingCount > 0 && (
                    <span className="badge rounded-pill bg-warning-subtle text-warning-emphasis border border-warning-subtle d-inline-flex align-items-center gap-1">
                      <Star size={11} fill="#f59e0b" stroke="#f59e0b" />
                      <span>{service.avgRating.toFixed(1)} ({service.ratingCount})</span>
                    </span>
                  )}
                  {service.closedForToday ? (
                    <span className="badge rounded-pill qp-badge-waiting">
                      Today closed • Opens tomorrow 9:00 AM
                    </span>
                  ) : (
                    <span className="badge rounded-pill qp-badge-completed">
                      {service.remainingCapacityToday ?? service.dailyCapacity} / {service.dailyCapacity} spots left today
                    </span>
                  )}
                </div>

                <div className="d-flex flex-wrap gap-3 small text-secondary mb-3 pt-2 border-top">
                  <span className="d-inline-flex align-items-center gap-1">
                    <Clock size={14} />
                    ~{service.avgDurationMinutes} min / token
                  </span>
                  <span className="d-inline-flex align-items-center gap-1">
                    <Users size={14} />
                    {service.waitingCount} waiting ({formatMinutes(service.estimatedWaitMinutes)})
                  </span>
                </div>

                <button
                  type="button"
                  className="btn qp-btn-primary btn-sm w-100 d-inline-flex align-items-center justify-content-center gap-2"
                  onClick={() => openBooking(service)}
                >
                  <CalendarPlus size={15} />
                  <span>{service.closedForToday ? 'Book for Tomorrow' : 'Book Appointment'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Booking Modal */}
      {selectedService && (
        <div className="qp-modal-backdrop" role="dialog" aria-modal="true">
          <div className="qp-card qp-modal-dialog p-4 shadow-lg" style={{ maxWidth: '580px' }}>
            <div className="d-flex align-items-start justify-content-between gap-2 mb-3">
              <div>
                <h5 className="fw-bold mb-0">Book {selectedService.name}</h5>
                <div className="text-secondary small">
                  Code: {selectedService.code} • Service hours: 9:00 AM – 5:00 PM
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-light"
                onClick={() => setSelectedService(null)}
                disabled={booking}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <ErrorAlert message={modalError} onDismiss={() => setModalError('')} />

            <form onSubmit={handleBook}>
              <div className="row g-3 mb-3">
                <div className="col-sm-6">
                  <div className="d-flex align-items-center justify-content-between mb-1">
                    <label htmlFor="book-date" className="form-label small fw-semibold mb-0">
                      Appointment Date
                    </label>
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 text-decoration-none"
                      style={{ fontSize: '0.75rem' }}
                      onClick={() => setAppointmentDate(getTomorrowDateInput())}
                    >
                      Tomorrow
                    </button>
                  </div>
                  <input
                    id="book-date"
                    type="date"
                    className="form-control"
                    min={getTodayDateInput()}
                    value={appointmentDate}
                    onChange={(e) => setAppointmentDate(e.target.value)}
                    required
                  />
                </div>

                <div className="col-sm-6">
                  <label htmlFor="book-staff" className="form-label small fw-semibold">
                    Preferred Staff <span className="text-secondary fw-normal">(optional)</span>
                  </label>
                  <select
                    id="book-staff"
                    className="form-select"
                    value={preferredStaffId}
                    onChange={(e) => setPreferredStaffId(e.target.value)}
                  >
                    <option value="">Any available staff</option>
                    {(availability?.staff || []).map((st) => {
                      const tags = [];
                      if (st.ratingCount > 0) tags.push(`★ ${st.avgRating.toFixed(1)} (${st.ratingCount})`);
                      if (st.isRegularStaff) tags.push('Your regular staff');
                      if (st.onFullDayLeave) tags.push('On leave (Full day)');
                      else if (st.hasPartialLeave)
                        tags.push(`On leave (${st.leaveWindows.join(', ')})`);
                      return (
                        <option key={st._id} value={st._id}>
                          {st.name}
                          {tags.length ? ` — ${tags.join(' • ')}` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              {/* Proactively alert customer if their regular staff or selected staff is on leave */}
              {availability?.selectedStaff &&
                (availability.selectedStaff.onFullDayLeave ||
                  availability.selectedStaff.hasPartialLeave) && (
                  <div className="alert alert-warning py-2 px-3 small mb-3">
                    <div className="fw-semibold mb-1">
                      {availability.selectedStaff.name}
                      {availability.selectedStaff.isRegularStaff ? ' (your regular staff)' : ''} is on
                      leave on {appointmentDate}: {availability.selectedStaff.leaveWindows.join(', ')}.
                    </div>
                    {availability.alternativeStaff?.length > 0 && (
                      <div className="mt-2">
                        <div className="mb-1">Choose another available staff member:</div>
                        <div className="d-flex flex-wrap gap-2">
                          {availability.alternativeStaff.map((alt) => (
                            <button
                              key={alt._id}
                              type="button"
                              className="btn btn-sm btn-light border fw-semibold"
                              onClick={() => setPreferredStaffId(alt._id)}
                            >
                              Switch to {alt.name} ({alt.openSlotsCount} open)
                            </button>
                          ))}
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            onClick={() => setPreferredStaffId('')}
                          >
                            Any available staff
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

              {!availability?.selectedStaff &&
                availability?.regularStaffOnLeave?.length > 0 && (
                  <div className="alert alert-info py-2 px-3 small mb-3">
                    {availability.regularStaffOnLeave.map((rs) => (
                      <div key={rs._id}>
                        Your regular staff <strong>{rs.name}</strong> is on leave on {appointmentDate}{' '}
                        ({rs.leaveWindows.join(', ')}). You can book another available staff member below.
                      </div>
                    ))}
                  </div>
                )}

              <div className="mb-3">
                <label className="form-label small fw-semibold d-flex align-items-center justify-content-between">
                  <span>Available Time Slots</span>
                  {availability?.selectedStaff && (
                    <span className="text-primary fw-normal d-inline-flex align-items-center gap-1">
                      <UserCheck size={13} />
                      <span>Checking {availability.selectedStaff.name}</span>
                    </span>
                  )}
                </label>

                {loadingAvail ? (
                  <div className="border rounded-3 p-3 text-center text-secondary small">
                    Checking live slot availability...
                  </div>
                ) : (
                  <div className="d-flex flex-wrap gap-2">
                    {(availability?.slots || []).map((s) => {
                      const active = timeSlot === s.slot && s.available;
                      return (
                        <button
                          key={s.slot}
                          type="button"
                          disabled={!s.available}
                          title={s.available ? 'Available' : s.reason}
                          onClick={() => setTimeSlot(s.slot)}
                          className={`btn btn-sm ${
                            active
                              ? 'qp-btn-primary'
                              : s.available
                                ? 'btn-outline-primary'
                                : s.onLeave
                                  ? 'btn-outline-warning text-decoration-line-through'
                                  : 'btn-light border text-muted text-decoration-line-through'
                          }`}
                          style={{ minWidth: '88px' }}
                        >
                          {s.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {(availability?.closedOrFull || suggestedSlots.length > 0) && (
                <div className="alert alert-warning py-2 px-3 small mb-3">
                  <div className="fw-semibold mb-1">
                    {availability?.selectedStaff
                      ? `${availability.selectedStaff.name} has no remaining open slots on ${appointmentDate}.`
                      : `No remaining slots on ${appointmentDate} (evening / closed or full).`}
                  </div>
                  {suggestedSlots.length > 0 && (
                    <div>
                      <div className="mb-2">Next available dates & times (click to select):</div>
                      <div className="d-flex flex-wrap gap-2">
                        {suggestedSlots.map((item) => (
                          <button
                            key={`${item.date}-${item.slot}`}
                            type="button"
                            className="btn btn-sm btn-light border fw-semibold"
                            onClick={() => handleJumpToSuggestion(item)}
                          >
                            {item.date} • {item.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="mb-4">
                <label htmlFor="book-notes" className="form-label small fw-semibold">
                  Notes <span className="text-secondary fw-normal">(optional)</span>
                </label>
                <textarea
                  id="book-notes"
                  className="form-control"
                  rows={2}
                  maxLength={300}
                  placeholder="Any helpful context for staff..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div className="d-flex justify-content-end gap-2">
                <button
                  type="button"
                  className="btn btn-light border"
                  onClick={() => setSelectedService(null)}
                  disabled={booking}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn qp-btn-primary"
                  disabled={booking || loadingAvail || !timeSlot}
                >
                  {booking ? 'Generating token...' : 'Confirm & Get Token'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Booking Confirmation Receipt Modal */}
      {receipt && (
        <div className="qp-modal-backdrop" role="dialog" aria-modal="true">
          <div className="qp-card qp-modal-dialog p-4 shadow-lg text-center" style={{ maxWidth: '460px' }}>
            <div
              className="qp-stat-icon mx-auto mb-3"
              style={{ width: 56, height: 56, backgroundColor: '#dcfce7', color: '#15803d' }}
            >
              <CheckCircle2 size={28} />
            </div>
            <h5 className="fw-bold mb-1">Booking Confirmed!</h5>
            <p className="text-secondary small mb-3">
              Keep this digital token ready when your number is called.
            </p>

            <div className="bg-light border rounded-3 p-3 mb-4 text-start small">
              <div className="text-center pb-3 mb-3 border-bottom">
                <div className="text-uppercase text-secondary" style={{ fontSize: '0.7rem' }}>
                  Your Token Number
                </div>
                <div className="display-6 fw-bold text-primary mb-0">{receipt.displayCode}</div>
              </div>
              <div className="d-flex justify-content-between py-1">
                <span className="text-secondary">Service</span>
                <span className="fw-semibold">{receipt.serviceName}</span>
              </div>
              <div className="d-flex justify-content-between py-1">
                <span className="text-secondary">Date & Time</span>
                <span className="fw-semibold">
                  {receipt.date} • {receipt.timeSlotLabel}
                </span>
              </div>
              <div className="d-flex justify-content-between py-1">
                <span className="text-secondary">Staff</span>
                <span className="fw-semibold">{receipt.preferredStaff}</span>
              </div>
              <div className="d-flex justify-content-between py-1">
                <span className="text-secondary">Queue Position</span>
                <span className="fw-semibold">#{receipt.queuePosition}</span>
              </div>
              <div className="d-flex justify-content-between py-1">
                <span className="text-secondary">Est. Wait</span>
                <span className="fw-semibold">{formatMinutes(receipt.estimatedWaitMinutes)}</span>
              </div>
            </div>

            <div className="d-flex flex-wrap gap-2 justify-content-center">
              <button
                type="button"
                className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
                onClick={() =>
                  downloadCalendarInvite({
                    displayCode: receipt.displayCode,
                    serviceName: receipt.serviceName,
                    date: receipt.date,
                    timeSlot: receipt.slot,
                    durationMinutes: receipt.durationMinutes,
                    staffName:
                      receipt.preferredStaff === 'Any available staff'
                        ? ''
                        : receipt.preferredStaff,
                  })
                }
              >
                <Download size={14} />
                <span>Add to Calendar</span>
              </button>
              <button
                type="button"
                className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
                onClick={() => window.print()}
              >
                <Printer size={14} />
                <span>Print</span>
              </button>
              <Link to="/customer/dashboard" className="btn qp-btn-primary btn-sm">
                Track Live Now →
              </Link>
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm"
                onClick={() => setReceipt(null)}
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
