import { useState } from 'react';
import { BellRing, KeyRound, Save, Shield, UserCircle, Volume2, VolumeX } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket } from '../context/SocketContext.jsx';
import api, { getApiErrorMessage } from '../services/api.js';
import { ErrorAlert, SuccessAlert } from '../components/States.jsx';
import { PasswordChecklist, PasswordInput } from '../components/PasswordInput.jsx';

export default function ProfilePage() {
  const { user, setUser } = useAuth();
  const { soundEnabled, toggleSound, testAlert, notificationPermission } = useSocket();
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwError('');
    setPwSuccess('');

    if (pwForm.newPassword.length < 8 || !/(?=.*[A-Za-z])(?=.*\d)/.test(pwForm.newPassword)) {
      setPwError('New password must be at least 8 characters and include a letter and a number.');
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwError('New passwords do not match.');
      return;
    }

    setPwSaving(true);
    try {
      const { data } = await api.patch('/auth/password', {
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
      });
      setPwSuccess(data.message || 'Password changed successfully.');
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setPwError(getApiErrorMessage(err, 'Failed to change password.'));
    } finally {
      setPwSaving(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (name.trim().length < 2) {
      setError('Name must be at least 2 characters.');
      return;
    }

    setSaving(true);
    try {
      const { data } = await api.patch('/auth/profile', {
        name: name.trim(),
        phone: phone.trim(),
      });
      setUser(data.data.user);
      setSuccess('Profile updated successfully.');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not update profile.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: '720px' }}>
      <div className="mb-4">
        <h1 className="h4 fw-bold mb-1">My Profile</h1>
        <p className="text-secondary small mb-0">
          Manage your account details.
        </p>
      </div>

      <div className="qp-card p-4">
        <div className="d-flex align-items-center gap-3 pb-3 mb-4 border-bottom">
          <div className="qp-stat-icon" style={{ backgroundColor: '#eff6ff', color: '#2563eb' }}>
            <UserCircle size={24} />
          </div>
          <div>
            <div className="fw-bold">{user?.name}</div>
            <div className="text-secondary small">{user?.email}</div>
          </div>
          <span className="badge rounded-pill qp-badge-called text-capitalize ms-auto">
            {user?.role}
          </span>
        </div>

        <ErrorAlert message={error} onDismiss={() => setError('')} />
        <SuccessAlert message={success} onDismiss={() => setSuccess('')} />

        <form onSubmit={handleSubmit} noValidate>
          <div className="row g-3">
            <div className="col-md-6">
              <label htmlFor="profile-name" className="form-label small fw-semibold">
                Full name
              </label>
              <input
                id="profile-name"
                type="text"
                className="form-control"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="col-md-6">
              <label htmlFor="profile-phone" className="form-label small fw-semibold">
                Phone number
              </label>
              <input
                id="profile-phone"
                type="tel"
                className="form-control"
                placeholder="e.g. 9876543210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>

            <div className="col-md-6">
              <label className="form-label small fw-semibold">Email address</label>
              <input
                type="email"
                className="form-control bg-light"
                value={user?.email || ''}
                disabled
              />
            </div>

            <div className="col-md-6">
              <label className="form-label small fw-semibold">Account role</label>
              <input
                type="text"
                className="form-control bg-light text-capitalize"
                value={user?.role || ''}
                disabled
              />
            </div>
          </div>

          {user?.role === 'staff' && (
            <div className="mt-4 pt-3 border-top">
              <div className="d-flex align-items-center gap-2 small fw-semibold mb-2">
                <Shield size={15} className="text-primary" />
                <span>Assigned Services</span>
              </div>
              {user.assignedServices?.length ? (
                <div className="d-flex flex-wrap gap-2">
                  {user.assignedServices.map((svc) => (
                    <span
                      key={svc._id}
                      className="badge rounded-pill text-bg-light border text-dark px-3 py-2"
                    >
                      {svc.name} ({svc.code})
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-secondary small mb-0">
                  No services assigned yet. Contact an administrator.
                </p>
              )}
            </div>
          )}

          <div className="mt-4">
            <button
              type="submit"
              className="btn qp-btn-primary d-inline-flex align-items-center gap-2"
              disabled={saving}
            >
              <Save size={16} />
              <span>{saving ? 'Saving...' : 'Save changes'}</span>
            </button>
          </div>
        </form>
      </div>

      <div className="qp-card p-4 mt-4">
        <div className="d-flex align-items-center gap-2 mb-3">
          <KeyRound size={18} className="text-primary" />
          <h2 className="h6 fw-bold mb-0">Change Password</h2>
        </div>

        <ErrorAlert message={pwError} onDismiss={() => setPwError('')} />
        <SuccessAlert message={pwSuccess} onDismiss={() => setPwSuccess('')} />

        <form onSubmit={handleChangePassword} noValidate>
          <div className="row g-3">
            <div className="col-md-4">
              <label className="form-label small fw-semibold">Current password</label>
              <PasswordInput
                value={pwForm.currentPassword}
                onChange={(e) => setPwForm((p) => ({ ...p, currentPassword: e.target.value }))}
                autoComplete="current-password"
                required
              />
            </div>
            <div className="col-md-4">
              <label className="form-label small fw-semibold">New password</label>
              <PasswordInput
                placeholder="Min 8 chars, letter + digit"
                value={pwForm.newPassword}
                onChange={(e) => setPwForm((p) => ({ ...p, newPassword: e.target.value }))}
                autoComplete="new-password"
                required
              />
            </div>
            <div className="col-md-4">
              <label className="form-label small fw-semibold">Confirm new password</label>
              <PasswordInput
                value={pwForm.confirmPassword}
                onChange={(e) => setPwForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                autoComplete="new-password"
                required
              />
            </div>
          </div>
          <PasswordChecklist password={pwForm.newPassword} />
          <div className="mt-3">
            <button type="submit" className="btn btn-outline-primary btn-sm" disabled={pwSaving}>
              {pwSaving ? 'Updating...' : 'Update password'}
            </button>
          </div>
        </form>
      </div>

      <div className="qp-card p-4 mt-4">
        <div className="d-flex align-items-center gap-2 mb-3">
          <BellRing size={18} className="text-primary" />
          <h2 className="h6 fw-bold mb-0">Queue Call Notifications</h2>
        </div>
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
          <div className="small text-secondary">
            <div>
              Sound chime:{' '}
              <strong className={soundEnabled ? 'text-success' : 'text-dark'}>
                {soundEnabled ? 'Enabled' : 'Muted'}
              </strong>
            </div>
            <div>
              Browser desktop alerts:{' '}
              <strong className="text-capitalize text-dark">{notificationPermission}</strong>
            </div>
          </div>
          <div className="d-flex gap-2">
            <button
              type="button"
              className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
              onClick={toggleSound}
            >
              {soundEnabled ? <Volume2 size={15} className="text-primary" /> : <VolumeX size={15} />}
              <span>{soundEnabled ? 'Mute Sound' : 'Enable Sound'}</span>
            </button>
            <button
              type="button"
              className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
              onClick={testAlert}
            >
              <BellRing size={15} />
              <span>Test Alert</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
