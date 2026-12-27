import { AlertTriangle, X } from 'lucide-react';

export default function ConfirmModal({
  open,
  title = 'Confirm action',
  message,
  confirmLabel = 'Confirm',
  confirmVariant = 'danger',
  loading = false,
  onConfirm,
  onCancel,
  children,
}) {
  if (!open) return null;

  return (
    <div className="qp-modal-backdrop" role="dialog" aria-modal="true">
      <div className="qp-card qp-modal-dialog p-4 shadow-lg">
        <div className="d-flex align-items-start justify-content-between gap-3 mb-3">
          <div className="d-flex align-items-center gap-2">
            <div
              className="d-inline-flex align-items-center justify-content-center rounded-2 p-2"
              style={{
                backgroundColor: confirmVariant === 'danger' ? '#fee2e2' : '#eff6ff',
                color: confirmVariant === 'danger' ? '#b91c1c' : '#2563eb',
              }}
            >
              <AlertTriangle size={18} />
            </div>
            <h5 className="mb-0 fw-bold">{title}</h5>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-light"
            onClick={onCancel}
            disabled={loading}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>
        {message && <p className="text-secondary mb-3">{message}</p>}
        {children}
        <div className="d-flex justify-content-end gap-2 mt-4">
          <button
            type="button"
            className="btn btn-light border"
            onClick={onCancel}
            disabled={loading}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`btn btn-${confirmVariant}`}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
