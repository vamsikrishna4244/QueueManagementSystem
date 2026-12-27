import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, KeyRound, MailCheck } from 'lucide-react';
import api, { getApiErrorMessage } from '../services/api.js';
import { ErrorAlert, SuccessAlert } from '../components/States.jsx';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [devResetToken, setDevResetToken] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setDevResetToken('');

    if (!email.trim()) {
      setError('Please enter your registered email address.');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post('/auth/forgot-password', {
        email: email.trim(),
      });
      setMessage(data.message);
      if (data.data?.devResetToken) {
        setDevResetToken(data.data.devResetToken);
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not process reset request.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="qp-auth-bg d-flex align-items-center justify-content-center p-3 p-md-4">
      <div className="qp-card shadow-sm p-4 p-md-5 w-100" style={{ maxWidth: '460px' }}>
        <div className="text-center mb-4">
          <div className="qp-brand-mark mx-auto mb-3" style={{ width: '48px', height: '48px' }}>
            <KeyRound size={22} />
          </div>
          <h1 className="h4 fw-bold mb-1">Forgot your password?</h1>
          <p className="text-secondary small mb-0">
            Enter your account email to generate a 15-minute reset link.
          </p>
        </div>

        <ErrorAlert message={error} onDismiss={() => setError('')} />
        <SuccessAlert message={message} onDismiss={() => setMessage('')} />

        {devResetToken && (
          <div className="alert alert-info small mb-3">
            <div className="d-flex align-items-center gap-2 fw-semibold mb-1">
              <MailCheck size={16} />
              <span>Local Dev Preview Link</span>
            </div>
            <p className="mb-2">
              In production this link is sent by email. For local testing, click below to continue:
            </p>
            <Link
              to={`/reset-password?token=${encodeURIComponent(devResetToken)}`}
              className="btn qp-btn-primary btn-sm w-100"
            >
              Open Reset Password Page →
            </Link>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="mb-4">
            <label htmlFor="forgot-email" className="form-label small fw-semibold">
              Email address
            </label>
            <input
              id="forgot-email"
              type="email"
              className="form-control"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </div>

          <button
            type="submit"
            className="btn qp-btn-primary w-100 py-2"
            disabled={submitting}
          >
            {submitting ? 'Generating reset link...' : 'Send Reset Link'}
          </button>
        </form>

        <p className="text-center small mt-4 mb-0">
          <Link to="/login" className="text-decoration-none fw-semibold d-inline-flex align-items-center gap-1">
            <ArrowLeft size={14} />
            <span>Back to Sign in</span>
          </Link>
        </p>
      </div>
    </div>
  );
}
