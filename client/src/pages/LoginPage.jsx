import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Clock, LogIn } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { getApiErrorMessage } from '../services/api.js';
import { getDashboardPath } from '../utils/format.js';
import { ErrorAlert } from '../components/States.jsx';
import { PasswordInput } from '../components/PasswordInput.jsx';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const user = await login(email.trim(), password);
      navigate(getDashboardPath(user.role), { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Login failed. Please check your credentials.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="qp-auth-bg d-flex align-items-center justify-content-center p-3 p-md-4">
      <div className="qp-card shadow-sm p-4 p-md-5 w-100" style={{ maxWidth: '440px' }}>
        <div className="text-center mb-4">
          <div className="qp-brand-mark mx-auto mb-3" style={{ width: '48px', height: '48px' }}>
            <Clock size={24} />
          </div>
          <h1 className="h4 fw-bold mb-1">Welcome back to QueuePilot</h1>
          <p className="text-secondary small mb-0">
            Smart Queues. Faster Service. Better Experiences.
          </p>
        </div>

        <ErrorAlert message={error} onDismiss={() => setError('')} />

        <form onSubmit={handleSubmit} noValidate>
          <div className="mb-3">
            <label htmlFor="login-email" className="form-label small fw-semibold">
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              className="form-control"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </div>

          <div className="mb-4">
            <div className="d-flex align-items-center justify-content-between mb-1">
              <label htmlFor="login-password" className="form-label small fw-semibold mb-0">
                Password
              </label>
              <Link
                to="/forgot-password"
                className="small text-decoration-none fw-medium"
              >
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              id="login-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          <button
            type="submit"
            className="btn qp-btn-primary w-100 py-2 d-flex align-items-center justify-content-center gap-2"
            disabled={submitting}
          >
            <LogIn size={17} />
            <span>{submitting ? 'Signing in...' : 'Sign in'}</span>
          </button>
        </form>

        <p className="text-center text-secondary small mt-4 mb-2">
          New customer?{' '}
          <Link to="/register" className="fw-semibold text-decoration-none">
            Create an account
          </Link>
        </p>
        <p className="text-center small mb-0">
          <Link to="/display" className="text-secondary text-decoration-none">
            Open Live Lobby Display Board →
          </Link>
        </p>
      </div>
    </div>
  );
}
