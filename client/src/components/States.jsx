import { AlertCircle, CheckCircle2, Inbox } from 'lucide-react';

export function LoadingState({ message = 'Loading...' }) {
  return (
    <div className="d-flex flex-column align-items-center justify-content-center py-5 text-secondary">
      <div className="spinner-border text-primary mb-3" role="status" />
      <span className="small fw-medium">{message}</span>
    </div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, message, action }) {
  return (
    <div className="qp-card p-5 text-center">
      <div
        className="qp-stat-icon mx-auto mb-3"
        style={{ backgroundColor: '#f1f5f9', color: '#64748b' }}
      >
        <Icon size={22} />
      </div>
      <h6 className="fw-bold mb-1">{title}</h6>
      {message && <p className="text-secondary small mb-3">{message}</p>}
      {action}
    </div>
  );
}

export function ErrorAlert({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div className="alert alert-danger d-flex align-items-center justify-content-between gap-2 py-2 px-3 small" role="alert">
      <div className="d-flex align-items-center gap-2">
        <AlertCircle size={16} className="flex-shrink-0" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button type="button" className="btn-close btn-sm" onClick={onDismiss} aria-label="Dismiss" />
      )}
    </div>
  );
}

export function SuccessAlert({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div className="alert alert-success d-flex align-items-center justify-content-between gap-2 py-2 px-3 small" role="alert">
      <div className="d-flex align-items-center gap-2">
        <CheckCircle2 size={16} className="flex-shrink-0" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button type="button" className="btn-close btn-sm" onClick={onDismiss} aria-label="Dismiss" />
      )}
    </div>
  );
}
