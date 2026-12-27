import { Component } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

/**
 * Catches unexpected React runtime errors and prevents blank white screens.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'An unexpected interface error occurred.',
    };
  }

  componentDidCatch(error, info) {
    console.error('UI ErrorBoundary caught:', error, info?.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-vh-100 qp-auth-bg d-flex align-items-center justify-content-center p-4">
          <div className="qp-card p-4 p-md-5 text-center shadow-sm" style={{ maxWidth: '460px' }}>
            <div
              className="mx-auto mb-3 d-inline-flex align-items-center justify-content-center rounded-circle"
              style={{ width: 52, height: 52, backgroundColor: '#fee2e2', color: '#dc2626' }}
            >
              <AlertTriangle size={24} />
            </div>
            <h1 className="h5 fw-bold mb-2">Something went wrong</h1>
            <p className="text-secondary small mb-3">{this.state.message}</p>
            <button
              type="button"
              className="btn qp-btn-primary btn-sm d-inline-flex align-items-center gap-2"
              onClick={this.handleReload}
            >
              <RefreshCw size={14} />
              <span>Reload Page</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
