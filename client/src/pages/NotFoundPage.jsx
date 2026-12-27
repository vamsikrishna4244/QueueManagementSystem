import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <div className="qp-auth-bg min-vh-100 d-flex align-items-center justify-content-center p-4">
      <div className="qp-card p-5 text-center shadow-sm" style={{ maxWidth: '440px' }}>
        <div
          className="qp-stat-icon mx-auto mb-3"
          style={{ width: 56, height: 56, backgroundColor: '#eef2ff', color: '#4f46e5' }}
        >
          <Compass size={26} />
        </div>
        <div className="display-6 fw-bold mb-1">404</div>
        <h1 className="h5 fw-bold mb-2">Page not found</h1>
        <p className="text-secondary small mb-4">
          The page you are looking for doesn’t exist or may have been moved.
        </p>
        <Link to="/" className="btn qp-btn-primary btn-sm d-inline-flex align-items-center gap-1">
          <ArrowLeft size={15} />
          <span>Back to QueuePilot</span>
        </Link>
      </div>
    </div>
  );
}
