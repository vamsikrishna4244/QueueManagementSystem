import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Lock } from 'lucide-react';
import api, { getApiErrorMessage } from '../services/api.js';
import { ErrorAlert } from '../components/States.jsx';
import { PasswordChecklist, PasswordInput } from '../components/PasswordInput.jsx';

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const [token, setToken] = useState(searchParams.get('token') || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!token.trim()) {
      setError('Reset token is missing. Please open the link from Forgot Password.');
      return;
    }
    if (newPassword.length < 8 || !/(?=.*[A-Za-z])(?=.*\d)/.test(newPassword)) {
      setError('New password must be at least 8 characters and include a letter and a number.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/auth/reset-password', {
        token: token.trim(),
        newPassword,
      });
      setDone(true);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not reset password.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="qp-auth-bg d-flex align-items-center justify-content-center p-3 p-md-4">
      <div className="qp-card shadow-sm p-4 p-md-5 w-100" style={{ maxWidth: '460px' }}>
        {done ? (
          <div className="text-center py-2">
            <div
              className="qp-stat-icon mx-auto mb-3"
              style={{ width: 56, height: 56, backgroundColor: '#dcfce7', color: '#15803d' }}
            >
              <CheckCircle2 size={28} />
            </div>
            <h1 className="h4 fw-bold mb-2">Password reset complete</h1>
            <p className="text-secondary small mb-4">
              Your password has been updated. You can now sign in securely.
            </p>
            <Link to="/login" className="btn qp-btn-primary w-100 py-2">
              Go to Sign in
            </Link>
          </div>
        ) : (
          <>
            <div className="text-center mb-4">
              <div className="qp-brand-mark mx-auto mb-3" style={{ width: '48px', height: '48px' }}>
                <Lock size={22} />
              </div>
              <h1 className="h4 fw-bold mb-1">Set a new password</h1>
              <p className="text-secondary small mb-0">
                Choose a strong password (min 8 chars, letter + number).
              </p>
            </div>

            <ErrorAlert message={error} onDismiss={() => setError('')} />

            <form onSubmit={handleSubmit} noValidate>
              {!searchParams.get('token') && (
                <div className="mb-3">
                  <label htmlFor="reset-token" className="form-label small fw-semibold">
                    Reset Token
                  </label>
                  <input
                    id="reset-token"
                    type="text"
                    className="form-control font-monospace small"
                    placeholder="Paste reset token"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    required
                  />
                </div>
              )}

              <div className="mb-3">
                <label htmlFor="reset-new-pw" className="form-label small fw-semibold">
                  New password
                </label>
                <PasswordInput
                  id="reset-new-pw"
                  placeholder="Min 8 chars, letter + number"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                />
                <PasswordChecklist password={newPassword} />
              </div>

              <div className="mb-4">
                <label htmlFor="reset-confirm-pw" className="form-label small fw-semibold">
                  Confirm new password
                </label>
                <PasswordInput
                  id="reset-confirm-pw"
                  placeholder="Repeat new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </div>

              <button
                type="submit"
                className="btn qp-btn-primary w-100 py-2"
                disabled={submitting}
              >
                {submitting ? 'Updating password...' : 'Reset Password'}
              </button>
            </form>

            <p className="text-center small mt-4 mb-0">
              <Link to="/login" className="text-decoration-none fw-semibold d-inline-flex align-items-center gap-1">
                <ArrowLeft size={14} />
                <span>Back to Sign in</span>
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
