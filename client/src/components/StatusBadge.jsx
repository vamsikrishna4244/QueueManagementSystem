const STATUS_CLASS_MAP = {
  Waiting: 'qp-badge-waiting',
  Called: 'qp-badge-called',
  Serving: 'qp-badge-serving',
  Completed: 'qp-badge-completed',
  Skipped: 'qp-badge-skipped',
  Cancelled: 'qp-badge-cancelled',
};

export function StatusBadge({ status }) {
  const cls = STATUS_CLASS_MAP[status] || 'text-bg-light';
  return (
    <span className={`badge rounded-pill fw-semibold px-2 py-1 ${cls}`}>
      {status}
    </span>
  );
}

export function ActiveBadge({ isActive }) {
  return (
    <span
      className={`badge rounded-pill fw-semibold px-2 py-1 ${
        isActive ? 'qp-badge-completed' : 'qp-badge-skipped'
      }`}
    >
      {isActive ? 'Active' : 'Inactive'}
    </span>
  );
}
