import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Plus, Save, Settings, Trash2 } from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import HolidayCalendar from '../../components/HolidayCalendar.jsx';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import {
  EmptyState,
  ErrorAlert,
  LoadingState,
  SuccessAlert,
} from '../../components/States.jsx';

export default function AdminSettingsPage() {
  const [holidays, setHolidays] = useState([]);
  const [settings, setSettings] = useState({
    organizationName: 'QueuePilot Clinic',
    annualLeaveQuota: 20,
    workStartHour: '09:00',
    workEndHour: '18:00',
    defaultSlotMinutes: 30,
  });
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [addingHoliday, setAddingHoliday] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [yearFilter, setYearFilter] = useState('2026');
  const [newHoliday, setNewHoliday] = useState({
    date: '',
    name: '',
    type: 'Public Holiday',
  });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadData = useCallback(async () => {
    setError('');
    try {
      const res = await api.get('/holidays');
      setHolidays(res.data.data.holidays || []);
      if (res.data.data.settings) setSettings(res.data.data.settings);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load holidays & settings.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.patch('/holidays/settings', {
        organizationName: settings.organizationName.trim(),
        annualLeaveQuota: Number(settings.annualLeaveQuota),
        workStartHour: settings.workStartHour,
        workEndHour: settings.workEndHour,
        defaultSlotMinutes: Number(settings.defaultSlotMinutes),
      });
      setSettings(data.data.settings);
      setSuccess('Organization settings saved and synced live.');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save settings.'));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddHoliday = async (e) => {
    e.preventDefault();
    setAddingHoliday(true);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.post('/holidays', newHoliday);
      setSuccess(data.message || 'Holiday added.');
      setNewHoliday({ date: '', name: '', type: 'Public Holiday' });
      loadData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not add holiday.'));
    } finally {
      setAddingHoliday(false);
    }
  };

  const handleDeleteHoliday = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      const { data } = await api.delete(`/holidays/${deleteTarget._id}`);
      setSuccess(data.message || 'Holiday removed.');
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to remove holiday.'));
    } finally {
      setDeleting(false);
    }
  };

  const visibleHolidays = yearFilter
    ? holidays.filter((h) => h.date.startsWith(yearFilter))
    : holidays;

  return (
    <div>
      <div className="mb-4">
        <h1 className="h4 fw-bold mb-1">Holidays & Organization Settings</h1>
        <p className="text-secondary small mb-0">
          Manage official holidays, annual leave quota, and clinic working hours directly in MongoDB.
        </p>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessAlert message={success} onDismiss={() => setSuccess('')} />

      {loading ? (
        <LoadingState message="Loading settings & holidays..." />
      ) : (
        <div className="row g-4">
          {/* Organization Settings Form */}
          <div className="col-lg-5">
            <div className="qp-card p-4 h-100">
              <div className="d-flex align-items-center gap-2 mb-3">
                <Settings size={18} className="text-primary" />
                <h2 className="h6 fw-bold mb-0">Organization Settings</h2>
              </div>
              <form onSubmit={handleSaveSettings} className="d-flex flex-column gap-3">
                <div>
                  <label className="form-label small fw-medium">Organization Name</label>
                  <input
                    type="text"
                    className="form-control"
                    value={settings.organizationName}
                    onChange={(e) => setSettings({ ...settings, organizationName: e.target.value })}
                    required
                  />
                </div>
                <div className="row g-2">
                  <div className="col-6">
                    <label className="form-label small fw-medium">Annual Leave Quota (days)</label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      className="form-control"
                      value={settings.annualLeaveQuota}
                      onChange={(e) => setSettings({ ...settings, annualLeaveQuota: e.target.value })}
                      required
                    />
                  </div>
                  <div className="col-6">
                    <label className="form-label small fw-medium">Default Slot (mins)</label>
                    <input
                      type="number"
                      min={10}
                      max={120}
                      className="form-control"
                      value={settings.defaultSlotMinutes}
                      onChange={(e) => setSettings({ ...settings, defaultSlotMinutes: e.target.value })}
                      required
                    />
                  </div>
                </div>
                <div className="row g-2">
                  <div className="col-6">
                    <label className="form-label small fw-medium">Work Start Hour</label>
                    <input
                      type="time"
                      className="form-control"
                      value={settings.workStartHour}
                      onChange={(e) => setSettings({ ...settings, workStartHour: e.target.value })}
                      required
                    />
                  </div>
                  <div className="col-6">
                    <label className="form-label small fw-medium">Work End Hour</label>
                    <input
                      type="time"
                      className="form-control"
                      value={settings.workEndHour}
                      onChange={(e) => setSettings({ ...settings, workEndHour: e.target.value })}
                      required
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="btn qp-btn-primary d-inline-flex align-items-center justify-content-center gap-2 mt-1"
                  disabled={savingSettings}
                >
                  <Save size={15} />
                  <span>{savingSettings ? 'Saving...' : 'Save Settings'}</span>
                </button>
              </form>
            </div>
          </div>

          {/* Add Holiday Form */}
          <div className="col-lg-7">
            <div className="qp-card p-4 h-100">
              <div className="d-flex align-items-center gap-2 mb-3">
                <CalendarDays size={18} className="text-primary" />
                <h2 className="h6 fw-bold mb-0">Add Organization / Public Holiday</h2>
              </div>
              <form onSubmit={handleAddHoliday} className="row g-2 align-items-end mb-4">
                <div className="col-sm-4">
                  <label className="form-label small fw-medium">Date</label>
                  <input
                    type="date"
                    className="form-control form-control-sm"
                    value={newHoliday.date}
                    onChange={(e) => setNewHoliday({ ...newHoliday, date: e.target.value })}
                    required
                  />
                </div>
                <div className="col-sm-4">
                  <label className="form-label small fw-medium">Holiday Name</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="e.g. Founders Day"
                    value={newHoliday.name}
                    onChange={(e) => setNewHoliday({ ...newHoliday, name: e.target.value })}
                    required
                  />
                </div>
                <div className="col-sm-4">
                  <label className="form-label small fw-medium">Type</label>
                  <select
                    className="form-select form-select-sm"
                    value={newHoliday.type}
                    onChange={(e) => setNewHoliday({ ...newHoliday, type: e.target.value })}
                  >
                    <option value="Public Holiday">Public Holiday</option>
                    <option value="National Holiday">National Holiday</option>
                    <option value="Festival Holiday">Festival Holiday</option>
                    <option value="Organization Holiday">Organization Holiday</option>
                  </select>
                </div>
                <div className="col-12 mt-2">
                  <button
                    type="submit"
                    className="btn qp-btn-primary btn-sm d-inline-flex align-items-center gap-1"
                    disabled={addingHoliday}
                  >
                    <Plus size={14} />
                    <span>{addingHoliday ? 'Adding...' : 'Add Holiday'}</span>
                  </button>
                </div>
              </form>

              <div className="d-flex align-items-center justify-content-between mb-2">
                <h3 className="small fw-bold text-uppercase text-secondary mb-0">
                  Configured Holidays ({visibleHolidays.length})
                </h3>
                <select
                  className="form-select form-select-sm"
                  style={{ width: '115px' }}
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                >
                  <option value="">All Years</option>
                  <option value="2026">2026</option>
                  <option value="2027">2027</option>
                  <option value="2028">2028</option>
                </select>
              </div>

              {visibleHolidays.length === 0 ? (
                <EmptyState icon={CalendarDays} title="No holidays configured" message="Add a holiday above." />
              ) : (
                <div className="border rounded-3 overflow-auto" style={{ maxHeight: '280px' }}>
                  <table className="table table-hover mb-0 small">
                    <thead className="table-light sticky-top">
                      <tr>
                        <th>Date</th>
                        <th>Name</th>
                        <th>Type</th>
                        <th className="text-end">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleHolidays.map((h) => (
                        <tr key={h._id || h.date}>
                          <td className="fw-semibold text-nowrap">{h.date}</td>
                          <td>{h.name}</td>
                          <td>
                            <span className="badge rounded-pill text-bg-light border text-dark">
                              {h.type}
                            </span>
                          </td>
                          <td className="text-end">
                            <button
                              type="button"
                              className="btn btn-outline-danger btn-sm py-0 px-2"
                              onClick={() => setDeleteTarget(h)}
                              title="Remove holiday"
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Interactive Calendar Preview */}
          <div className="col-12">
            <HolidayCalendar holidays={holidays} title="Interactive Holiday Calendar" />
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Remove "${deleteTarget?.name}"?`}
        message={`This removes ${deleteTarget?.date} from the official holiday list immediately.`}
        confirmLabel="Remove Holiday"
        confirmVariant="danger"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteHoliday}
      />
    </div>
  );
}
