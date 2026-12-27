export default function StatCard({
  label,
  value,
  subtext,
  icon: Icon,
  iconBg = '#eff6ff',
  iconColor = '#2563eb',
}) {
  return (
    <div className="qp-card p-3 p-md-4 h-100">
      <div className="d-flex align-items-start justify-content-between gap-3">
        <div>
          <div className="text-secondary small fw-medium mb-1">{label}</div>
          <div className="h3 fw-bold mb-0">{value}</div>
          {subtext && <div className="text-secondary small mt-1">{subtext}</div>}
        </div>
        {Icon && (
          <div
            className="qp-stat-icon"
            style={{ backgroundColor: iconBg, color: iconColor }}
          >
            <Icon size={21} />
          </div>
        )}
      </div>
    </div>
  );
}
