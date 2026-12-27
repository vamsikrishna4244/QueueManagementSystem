import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Clock, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { getApiErrorMessage } from '../services/api.js';
import { getDashboardPath } from '../utils/format.js';
import { ErrorAlert } from '../components/States.jsx';
import { PasswordChecklist, PasswordInput } from '../components/PasswordInput.jsx';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (form.name.trim().length < 2) {
      setError('Name must be at least 2 characters.');
      return;
    }
    if (!form.email.trim()) {
      setError('Email is required.');
      return;
    }
    if (form.password.length < 8 || !/(?=.*[A-Za-z])(?=.*\d)/.test(form.password)) {
      setError('Password must be at least 8 characters and include a letter and a number.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const user = await register({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
      });
      navigate(getDashboardPath(user.role), { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Registration failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="qp-auth-bg d-flex align-items-center justify-content-center p-3 p-md-4">
      <div className="qp-card shadow-sm p-4 p-md-5 w-100" style={{ maxWidth: '480px' }}>
        <div className="text-center mb-4">
          <div className="qp-brand-mark mx-auto mb-3" style={{ width: '48px', height: '48px' }}>
            <Clock size={24} />
          </div>
          <h1 className="h4 fw-bold mb-1">Create your customer account</h1>
          <p className="text-secondary small mb-0">
            Book online, get instant tokens, and track your queue live.
          </p>
        </div>

        <ErrorAlert message={error} onDismiss={() => setError('')} />

        <form onSubmit={handleSubmit} noValidate>
          <div className="mb-3">
            <label htmlFor="reg-name" className="form-label small fw-semibold">
              Full name
            </label>
            <input
              id="reg-name"
              name="name"
              type="text"
              className="form-control"
              placeholder="e.g. Riya Sharma"
              value={form.name}
              onChange={handleChange}
              required
            />
          </div>

          <div className="row g-3 mb-3">
            <div className="col-sm-7">
              <label htmlFor="reg-email" className="form-label small fw-semibold">
                Email address
              </label>
              <input
                id="reg-email"
                name="email"
                type="email"
                className="form-control"
                placeholder="you@example.com"
                value={form.email}
                onChange={handleChange}
                autoComplete="email"
                required
              />
            </div>
            <div className="col-sm-5">
              <label htmlFor="reg-phone" className="form-label small fw-semibold">
                Phone <span className="text-secondary fw-normal">(optional)</span>
              </label>
              <input
                id="reg-phone"
                name="phone"
                type="tel"
                className="form-control"
                placeholder="9876543210"
                value={form.phone}
                onChange={handleChange}
              />
            </div>
          </div>

          <div className="row g-3 mb-2">
            <div className="col-sm-6">
              <label htmlFor="reg-password" className="form-label small fw-semibold">
                Password
              </label>
              <PasswordInput
                id="reg-password"
                name="password"
                placeholder="Min 8 chars, letter + digit"
                value={form.password}
                onChange={handleChange}
                autoComplete="new-password"
                required
              />
            </div>
            <div className="col-sm-6">
              <label htmlFor="reg-confirm" className="form-label small fw-semibold">
                Confirm password
              </label>
              <PasswordInput
                id="reg-confirm"
                name="confirmPassword"
                placeholder="Repeat password"
                value={form.confirmPassword}
                onChange={handleChange}
                autoComplete="new-password"
                required
              />
            </div>
          </div>
          <div className="mb-4">
            <PasswordChecklist password={form.password} />
          </div>

          <button
            type="submit"
            className="btn qp-btn-primary w-100 py-2 d-flex align-items-center justify-content-center gap-2"
            disabled={submitting}
          >
            <UserPlus size={17} />
            <span>{submitting ? 'Creating account...' : 'Create account'}</span>
          </button>
        </form>

        <p className="text-center text-secondary small mt-4 mb-0">
          Already have an account?{' '}
          <Link to="/login" className="fw-semibold text-decoration-none">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
