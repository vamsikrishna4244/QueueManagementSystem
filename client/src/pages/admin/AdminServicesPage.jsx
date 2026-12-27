import { useCallback, useEffect, useState } from 'react';
import { Briefcase, Edit2, Plus, Power, X } from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import { ActiveBadge } from '../../components/StatusBadge.jsx';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import {
  EmptyState,
  ErrorAlert,
  LoadingState,
  SuccessAlert,
} from '../../components/States.jsx';

const EMPTY_FORM = {
  name: '',
  code: '',
  description: '',
  avgDurationMinutes: 15,
  dailyCapacity: 100,
};

export default function AdminServicesPage() {
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  const [toggleTarget, setToggleTarget] = useState(null);
  const [toggling, setToggling] = useState(false);

  const loadServices = useCallback(async () => {
    setError('');
    try {
      const { data } = await api.get('/services');
      setServices(data.data.services || []);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load services.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadServices();
  }, [loadServices]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalError('');
    setModalOpen(true);
  };

  const openEdit = (service) => {
    setEditing(service);
    setForm({
      name: service.name,
      code: service.code,
      description: service.description || '',
      avgDurationMinutes: service.avgDurationMinutes,
      dailyCapacity: service.dailyCapacity,
    });
    setModalError('');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setModalError('');
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        description: form.description.trim(),
        avgDurationMinutes: Number(form.avgDurationMinutes),
        dailyCapacity: Number(form.dailyCapacity),
      };
      if (editing) {
        await api.patch(`/services/${editing._id}`, payload);
        setSuccess(`Updated service "${payload.name}".`);
      } else {
        await api.post('/services', payload);
        setSuccess(`Created service "${payload.name}".`);
      }
      setModalOpen(false);
      loadServices();
    } catch (err) {
      setModalError(getApiErrorMessage(err, 'Failed to save service.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!toggleTarget) return;
    setToggling(true);
    setError('');
    try {
      const next = !toggleTarget.isActive;
      await api.patch(`/services/${toggleTarget._id}/status`, { isActive: next });
      setSuccess(`Service "${toggleTarget.name}" ${next ? 'activated' : 'deactivated'}.`);
      setToggleTarget(null);
      loadServices();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to change service status.'));
    } finally {
      setToggling(false);
    }
  };

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">Manage Services</h1>
          <p className="text-secondary small mb-0">
            Configure service codes, durations, daily capacity, and availability.
          </p>
        </div>
        <button
          type="button"
          className="btn qp-btn-primary btn-sm d-inline-flex align-items-center gap-1"
          onClick={openCreate}
        >
          <Plus size={16} />
          <span>New Service</span>
        </button>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessAlert message={success} onDismiss={() => setSuccess('')} />

      {loading ? (
        <LoadingState message="Loading services..." />
      ) : services.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No services found"
          message="Add a service so customers can start booking appointments."
          action={
            <button type="button" className="btn qp-btn-primary btn-sm" onClick={openCreate}>
              Create Service
            </button>
          }
        />
      ) : (
        <div className="qp-card overflow-hidden">
          <div className="table-responsive">
            <table className="table table-hover mb-0 small">
              <thead className="table-light">
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>Avg Duration</th>
                  <th>Daily Capacity</th>
                  <th>Waiting Today</th>
                  <th>Status</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {services.map((service) => (
                  <tr key={service._id}>
                    <td>
                      <span className="qp-token-chip">{service.code}</span>
                    </td>
                    <td>
                      <div className="fw-semibold">{service.name}</div>
                      {service.description && (
                        <div className="text-secondary text-truncate" style={{ maxWidth: '260px' }}>
                          {service.description}
                        </div>
                      )}
                    </td>
                    <td>{service.avgDurationMinutes} min</td>
                    <td>{service.dailyCapacity}</td>
                    <td>{service.waitingCount ?? 0}</td>
                    <td>
                      <ActiveBadge isActive={service.isActive} />
                    </td>
                    <td className="text-end">
                      <div className="d-inline-flex gap-2">
                        <button
                          type="button"
                          className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
                          onClick={() => openEdit(service)}
                        >
                          <Edit2 size={14} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm d-inline-flex align-items-center gap-1 ${
                            service.isActive ? 'btn-outline-danger' : 'btn-outline-success'
                          }`}
                          onClick={() => setToggleTarget(service)}
                        >
                          <Power size={14} />
                          <span>{service.isActive ? 'Deactivate' : 'Activate'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="qp-modal-backdrop" role="dialog" aria-modal="true">
          <div className="qp-card qp-modal-dialog p-4 shadow-lg">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold mb-0">{editing ? 'Edit Service' : 'New Service'}</h5>
              <button
                type="button"
                className="btn btn-sm btn-light"
                onClick={() => setModalOpen(false)}
                disabled={saving}
              >
                <X size={16} />
              </button>
            </div>

            <ErrorAlert message={modalError} onDismiss={() => setModalError('')} />

            <form onSubmit={handleSave}>
              <div className="row g-3 mb-3">
                <div className="col-sm-8">
                  <label className="form-label small fw-semibold">Service Name</label>
                  <input
                    type="text"
                    className="form-control"
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    required
                  />
                </div>
                <div className="col-sm-4">
                  <label className="form-label small fw-semibold">Code (2–5 chars)</label>
                  <input
                    type="text"
                    className="form-control text-uppercase"
                    maxLength={5}
                    placeholder="GEN"
                    value={form.code}
                    onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))}
                    required
                  />
                </div>
              </div>

              <div className="mb-3">
                <label className="form-label small fw-semibold">Description</label>
                <textarea
                  className="form-control"
                  rows={2}
                  maxLength={300}
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                />
              </div>

              <div className="row g-3 mb-4">
                <div className="col-sm-6">
                  <label className="form-label small fw-semibold">Avg Duration (min)</label>
                  <input
                    type="number"
                    className="form-control"
                    min={1}
                    max={240}
                    value={form.avgDurationMinutes}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, avgDurationMinutes: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="col-sm-6">
                  <label className="form-label small fw-semibold">Daily Capacity</label>
                  <input
                    type="number"
                    className="form-control"
                    min={1}
                    max={2000}
                    value={form.dailyCapacity}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, dailyCapacity: e.target.value }))
                    }
                    required
                  />
                </div>
              </div>

              <div className="d-flex justify-content-end gap-2">
                <button
                  type="button"
                  className="btn btn-light border"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn qp-btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Service'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(toggleTarget)}
        title={toggleTarget?.isActive ? 'Deactivate service?' : 'Activate service?'}
        message={
          toggleTarget
            ? toggleTarget.isActive
              ? `"${toggleTarget.name}" will be hidden from new customer bookings. Existing history remains intact.`
              : `"${toggleTarget.name}" will become available for new customer bookings.`
            : ''
        }
        confirmLabel={toggleTarget?.isActive ? 'Deactivate' : 'Activate'}
        confirmVariant={toggleTarget?.isActive ? 'danger' : 'primary'}
        loading={toggling}
        onConfirm={handleToggleStatus}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}
