import { useCallback, useEffect, useState } from 'react';
import {
  CalendarPlus,
  Printer,
  RefreshCw,
  Search,
  Ticket,
  UserPlus,
  X,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import { StatusBadge } from '../../components/StatusBadge.jsx';
import {
  EmptyState,
  ErrorAlert,
  LoadingState,
  SuccessAlert,
} from '../../components/States.jsx';
import { formatSlotLabel, getTodayDateInput } from '../../utils/format.js';

export default function ReceptionVisitorsPage() {
  const [appointments, setAppointments] = useState([]);
  const [services, setServices] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState(getTodayDateInput());
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Walk-in modal state
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [customerMode, setCustomerMode] = useState('existing');
  const [custQuery, setCustQuery] = useState('');
  const [custResults, setCustResults] = useState([]);
  const [selectedCust, setSelectedCust] = useState(null);
  const [newCust, setNewCust] = useState({ name: '', email: '', phone: '' });
  const [serviceId, setServiceId] = useState('');
  const [apptDate, setApptDate] = useState(getTodayDateInput());
  const [availability, setAvailability] = useState(null);
  const [timeSlot, setTimeSlot] = useState('');
  const [preferredStaffId, setPreferredStaffId] = useState('');
  const [notes, setNotes] = useState('');
  const [booking, setBooking] = useState(false);
  const [modalError, setModalError] = useState('');
  const [receipt, setReceipt] = useState(null);

  useEffect(() => {
    api.get('/services').then((res) => {
      const list = res.data.data.services || [];
      setServices(list);
      if (list.length > 0) setServiceId(list[0]._id);
    }).catch(() => {});
  }, []);

  const loadAppointments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 20 };
      if (search.trim()) params.search = search.trim();
      if (dateFilter) params.date = dateFilter;
      if (statusFilter) params.status = statusFilter;
      const res = await api.get('/appointments', { params });
      setAppointments(res.data.data.appointments || []);
      setPagination(res.data.data.pagination || { page: 1, total: 0, totalPages: 1 });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load appointments.'));
    } finally {
      setLoading(false);
    }
  }, [search, dateFilter, statusFilter, page]);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  // Customer search for walk-in
  useEffect(() => {
    if (!walkInOpen || customerMode !== 'existing') return undefined;
    const t = setTimeout(() => {
      api
        .get('/appointments/lookup-customers', { params: { search: custQuery.trim() } })
        .then((res) => setCustResults(res.data.data.customers || []))
        .catch(() => {});
    }, 200);
    return () => clearTimeout(t);
  }, [walkInOpen, customerMode, custQuery]);

  // Live slots + staff availability inside walk-in modal
  useEffect(() => {
    if (!walkInOpen || !serviceId || !apptDate) return;
    api
      .get(`/services/${serviceId}/availability`, {
        params: { date: apptDate, ...(preferredStaffId ? { staffId: preferredStaffId } : {}) },
      })
      .then((res) => {
        const d = res.data.data;
        setAvailability(d);
        const firstOpen = (d.slots || []).find((s) => s.available);
        setTimeSlot((prev) =>
          (d.slots || []).some((s) => s.slot === prev && s.available)
            ? prev
            : firstOpen?.slot || ''
        );
      })
      .catch(() => setAvailability(null));
  }, [walkInOpen, serviceId, apptDate, preferredStaffId]);

  const handleOpenWalkIn = () => {
    setModalError('');
    setReceipt(null);
    setSelectedCust(null);
    setCustQuery('');
    setNewCust({ name: '', email: '', phone: '' });
    setNotes('');
    setPreferredStaffId('');
    setApptDate(getTodayDateInput());
    setWalkInOpen(true);
  };

  const handleSubmitWalkIn = async (e) => {
    e.preventDefault();
    setModalError('');

    if (customerMode === 'existing' && !selectedCust) {
      setModalError('Please select a customer or switch to "New Walk-In Visitor".');
      return;
    }
    if (customerMode === 'new' && (!newCust.name.trim() || !newCust.email.trim())) {
      setModalError('Please enter visitor name and email.');
      return;
    }
    if (!timeSlot) {
      setModalError('No open time slot selected. Pick the next available date.');
      return;
    }

    setBooking(true);
    try {
      const payload = {
        serviceId,
        appointmentDate: apptDate,
        timeSlot,
        preferredStaffId: preferredStaffId || null,
        notes: notes.trim(),
        ...(customerMode === 'existing'
          ? { customerId: selectedCust._id }
          : {
              customerName: newCust.name.trim(),
              customerEmail: newCust.email.trim(),
              customerPhone: newCust.phone.trim(),
            }),
      };
      const { data } = await api.post('/appointments/walk-in', payload);
      setReceipt(data.data);
      setSuccess(data.message || 'Walk-in token issued!');
      loadAppointments();
    } catch (err) {
      setModalError(getApiErrorMessage(err, 'Could not issue walk-in token.'));
    } finally {
      setBooking(false);
    }
  };

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">Visitor Lookup & Walk-In Tokens</h1>
          <p className="text-secondary small mb-0">
            Look up any customer appointment or issue a digital queue token for walk-in visitors.
          </p>
        </div>
        <div className="d-flex gap-2">
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={loadAppointments}
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            className="btn qp-btn-primary btn-sm d-inline-flex align-items-center gap-1"
            onClick={handleOpenWalkIn}
          >
            <UserPlus size={15} />
            <span>Book Walk-In</span>
          </button>
        </div>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessAlert message={success} onDismiss={() => setSuccess('')} />

      {/* Filter Bar */}
      <div className="qp-card p-3 mb-3 d-flex flex-wrap align-items-center gap-2">
        <div className="input-group input-group-sm" style={{ maxWidth: '250px' }}>
          <span className="input-group-text bg-white">
            <Search size={14} className="text-secondary" />
          </span>
          <input
            type="text"
            className="form-control"
            placeholder="Name, email, or token..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <input
          type="date"
          className="form-control form-control-sm"
          style={{ width: '150px' }}
          value={dateFilter}
          onChange={(e) => {
            setDateFilter(e.target.value);
            setPage(1);
          }}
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
          <option value="">All statuses</option>
          <option value="Waiting">Waiting</option>
          <option value="Called">Called</option>
          <option value="Serving">Serving</option>
          <option value="Completed">Completed</option>
          <option value="Skipped">Skipped</option>
          <option value="Cancelled">Cancelled</option>
        </select>
        {(dateFilter || search || statusFilter) && (
          <button
            type="button"
            className="btn btn-light border btn-sm"
            onClick={() => {
              setSearch('');
              setDateFilter('');
              setStatusFilter('');
              setPage(1);
            }}
          >
            All Dates
          </button>
        )}
        <span className="small text-secondary ms-auto">
          {pagination.total} appointment(s)
        </span>
      </div>

      {loading ? (
        <LoadingState message="Searching appointments..." />
      ) : appointments.length === 0 ? (
        <EmptyState
          icon={Ticket}
          title="No appointments found"
          message="Try clearing filters or click 'Book Walk-In' to issue a token."
        />
      ) : (
        <div className="qp-card overflow-hidden">
          <div className="table-responsive">
            <table className="table table-hover mb-0 small">
              <thead className="table-light">
                <tr>
                  <th>Token</th>
                  <th>Customer</th>
                  <th>Service</th>
                  <th>Date & Slot</th>
                  <th>Preferred Staff</th>
                  <th>Status</th>
                  <th className="text-end">Slip</th>
                </tr>
              </thead>
              <tbody>
                {appointments.map((appt) => (
                  <tr key={appt._id}>
                    <td>
                      <span className="qp-token-chip">{appt.tokenId?.displayCode || '—'}</span>
                    </td>
                    <td>
                      <div className="fw-semibold">{appt.customerId?.name || 'Customer'}</div>
                      <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
                        {appt.customerId?.phone || appt.customerId?.email || '—'}
                      </div>
                    </td>
                    <td>
                      <div className="fw-medium">{appt.serviceId?.name || '—'}</div>
                      <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
                        {appt.serviceId?.code || ''}
                      </div>
                    </td>
                    <td className="text-nowrap">
                      {appt.appointmentDate}
                      {appt.timeSlot ? ` • ${formatSlotLabel(appt.timeSlot)}` : ''}
                    </td>
                    <td>{appt.preferredStaffId?.name || <span className="text-secondary">Any</span>}</td>
                    <td>
                      <StatusBadge status={appt.status} />
                    </td>
                    <td className="text-end">
                      {appt.tokenId?.displayCode ? (
                        <button
                          type="button"
                          className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
                          onClick={() => {
                            setReceipt({
                              token: {
                                displayCode: appt.tokenId.displayCode,
                                queueDate: appt.appointmentDate,
                              },
                              customer: { name: appt.customerId?.name || 'Customer' },
                              service: { name: appt.serviceId?.name || 'Service' },
                              appointment: { timeSlot: appt.timeSlot || '' },
                            });
                            setWalkInOpen(true);
                          }}
                          title="Reprint token slip"
                        >
                          <Printer size={13} />
                          <span>Slip</span>
                        </button>
                      ) : (
                        <span className="text-secondary">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pagination.totalPages > 1 && (
            <div className="px-3 py-2 border-top d-flex align-items-center justify-content-between small">
              <span className="text-secondary">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <div className="d-flex gap-2">
                <button
                  type="button"
                  className="btn btn-light border btn-sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn btn-light border btn-sm"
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

      {/* Walk-In Booking Modal */}
      {walkInOpen && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)' }}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-dialog-centered modal-lg">
            <div className="modal-content border-0 shadow">
              <div className="modal-header">
                <h5 className="modal-title h6 fw-bold mb-0 d-flex align-items-center gap-2">
                  <CalendarPlus size={17} className="text-primary" />
                  <span>{receipt ? 'Walk-In Token Issued!' : 'Book Walk-In Visitor'}</span>
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setWalkInOpen(false)}
                />
              </div>

              {receipt ? (
                <div className="modal-body text-center py-4">
                  <div className="text-secondary small mb-1">Digital Queue Token</div>
                  <div className="display-6 fw-bold text-primary mb-2">
                    {receipt.token.displayCode}
                  </div>
                  <div className="fw-semibold">{receipt.customer?.name}</div>
                  <div className="text-secondary small mb-3">
                    {receipt.service?.name} • {receipt.token.queueDate}
                    {receipt.appointment?.timeSlot
                      ? ` at ${formatSlotLabel(receipt.appointment.timeSlot)}`
                      : ''}
                  </div>
                  <div className="d-flex justify-content-center gap-2">
                    <button
                      type="button"
                      className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
                      onClick={() => window.print()}
                    >
                      <Printer size={14} />
                      <span>Print Slip</span>
                    </button>
                    <button
                      type="button"
                      className="btn qp-btn-primary btn-sm"
                      onClick={() => setWalkInOpen(false)}
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitWalkIn}>
                  <div className="modal-body small">
                    <ErrorAlert message={modalError} onDismiss={() => setModalError('')} />

                    <div className="btn-group btn-group-sm mb-3 w-100">
                      <button
                        type="button"
                        className={`btn ${customerMode === 'existing' ? 'qp-btn-primary' : 'btn-light border'}`}
                        onClick={() => setCustomerMode('existing')}
                      >
                        Existing Customer
                      </button>
                      <button
                        type="button"
                        className={`btn ${customerMode === 'new' ? 'qp-btn-primary' : 'btn-light border'}`}
                        onClick={() => setCustomerMode('new')}
                      >
                        New Walk-In Visitor
                      </button>
                    </div>

                    {customerMode === 'existing' ? (
                      <div className="mb-3">
                        <label className="form-label fw-semibold">Search Customer</label>
                        <input
                          type="text"
                          className="form-control form-control-sm mb-2"
                          placeholder="Type name, email, or phone..."
                          value={custQuery}
                          onChange={(e) => setCustQuery(e.target.value)}
                        />
                        {selectedCust ? (
                          <div className="border rounded-2 p-2 bg-light d-flex align-items-center justify-content-between">
                            <div>
                              <strong>{selectedCust.name}</strong>{' '}
                              <span className="text-secondary">({selectedCust.email})</span>
                            </div>
                            <button
                              type="button"
                              className="btn btn-sm btn-link text-danger p-0"
                              onClick={() => setSelectedCust(null)}
                            >
                              <X size={15} />
                            </button>
                          </div>
                        ) : (
                          <div className="border rounded-2" style={{ maxHeight: '130px', overflowY: 'auto' }}>
                            {custResults.length === 0 ? (
                              <div className="p-2 text-secondary">No customers matched.</div>
                            ) : (
                              custResults.map((c) => (
                                <button
                                  key={c._id}
                                  type="button"
                                  className="btn btn-sm w-100 text-start border-bottom rounded-0"
                                  onClick={() => setSelectedCust(c)}
                                >
                                  <span className="fw-semibold">{c.name}</span>{' '}
                                  <span className="text-secondary">
                                    • {c.phone || c.email}
                                  </span>
                                </button>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="row g-2 mb-3">
                        <div className="col-md-4">
                          <label className="form-label fw-semibold">Full Name *</label>
                          <input
                            type="text"
                            className="form-control form-control-sm"
                            value={newCust.name}
                            onChange={(e) => setNewCust((p) => ({ ...p, name: e.target.value }))}
                            required
                          />
                        </div>
                        <div className="col-md-4">
                          <label className="form-label fw-semibold">Email *</label>
                          <input
                            type="email"
                            className="form-control form-control-sm"
                            value={newCust.email}
                            onChange={(e) => setNewCust((p) => ({ ...p, email: e.target.value }))}
                            required
                          />
                        </div>
                        <div className="col-md-4">
                          <label className="form-label fw-semibold">Phone</label>
                          <input
                            type="tel"
                            className="form-control form-control-sm"
                            value={newCust.phone}
                            onChange={(e) => setNewCust((p) => ({ ...p, phone: e.target.value }))}
                          />
                        </div>
                      </div>
                    )}

                    <div className="row g-2 mb-3">
                      <div className="col-md-5">
                        <label className="form-label fw-semibold">Service</label>
                        <select
                          className="form-select form-select-sm"
                          value={serviceId}
                          onChange={(e) => {
                            setServiceId(e.target.value);
                            setPreferredStaffId('');
                          }}
                        >
                          {services.map((s) => (
                            <option key={s._id} value={s._id}>
                              {s.name} ({s.code})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-md-4">
                        <label className="form-label fw-semibold">Date</label>
                        <input
                          type="date"
                          className="form-control form-control-sm"
                          min={getTodayDateInput()}
                          value={apptDate}
                          onChange={(e) => setApptDate(e.target.value)}
                        />
                      </div>
                      <div className="col-md-3 d-flex align-items-end">
                        <span className="badge rounded-pill qp-badge-called w-100 py-2">
                          {(availability?.slots || []).filter((s) => s.available).length} slot(s) open
                        </span>
                      </div>
                    </div>

                    {/* Live Staff Availability Cards (must see status before booking!) */}
                    <div className="mb-3">
                      <label className="form-label fw-semibold d-flex align-items-center justify-content-between mb-2">
                        <span>Staff Availability on {apptDate}</span>
                        <span className="fw-normal text-secondary">Click a staff card to view their exact slots</span>
                      </label>

                      {availability?.staff?.length ? (
                        <div className="row g-2">
                          <div className="col-sm-6 col-md-4">
                            <button
                              type="button"
                              onClick={() => setPreferredStaffId('')}
                              className={`btn btn-sm w-100 text-start p-2 h-100 ${
                                preferredStaffId === '' ? 'border-primary bg-primary-subtle text-dark' : 'btn-light border'
                              }`}
                            >
                              <div className="fw-bold">Any Available</div>
                              <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
                                Next free staff at counter
                              </div>
                            </button>
                          </div>
                          {availability.staff.map((st) => {
                            const selected = String(preferredStaffId) === String(st._id);
                            const fullLeave = st.onFullDayLeave;
                            const partialLeave = st.hasPartialLeave;
                            return (
                              <div key={st._id} className="col-sm-6 col-md-4">
                                <button
                                  type="button"
                                  onClick={() => setPreferredStaffId(st._id)}
                                  className={`btn btn-sm w-100 text-start p-2 h-100 ${
                                    selected
                                      ? 'border-primary bg-primary-subtle text-dark'
                                      : fullLeave
                                        ? 'border-danger-subtle bg-danger-subtle text-danger-emphasis'
                                        : 'btn-light border'
                                  }`}
                                >
                                  <div className="fw-bold text-truncate">{st.name}</div>
                                  <div style={{ fontSize: '0.71rem' }}>
                                    {fullLeave ? (
                                      <span className="text-danger fw-semibold">On Leave (Full day)</span>
                                    ) : partialLeave ? (
                                      <span className="text-warning-emphasis fw-semibold">
                                        {st.openSlotsCount} open • Leave {st.leaveWindows.join(', ')}
                                      </span>
                                    ) : st.openSlotsCount > 0 ? (
                                      <span className="text-success fw-semibold">
                                        Available • {st.openSlotsCount} open
                                      </span>
                                    ) : (
                                      <span className="text-secondary">Fully booked / closed</span>
                                    )}
                                  </div>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="alert alert-light border py-2 px-3 mb-0 text-secondary">
                          No active staff assigned to this service.
                        </div>
                      )}
                    </div>

                    {/* Alert if selected staff is on leave + 1-click alternative switch */}
                    {availability?.selectedStaff &&
                      (availability.selectedStaff.onFullDayLeave ||
                        availability.selectedStaff.hasPartialLeave) && (
                        <div className="alert alert-warning py-2 px-3 mb-3">
                          <div className="fw-semibold">
                            {availability.selectedStaff.name} is on leave on {apptDate} (
                            {availability.selectedStaff.leaveWindows.join(', ')}).
                          </div>
                          {availability.alternativeStaff?.length > 0 && (
                            <div className="d-flex flex-wrap align-items-center gap-1 mt-2">
                              <span className="text-secondary me-1">Switch to available staff:</span>
                              {availability.alternativeStaff.map((alt) => (
                                <button
                                  key={alt._id}
                                  type="button"
                                  className="btn btn-sm btn-outline-primary py-0 px-2"
                                  onClick={() => setPreferredStaffId(alt._id)}
                                >
                                  {alt.name} ({alt.openSlotsCount} open)
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                    <div className="mb-3">
                      <label className="form-label fw-semibold d-flex flex-wrap align-items-center justify-content-between gap-2">
                        <span>
                          Available Time Slots
                          {availability?.selectedStaff ? ` — ${availability.selectedStaff.name}` : ''}
                        </span>
                        <span className="fw-normal text-secondary" style={{ fontSize: '0.72rem' }}>
                          White = Open • Yellow = On Leave • Grey = Booked / Past
                        </span>
                      </label>
                      {availability?.slots?.length ? (
                        <div className="d-flex flex-wrap gap-1">
                          {availability.slots.map((s) => (
                            <button
                              key={s.slot}
                              type="button"
                              disabled={!s.available}
                              onClick={() => setTimeSlot(s.slot)}
                              title={s.available ? `Open: ${s.label}` : s.reason}
                              className={`btn btn-sm ${
                                timeSlot === s.slot
                                  ? 'qp-btn-primary'
                                  : s.available
                                    ? 'btn-light border border-success-subtle text-dark'
                                    : s.onLeave
                                      ? 'btn-warning-subtle border border-warning text-warning-emphasis'
                                      : 'btn-light border text-secondary opacity-50'
                              }`}
                            >
                              {formatSlotLabel(s.slot)}
                              {!s.available && s.onLeave ? ' (Leave)' : ''}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="alert alert-warning py-2 px-3 mb-0">
                          Loading availability...
                        </div>
                      )}

                      {availability && !availability.slots.some((s) => s.available) && (
                        <div className="alert alert-warning py-2 px-3 mt-2 mb-0">
                          <div className="fw-semibold mb-1">
                            No open slots left on {apptDate}
                            {availability.selectedStaff ? ` for ${availability.selectedStaff.name}` : ''}.
                          </div>
                          {availability.nextAvailable?.length > 0 && (
                            <div className="d-flex flex-wrap gap-1">
                              <span className="text-secondary me-1">Next available:</span>
                              {availability.nextAvailable.map((na) => (
                                <button
                                  key={`${na.date}-${na.slot}`}
                                  type="button"
                                  className="btn btn-sm btn-outline-primary py-0 px-2"
                                  onClick={() => {
                                    setApptDate(na.date);
                                    setTimeSlot(na.slot);
                                  }}
                                >
                                  {na.date} • {na.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="form-label fw-semibold">
                        Notes <span className="text-secondary fw-normal">(optional)</span>
                      </label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        maxLength={250}
                        placeholder="e.g. Senior citizen priority, walk-in inquiry"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="modal-footer">
                    <button
                      type="button"
                      className="btn btn-light border btn-sm"
                      onClick={() => setWalkInOpen(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn qp-btn-primary btn-sm"
                      disabled={booking || !timeSlot}
                    >
                      {booking ? 'Issuing Token...' : 'Issue Queue Token'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
