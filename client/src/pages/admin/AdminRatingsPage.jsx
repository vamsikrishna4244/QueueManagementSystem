import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MessageSquareQuote, RefreshCw, Star } from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import { EmptyState, ErrorAlert, LoadingState } from '../../components/States.jsx';
import StarRow from '../../components/StarRow.jsx';
import { formatDateTime } from '../../utils/format.js';

export default function AdminRatingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [staffFilter, setStaffFilter] = useState(searchParams.get('staffId') || '');
  const [serviceFilter, setServiceFilter] = useState('');
  const [ratingFilter, setRatingFilter] = useState('');
  const [page, setPage] = useState(1);

  const [services, setServices] = useState([]);
  const [data, setData] = useState({
    staffSummary: [],
    reviews: [],
    pagination: { page: 1, total: 0, totalPages: 1 },
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/services').then((res) => setServices(res.data.data.services || [])).catch(() => {});
  }, []);

  const loadRatings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 20 };
      if (staffFilter) params.staffId = staffFilter;
      if (serviceFilter) params.serviceId = serviceFilter;
      if (ratingFilter) params.rating = Number(ratingFilter);

      const res = await api.get('/admin/ratings', { params });
      setData(res.data.data);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load staff ratings.'));
    } finally {
      setLoading(false);
    }
  }, [staffFilter, serviceFilter, ratingFilter, page]);

  useEffect(() => {
    loadRatings();
  }, [loadRatings]);

  const handleSelectStaffCard = (staffId) => {
    const next = staffFilter === staffId ? '' : staffId;
    setStaffFilter(next);
    setPage(1);
    setSearchParams(next ? { staffId: next } : {});
  };

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">Staff Ratings & Customer Feedback</h1>
          <p className="text-secondary small mb-0">
            Review every staff member&apos;s average rating along with individual customer scores and feedback reasons.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
          onClick={loadRatings}
        >
          <RefreshCw size={14} />
          <span>Refresh</span>
        </button>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />

      {/* Per-staff rating summary cards */}
      {data.staffSummary.length > 0 && (
        <div className="row g-3 mb-4">
          {data.staffSummary.map((st) => {
            const active = staffFilter === st.staffId;
            return (
              <div key={st.staffId} className="col-md-6 col-xl-4">
                <div
                  className={`qp-card p-3 text-start w-100 h-100 d-flex flex-column ${
                    active ? 'border-primary shadow-sm' : ''
                  }`}
                  style={{
                    borderWidth: active ? '2px' : '1px',
                    backgroundColor: active ? '#f8faff' : '#ffffff',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectStaffCard(st.staffId)}
                    className="btn p-0 text-start w-100 flex-grow-1 border-0 bg-transparent"
                  >
                  <div className="d-flex align-items-start justify-content-between gap-2 mb-2">
                    <div>
                      <div className="fw-bold d-flex align-items-center gap-1">
                        <span>{st.name}</span>
                        {st.role === 'receptionist' && (
                          <span className="badge rounded-pill qp-badge-called" style={{ fontSize: '0.62rem' }}>
                            Reception
                          </span>
                        )}
                      </div>
                      <div className="text-secondary" style={{ fontSize: '0.75rem' }}>
                        {st.role === 'receptionist'
                          ? 'Walk-in front-desk service'
                          : st.services.map((s) => s.code).join(', ') || 'Unassigned'}
                      </div>
                    </div>
                    <div className="text-end">
                      <div className="h5 fw-bold mb-0 text-primary">
                        {st.ratingCount > 0 ? st.avgRating.toFixed(1) : '—'}
                      </div>
                      <div className="text-secondary" style={{ fontSize: '0.7rem' }}>
                        {st.ratingCount} review{st.ratingCount === 1 ? '' : 's'}
                      </div>
                    </div>
                  </div>
                  <div className="mb-2">
                    <StarRow rating={st.avgRating} />
                  </div>
                  {/* Mini 5..1 star distribution */}
                  <div className="d-flex flex-column gap-1">
                    {[5, 4, 3, 2, 1].map((star) => {
                      const count = st.stars?.[star] || 0;
                      const pct = st.ratingCount > 0 ? Math.round((count / st.ratingCount) * 100) : 0;
                      return (
                        <div key={star} className="d-flex align-items-center gap-2" style={{ fontSize: '0.72rem' }}>
                          <span className="text-secondary" style={{ width: '24px' }}>
                            {star}★
                          </span>
                          <div className="progress flex-grow-1" style={{ height: '6px' }}>
                            <div
                              className="progress-bar"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: star >= 4 ? '#16a34a' : star === 3 ? '#f59e0b' : '#dc2626',
                              }}
                            />
                          </div>
                          <span className="text-secondary text-end" style={{ width: '22px' }}>
                            {count}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  </button>
                  <div className="mt-2 pt-2 border-top d-flex justify-content-end">
                    <Link
                      to={`/admin/staff/${st.staffId}`}
                      className="small fw-medium text-primary text-decoration-none"
                    >
                      View 360° Profile →
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Filter Bar */}
      <div className="qp-card p-3 mb-3 d-flex flex-wrap align-items-center gap-2">
        <select
          className="form-select form-select-sm"
          style={{ width: '190px' }}
          value={staffFilter}
          onChange={(e) => {
            setStaffFilter(e.target.value);
            setPage(1);
            setSearchParams(e.target.value ? { staffId: e.target.value } : {});
          }}
        >
          <option value="">All staff members</option>
          {data.staffSummary.map((st) => (
            <option key={st.staffId} value={st.staffId}>
              {st.name}
            </option>
          ))}
        </select>

        <select
          className="form-select form-select-sm"
          style={{ width: '190px' }}
          value={serviceFilter}
          onChange={(e) => {
            setServiceFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All services</option>
          {services.map((s) => (
            <option key={s._id} value={s._id}>
              {s.name} ({s.code})
            </option>
          ))}
        </select>

        <select
          className="form-select form-select-sm"
          style={{ width: '145px' }}
          value={ratingFilter}
          onChange={(e) => {
            setRatingFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All ratings</option>
          <option value="5">5 stars</option>
          <option value="4">4 stars</option>
          <option value="3">3 stars</option>
          <option value="2">2 stars</option>
          <option value="1">1 star</option>
        </select>

        {(staffFilter || serviceFilter || ratingFilter) && (
          <button
            type="button"
            className="btn btn-light border btn-sm"
            onClick={() => {
              setStaffFilter('');
              setServiceFilter('');
              setRatingFilter('');
              setPage(1);
              setSearchParams({});
            }}
          >
            Clear Filters
          </button>
        )}

        <span className="small text-secondary ms-auto">
          Showing {data.reviews.length} of {data.pagination.total} review(s)
        </span>
      </div>

      {/* Detailed Reviews Table */}
      {loading ? (
        <LoadingState message="Loading customer ratings..." />
      ) : data.reviews.length === 0 ? (
        <EmptyState
          icon={MessageSquareQuote}
          title="No ratings found"
          message="No customer reviews match the current filters."
        />
      ) : (
        <div className="qp-card overflow-hidden">
          <div className="table-responsive">
            <table className="table table-hover mb-0 small">
              <thead className="table-light">
                <tr>
                  <th>Staff Member</th>
                  <th>Customer</th>
                  <th>Service / Token</th>
                  <th>Rating</th>
                  <th>Customer Reason / Feedback</th>
                  <th>Rated At</th>
                </tr>
              </thead>
              <tbody>
                {data.reviews.map((rev) => (
                  <tr key={rev._id}>
                    <td className="fw-semibold">
                      {rev.staff ? rev.staff.name : <span className="text-secondary">—</span>}
                      <div>
                        <span
                          className={`badge rounded-pill mt-1 ${
                            rev.reviewType === 'reception' ? 'qp-badge-called' : 'text-bg-light border text-dark'
                          }`}
                          style={{ fontSize: '0.65rem' }}
                        >
                          {rev.reviewType === 'reception' ? 'Front Desk' : rev.counterLabel || 'Service'}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div className="fw-medium">{rev.customer.name}</div>
                      <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
                        {rev.customer.email}
                      </div>
                    </td>
                    <td>
                      <span className="qp-token-chip me-1">{rev.displayCode}</span>
                      <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
                        {rev.service.name} • {rev.appointmentDate}
                      </div>
                    </td>
                    <td className="text-nowrap">
                      <StarRow rating={rev.rating} />
                      <div className="fw-semibold mt-1" style={{ fontSize: '0.75rem' }}>
                        {rev.rating}/5
                      </div>
                    </td>
                    <td style={{ maxWidth: '300px' }}>
                      {rev.feedback ? (
                        <span className="fst-italic">“{rev.feedback}”</span>
                      ) : (
                        <span className="text-secondary">No comment provided</span>
                      )}
                    </td>
                    <td className="text-secondary text-nowrap">
                      {formatDateTime(rev.ratedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.pagination.totalPages > 1 && (
            <div className="px-3 py-2 border-top d-flex align-items-center justify-content-between small">
              <span className="text-secondary">
                Page {data.pagination.page} of {data.pagination.totalPages}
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
                  disabled={page >= data.pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
