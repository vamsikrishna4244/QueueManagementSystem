import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, MessageSquareQuote, RefreshCw, Search, Star, UserPlus } from 'lucide-react';
import api, { getApiErrorMessage } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import StatCard from '../components/StatCard.jsx';
import { EmptyState, ErrorAlert, LoadingState } from '../components/States.jsx';
import StarRow from '../components/StarRow.jsx';
import { formatDateTime } from '../utils/format.js';

export default function MyRatingsPage() {
  const { user } = useAuth();
  const isReception = user?.role === 'receptionist';
  const [data, setData] = useState({
    summary: { avgRating: 0, ratingCount: 0, stars: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }, walkInsTotal: 0, completed: 0 },
    reviews: [],
  });
  const [starFilter, setStarFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadRatings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/queue/my-ratings');
      setData(res.data.data);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load your ratings.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRatings();
  }, [loadRatings]);

  const filteredReviews = useMemo(() => {
    let list = data.reviews || [];
    if (starFilter) list = list.filter((r) => String(r.rating) === starFilter);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (r) =>
          (r.customerName || '').toLowerCase().includes(q) ||
          (r.displayCode || '').toLowerCase().includes(q) ||
          (r.serviceName || '').toLowerCase().includes(q) ||
          (r.feedback || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [data.reviews, starFilter, search]);

  const { summary } = data;

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">
            {isReception ? 'My Front-Desk Ratings & Walk-Ins' : 'My Ratings & Customer Feedback'}
          </h1>
          <p className="text-secondary small mb-0">
            {isReception
              ? 'Customer feedback submitted for walk-in tokens you registered at reception.'
              : 'Live customer ratings and comments from visits you completed.'}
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

      {loading ? (
        <LoadingState message="Loading your customer reviews..." />
      ) : (
        <>
          <div className="row g-3 mb-4">
            <div className="col-sm-6 col-xl-4">
              <StatCard
                label="Average Rating"
                value={summary.ratingCount > 0 ? `${summary.avgRating.toFixed(1)} / 5` : '—'}
                subtext={`${summary.ratingCount} customer review(s)`}
                icon={Star}
                iconBg="#fef3c7"
                iconColor="#b45309"
              />
            </div>
            <div className="col-sm-6 col-xl-4">
              <StatCard
                label={isReception ? 'Walk-Ins Issued' : 'Completed Visits'}
                value={isReception ? summary.walkInsTotal : summary.completed}
                subtext={isReception ? `${summary.completed} completed` : 'All-time tokens completed'}
                icon={isReception ? UserPlus : CheckCircle2}
                iconBg="#eff6ff"
                iconColor="#2563eb"
              />
            </div>
            <div className="col-sm-12 col-xl-4">
              <div className="qp-card p-3 h-100">
                <div className="small fw-semibold text-secondary mb-2">Star Distribution</div>
                <div className="d-flex flex-column gap-1">
                  {[5, 4, 3, 2, 1].map((n) => {
                    const count = summary.stars?.[n] || 0;
                    const pct = summary.ratingCount ? Math.round((count / summary.ratingCount) * 100) : 0;
                    return (
                      <div key={n} className="d-flex align-items-center gap-2" style={{ fontSize: '0.75rem' }}>
                        <span style={{ width: '24px' }}>{n}★</span>
                        <div className="progress flex-grow-1" style={{ height: '7px' }}>
                          <div
                            className="progress-bar"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: n >= 4 ? '#16a34a' : n === 3 ? '#f59e0b' : '#dc2626',
                            }}
                          />
                        </div>
                        <span className="text-secondary text-end" style={{ width: '24px' }}>
                          {count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="qp-card p-3 mb-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
            <div className="d-flex flex-wrap align-items-center gap-2">
              <label htmlFor="my-ratings-star-filter" className="visually-hidden">
                Filter reviews by star rating
              </label>
              <select
                id="my-ratings-star-filter"
                className="form-select form-select-sm"
                style={{ width: '135px' }}
                value={starFilter}
                onChange={(e) => setStarFilter(e.target.value)}
              >
                <option value="">All stars</option>
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={String(n)}>
                    {n} ★ only
                  </option>
                ))}
              </select>
              <label htmlFor="my-ratings-search" className="visually-hidden">
                Search reviews by token, service, or feedback
              </label>
              <div className="input-group input-group-sm" style={{ width: '240px' }}>
                <span className="input-group-text bg-white">
                  <Search size={13} className="text-secondary" />
                </span>
                <input
                  id="my-ratings-search"
                  type="text"
                  className="form-control"
                  placeholder="Search token, service, feedback..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <span className="small text-secondary">
              Showing {filteredReviews.length} of {data.reviews.length} review(s)
            </span>
          </div>

          {filteredReviews.length === 0 ? (
            <EmptyState
              icon={MessageSquareQuote}
              title="No matching reviews yet"
              message="Customer feedback will appear here as visits are completed and rated."
            />
          ) : (
            <div className="qp-card overflow-hidden">
              <div className="table-responsive">
                <table className="table table-hover mb-0 small">
                  <thead className="table-light">
                    <tr>
                      <th>Customer</th>
                      <th>Token & Service</th>
                      <th>Rating</th>
                      <th>Customer Feedback</th>
                      <th>Rated On</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredReviews.map((rev) => (
                      <tr key={rev._id}>
                        <td className="fw-semibold">{rev.customerName}</td>
                        <td>
                          <span className="qp-token-chip me-1">{rev.displayCode}</span>
                          <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
                            {rev.serviceName} • {rev.appointmentDate}
                          </div>
                        </td>
                        <td className="text-nowrap">
                          <StarRow rating={rev.rating} />
                          <div className="fw-semibold mt-1">{rev.rating}/5</div>
                        </td>
                        <td className="fst-italic">
                          {rev.feedback ? `“${rev.feedback}”` : <span className="text-secondary fst-normal">No comment</span>}
                        </td>
                        <td className="text-secondary text-nowrap">
                          {formatDateTime(rev.ratedAt)}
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
    </div>
  );
}
