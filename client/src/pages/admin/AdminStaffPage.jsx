import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarOff, KeyRound, Plus, Power, Search, Shield, Star, Users, X } from 'lucide-react';
import api, { getApiErrorMessage } from '../../services/api.js';
import { ActiveBadge } from '../../components/StatusBadge.jsx';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import {
  EmptyState,
  ErrorAlert,
  LoadingState,
  SuccessAlert,
} from '../../components/States.jsx';

export default function AdminStaffPage() {
  const [staffList, setStaffList] = useState([]);
  const [services, setServices] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [leaveSummary, setLeaveSummary] = useState([]);
  const [leaveStaffFilter, setLeaveStaffFilter] = useState('');
  const [workloadMap, setWorkloadMap] = useState({});
  const [ratingMap, setRatingMap] = useState({});
  const [roleFilter, setRoleFilter] = useState('team');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    role: 'staff',
    assignedServices: [],
  });
  const [creating, setCreating] = useState(false);
  const [modalError, setModalError] = useState('');

  const [assignTarget, setAssignTarget] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [savingAssign, setSavingAssign] = useState(false);

  const [toggleTarget, setToggleTarget] = useState(null);
  const [toggling, setToggling] = useState(false);

  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  const [revokeLeaveTarget, setRevokeLeaveTarget] = useState(null);
  const [revokingLeave, setRevokingLeave] = useState(false);

  const loadData = useCallback(async (searchQuery = '') => {
    setError('');
    try {
      const [usersRes, servicesRes, leavesRes, ratingsRes, workloadRes] = await Promise.all([
        api.get('/admin/users', {
          params: { role: roleFilter, limit: 100, ...(searchQuery ? { search: searchQuery } : {}) },
        }),
        api.get('/services'),
        api.get('/leaves', { params: { status: 'Active' } }),
        api.get('/admin/ratings', { params: { limit: 1 } }),
        api.get('/admin/staff-workload'),
      ]);
      setStaffList(usersRes.data.data.users || []);
      setServices(servicesRes.data.data.services || []);
      setLeaves(leavesRes.data.data.leaves || []);
      setLeaveSummary(leavesRes.data.data.staffSummary || []);
      const rMap = {};
      for (const r of ratingsRes.data.data.staffSummary || []) {
        rMap[String(r.staffId)] = r;
      }
      setRatingMap(rMap);
      const wMap = {};
      for (const w of workloadRes.data.data.workload || []) {
        wMap[String(w.staffId)] = w;
      }
      setWorkloadMap(wMap);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load staff data.'));
    } finally {
      setLoading(false);
    }
  }, [roleFilter]);

  const handleRevokeLeave = async () => {
    if (!revokeLeaveTarget) return;
    setRevokingLeave(true);
    setError('');
    try {
      await api.patch(`/leaves/${revokeLeaveTarget._id}/cancel`);
      setSuccess(`Revoked leave for ${revokeLeaveTarget.staffId?.name || 'staff'} on ${revokeLeaveTarget.date}.`);
      setRevokeLeaveTarget(null);
      loadData(search.trim());
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not revoke leave.'));
    } finally {
      setRevokingLeave(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetTarget) return;
    setModalError('');
    setResetting(true);
    try {
      const { data } = await api.patch(`/admin/staff/${resetTarget._id}/password`, {
        newPassword,
      });
      setSuccess(data.message || 'Password reset.');
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      setModalError(getApiErrorMessage(err, 'Failed to reset password.'));
    } finally {
      setResetting(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleIdInArray = (arr, id) =>
    arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id];

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    setModalError('');
    setCreating(true);
    try {
      await api.post('/admin/staff', {
        name: createForm.name.trim(),
        email: createForm.email.trim(),
        phone: createForm.phone.trim(),
        password: createForm.password,
        role: createForm.role,
        assignedServices: createForm.role === 'staff' ? createForm.assignedServices : [],
      });
      setSuccess(
        `${createForm.role === 'receptionist' ? 'Receptionist' : 'Staff'} account created for ${createForm.name.trim()}.`
      );
      setCreateOpen(false);
      setCreateForm({
        name: '',
        email: '',
        phone: '',
        password: '',
        role: 'staff',
        assignedServices: [],
      });
      loadData();
    } catch (err) {
      setModalError(getApiErrorMessage(err, 'Failed to create staff member.'));
    } finally {
      setCreating(false);
    }
  };

  const openAssign = (staff) => {
    setAssignTarget(staff);
    setSelectedIds((staff.assignedServices || []).map((s) => s._id));
    setModalError('');
  };

  const handleSaveAssign = async () => {
    if (!assignTarget) return;
    setSavingAssign(true);
    setModalError('');
    try {
      await api.patch(`/admin/staff/${assignTarget._id}/assignments`, {
        assignedServices: selectedIds,
      });
      setSuccess(`Updated service assignments for ${assignTarget.name}.`);
      setAssignTarget(null);
      loadData();
    } catch (err) {
      setModalError(getApiErrorMessage(err, 'Failed to update assignments.'));
    } finally {
      setSavingAssign(false);
    }
  };

  const handleToggleActive = async () => {
    if (!toggleTarget) return;
    setToggling(true);
    setError('');
    try {
      const next = !toggleTarget.isActive;
      await api.patch(`/admin/staff/${toggleTarget._id}`, { isActive: next });
      setSuccess(`${toggleTarget.name} ${next ? 'activated' : 'deactivated'}.`);
      setToggleTarget(null);
      loadData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to update staff status.'));
    } finally {
      setToggling(false);
    }
  };

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h4 fw-bold mb-1">Manage Staff & Reception</h1>
          <p className="text-secondary small mb-0">
            Create service staff or receptionist accounts, toggle access, view ratings, and assign services.
          </p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <select
            className="form-select form-select-sm"
            style={{ width: '150px' }}
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
          >
            <option value="team">All Team</option>
            <option value="staff">Service Staff</option>
            <option value="receptionist">Receptionist</option>
          </select>
          <form
            className="d-flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              loadData(search.trim());
            }}
          >
            <div className="input-group input-group-sm">
              <span className="input-group-text bg-white">
                <Search size={14} className="text-secondary" />
              </span>
              <input
                type="text"
                className="form-control"
                placeholder="Search staff..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-light border btn-sm">
              Search
            </button>
          </form>
          <button
            type="button"
            className="btn qp-btn-primary btn-sm d-inline-flex align-items-center gap-1"
            onClick={() => {
              setModalError('');
              setCreateOpen(true);
            }}
          >
            <Plus size={16} />
            <span>Add Staff</span>
          </button>
        </div>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessAlert message={success} onDismiss={() => setSuccess('')} />

      {loading ? (
        <LoadingState message="Loading staff accounts..." />
      ) : staffList.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No staff members yet"
          message="Create a staff account and assign them to queues."
        />
      ) : (
        <div className="qp-card overflow-hidden">
          <div className="table-responsive">
            <table className="table table-hover mb-0 small">
              <thead className="table-light">
                <tr>
                  <th>Name & Role</th>
                  <th>Email / Phone</th>
                  <th>Assigned Services</th>
                  <th>Workload</th>
                  <th>Rating</th>
                  <th>Status</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {staffList.map((staff) => {
                  const isReception = staff.role === 'receptionist';
                  const stRating = ratingMap[String(staff._id)];
                  const wl = workloadMap[String(staff._id)];
                  return (
                  <tr key={staff._id}>
                    <td>
                      <Link
                        to={`/admin/staff/${staff._id}`}
                        className="fw-semibold text-primary text-decoration-none d-block"
                        title="Open full 360° profile"
                      >
                        {staff.name} ↗
                      </Link>
                      <span
                        className={`badge rounded-pill mt-1 ${
                          isReception ? 'qp-badge-called' : 'text-bg-light border text-dark'
                        }`}
                        style={{ fontSize: '0.68rem' }}
                      >
                        {isReception ? 'Receptionist' : 'Service Staff'}
                      </span>
                    </td>
                    <td>
                      <div>{staff.email}</div>
                      <div className="text-secondary">{staff.phone || '—'}</div>
                    </td>
                    <td>
                      {isReception ? (
                        <span className="text-secondary">Front Desk Attendance</span>
                      ) : staff.assignedServices?.length ? (
                        <div className="d-flex flex-wrap gap-1">
                          {staff.assignedServices.map((svc) => (
                            <span
                              key={svc._id}
                              className="badge rounded-pill text-bg-light border text-dark"
                            >
                              {svc.code}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-secondary">Unassigned</span>
                      )}
                    </td>
                    <td>
                      {wl ? (
                        isReception ? (
                          <div className="d-flex flex-wrap gap-1" style={{ fontSize: '0.72rem' }}>
                            <span className="badge rounded-pill qp-badge-called" title="Total walk-in tokens issued">
                              {wl.walkInsTotal} walk-ins
                            </span>
                            <span className="badge rounded-pill qp-badge-completed" title="Walk-ins completed">
                              {wl.completed} done
                            </span>
                            <span className="badge rounded-pill qp-badge-waiting" title="Upcoming walk-ins">
                              {wl.upcoming} up
                            </span>
                          </div>
                        ) : (
                          <div className="d-flex flex-wrap gap-1" style={{ fontSize: '0.72rem' }}>
                            <span className="badge rounded-pill qp-badge-completed" title="Completed visits">
                              {wl.completed} done
                            </span>
                            <span className="badge rounded-pill qp-badge-called" title="Currently Called/Serving">
                              {wl.ongoing} live
                            </span>
                            <span className="badge rounded-pill qp-badge-waiting" title="Upcoming assigned Waiting tokens">
                              {wl.upcoming} up
                            </span>
                          </div>
                        )
                      ) : (
                        <span className="text-secondary">—</span>
                      )}
                    </td>
                    <td>
                      {stRating?.ratingCount > 0 ? (
                        <Link
                          to={`/admin/ratings?staffId=${staff._id}`}
                          className="text-decoration-none d-inline-flex align-items-center gap-1 fw-semibold text-dark"
                          title="View customer feedback"
                        >
                          <Star size={13} fill="#f59e0b" stroke="#f59e0b" />
                          <span>{stRating.avgRating.toFixed(1)}</span>
                          <span className="text-secondary fw-normal">({stRating.ratingCount})</span>
                        </Link>
                      ) : (
                        <span className="text-secondary">No ratings</span>
                      )}
                    </td>
                    <td>
                      <ActiveBadge isActive={staff.isActive} />
                    </td>
                    <td className="text-end">
                      <div className="d-inline-flex gap-2">
                        <Link
                          to={`/admin/staff/${staff._id}`}
                          className="btn btn-outline-primary btn-sm"
                          title="View all details, attendance, ratings, leaves & salary"
                        >
                          View 360°
                        </Link>
                        {!isReception && (
                          <button
                            type="button"
                            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
                            onClick={() => openAssign(staff)}
                          >
                            <Shield size={14} />
                            <span>Assign</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
                          onClick={() => {
                            setResetTarget(staff);
                            setNewPassword('');
                            setModalError('');
                          }}
                          title="Reset password"
                        >
                          <KeyRound size={14} />
                          <span>Reset</span>
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm d-inline-flex align-items-center gap-1 ${
                            staff.isActive ? 'btn-outline-danger' : 'btn-outline-success'
                          }`}
                          onClick={() => setToggleTarget(staff)}
                        >
                          <Power size={14} />
                          <span>{staff.isActive ? 'Deactivate' : 'Activate'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Team Leave Balance Cards & Grouped Active Leaves */}
      {(leaveSummary.length > 0 || leaves.length > 0) && (
        <div className="mt-4">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
            <h2 className="h6 fw-bold mb-0 d-flex align-items-center gap-2">
              <CalendarOff size={17} className="text-warning" />
              <span>Team Leaves & Balance Summary</span>
            </h2>
            {leaveStaffFilter && (
              <button
                type="button"
                className="btn btn-light border btn-sm"
                onClick={() => setLeaveStaffFilter('')}
              >
                Show All Team
              </button>
            )}
          </div>

          {/* Clickable balance cards per team member (includes Receptionist!) */}
          <div className="row g-3 mb-3">
            {leaveSummary.map((st) => {
              const selected = leaveStaffFilter === String(st.staffId);
              const pct = Math.min(100, Math.round((st.usedThisYear / st.totalQuota) * 100));
              return (
                <div key={st.staffId} className="col-md-6 col-xl-3">
                  <button
                    type="button"
                    onClick={() => setLeaveStaffFilter(selected ? '' : String(st.staffId))}
                    className={`qp-card p-3 w-100 h-100 text-start ${selected ? 'border-primary shadow-sm' : ''}`}
                    style={{
                      borderWidth: selected ? '2px' : '1px',
                      backgroundColor: selected ? '#f8faff' : '#ffffff',
                    }}
                  >
                    <div className="d-flex align-items-start justify-content-between gap-1 mb-2">
                      <div className="text-truncate">
                        <div className="fw-bold small text-truncate">{st.name}</div>
                        <div className="text-secondary text-capitalize" style={{ fontSize: '0.68rem' }}>
                          {st.role}
                        </div>
                      </div>
                      <span className="badge rounded-pill qp-badge-waiting" style={{ fontSize: '0.68rem' }}>
                        {st.usedThisYear}/{st.totalQuota}
                      </span>
                    </div>
                    <div className="progress mb-2" style={{ height: '6px' }}>
                      <div
                        className="progress-bar"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: pct >= 80 ? '#dc2626' : pct >= 50 ? '#f59e0b' : '#2563eb',
                        }}
                      />
                    </div>
                    <div className="d-flex justify-content-between text-secondary" style={{ fontSize: '0.7rem' }}>
                      <span><strong className="text-success">{st.remainingThisYear}</strong> left</span>
                      <span>{st.upcomingCount} upcoming</span>
                    </div>
                  </button>
                </div>
              );
            })}
          </div>

          {/* Active Leaves Grouped by Staff */}
          {(() => {
            const visible = leaves.filter(
              (lv) => !leaveStaffFilter || String(lv.staffId?._id || lv.staffId) === leaveStaffFilter
            );
            const map = new Map();
            for (const lv of visible) {
              const k = String(lv.staffId?._id || lv.staffId);
              if (!map.has(k)) {
                map.set(k, {
                  key: k,
                  name: lv.staffId?.name || 'Staff',
                  role: lv.staffId?.role || 'staff',
                  items: [],
                });
              }
              map.get(k).items.push(lv);
            }
            const groups = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
            if (groups.length === 0) {
              return (
                <div className="qp-card p-3 text-secondary small">
                  No active leaves for the selected team member.
                </div>
              );
            }
            return (
              <div className="d-flex flex-column gap-3">
                {groups.map((grp) => (
                  <div key={grp.key} className="qp-card overflow-hidden">
                    <div className="px-3 py-2 bg-light border-bottom d-flex align-items-center justify-content-between">
                      <div>
                        <span className="fw-bold small">{grp.name}</span>
                        <span className="badge rounded-pill text-bg-light border text-dark ms-2 text-capitalize" style={{ fontSize: '0.68rem' }}>
                          {grp.role}
                        </span>
                      </div>
                      <span className="badge rounded-pill qp-badge-waiting">
                        {grp.items.length} active leave{grp.items.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="table-responsive">
                      <table className="table table-hover mb-0 small">
                        <thead className="table-light">
                          <tr>
                            <th>Date</th>
                            <th>Time Window</th>
                            <th>Reason</th>
                            <th className="text-end">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {grp.items.map((lv) => (
                            <tr key={lv._id}>
                              <td className="fw-semibold text-nowrap">{lv.date}</td>
                              <td>{lv.windowLabel}</td>
                              <td className="text-secondary">{lv.reason || '—'}</td>
                              <td className="text-end">
                                <button
                                  type="button"
                                  className="btn btn-outline-danger btn-sm"
                                  onClick={() => setRevokeLeaveTarget(lv)}
                                >
                                  Revoke
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      )}

      <ConfirmModal
        open={Boolean(revokeLeaveTarget)}
        title="Revoke staff leave?"
        message={
          revokeLeaveTarget
            ? `Revoke leave for ${revokeLeaveTarget.staffId?.name || 'staff'} on ${revokeLeaveTarget.date} (${revokeLeaveTarget.windowLabel})?`
            : ''
        }
        confirmLabel="Yes, revoke"
        confirmVariant="danger"
        loading={revokingLeave}
        onConfirm={handleRevokeLeave}
        onCancel={() => setRevokeLeaveTarget(null)}
      />

      {/* Create Staff Modal */}
      {createOpen && (
        <div className="qp-modal-backdrop" role="dialog" aria-modal="true">
          <div className="qp-card qp-modal-dialog p-4 shadow-lg">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold mb-0">Add Staff Member</h5>
              <button
                type="button"
                className="btn btn-sm btn-light"
                onClick={() => setCreateOpen(false)}
                disabled={creating}
              >
                <X size={16} />
              </button>
            </div>
            <ErrorAlert message={modalError} onDismiss={() => setModalError('')} />
            <form onSubmit={handleCreateStaff}>
              <div className="mb-3">
                <label className="form-label small fw-semibold">Full Name</label>
                <input
                  type="text"
                  className="form-control"
                  value={createForm.name}
                  onChange={(e) => setCreateForm((p) => ({ ...p, name: e.target.value }))}
                  required
                />
              </div>
              <div className="row g-3 mb-3">
                <div className="col-sm-7">
                  <label className="form-label small fw-semibold">Email</label>
                  <input
                    type="email"
                    className="form-control"
                    value={createForm.email}
                    onChange={(e) => setCreateForm((p) => ({ ...p, email: e.target.value }))}
                    required
                  />
                </div>
                <div className="col-sm-5">
                  <label className="form-label small fw-semibold">Phone</label>
                  <input
                    type="tel"
                    className="form-control"
                    value={createForm.phone}
                    onChange={(e) => setCreateForm((p) => ({ ...p, phone: e.target.value }))}
                  />
                </div>
              </div>
              <div className="mb-3">
                <label className="form-label small fw-semibold">Role</label>
                <select
                  className="form-select"
                  value={createForm.role}
                  onChange={(e) => setCreateForm((p) => ({ ...p, role: e.target.value }))}
                >
                  <option value="staff">Service Staff</option>
                  <option value="receptionist">Receptionist (Front Desk Attendance)</option>
                </select>
              </div>
              <div className="mb-3">
                <label className="form-label small fw-semibold">Temporary Password</label>
                <input
                  type="password"
                  className="form-control"
                  placeholder="Min 8 chars, letter + number"
                  value={createForm.password}
                  onChange={(e) => setCreateForm((p) => ({ ...p, password: e.target.value }))}
                  required
                />
              </div>
              {createForm.role === 'staff' && (
              <div className="mb-4">
                <label className="form-label small fw-semibold">Assign Services</label>
                <div className="border rounded-3 p-2 d-flex flex-column gap-1">
                  {services.length === 0 ? (
                    <span className="text-secondary small">No services available.</span>
                  ) : (
                    services.map((svc) => (
                      <label key={svc._id} className="form-check small m-0">
                        <input
                          type="checkbox"
                          className="form-check-input"
                          checked={createForm.assignedServices.includes(svc._id)}
                          onChange={() =>
                            setCreateForm((p) => ({
                              ...p,
                              assignedServices: toggleIdInArray(p.assignedServices, svc._id),
                            }))
                          }
                        />
                        <span className="form-check-label">
                          {svc.name} ({svc.code})
                        </span>
                      </label>
                    ))
                  )}
                </div>
              </div>
              )}
              <div className="d-flex justify-content-end gap-2">
                <button
                  type="button"
                  className="btn btn-light border"
                  onClick={() => setCreateOpen(false)}
                  disabled={creating}
                >
                  Cancel
                </button>
                <button type="submit" className="btn qp-btn-primary" disabled={creating}>
                  {creating ? 'Creating...' : 'Create Staff'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Services Modal */}
      {assignTarget && (
        <div className="qp-modal-backdrop" role="dialog" aria-modal="true">
          <div className="qp-card qp-modal-dialog p-4 shadow-lg">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold mb-0">Assign Services — {assignTarget.name}</h5>
              <button
                type="button"
                className="btn btn-sm btn-light"
                onClick={() => setAssignTarget(null)}
                disabled={savingAssign}
              >
                <X size={16} />
              </button>
            </div>
            <ErrorAlert message={modalError} onDismiss={() => setModalError('')} />
            <div className="border rounded-3 p-3 d-flex flex-column gap-2 mb-4">
              {services.map((svc) => (
                <label key={svc._id} className="form-check small m-0">
                  <input
                    type="checkbox"
                    className="form-check-input"
                    checked={selectedIds.includes(svc._id)}
                    onChange={() => setSelectedIds((prev) => toggleIdInArray(prev, svc._id))}
                  />
                  <span className="form-check-label">
                    {svc.name} ({svc.code}){!svc.isActive ? ' — Inactive' : ''}
                  </span>
                </label>
              ))}
            </div>
            <div className="d-flex justify-content-end gap-2">
              <button
                type="button"
                className="btn btn-light border"
                onClick={() => setAssignTarget(null)}
                disabled={savingAssign}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn qp-btn-primary"
                onClick={handleSaveAssign}
                disabled={savingAssign}
              >
                {savingAssign ? 'Saving...' : 'Save Assignments'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(toggleTarget)}
        title={toggleTarget?.isActive ? 'Deactivate staff account?' : 'Activate staff account?'}
        message={
          toggleTarget
            ? `${toggleTarget.name} (${toggleTarget.email}) will ${
                toggleTarget.isActive ? 'lose' : 'regain'
              } access to the Staff Console.`
            : ''
        }
        confirmLabel={toggleTarget?.isActive ? 'Deactivate' : 'Activate'}
        confirmVariant={toggleTarget?.isActive ? 'danger' : 'primary'}
        loading={toggling}
        onConfirm={handleToggleActive}
        onCancel={() => setToggleTarget(null)}
      />

      {resetTarget && (
        <div className="qp-modal-backdrop" role="dialog" aria-modal="true">
          <div className="qp-card qp-modal-dialog p-4 shadow-lg">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold mb-0">Reset Password — {resetTarget.name}</h5>
              <button
                type="button"
                className="btn btn-sm btn-light"
                onClick={() => setResetTarget(null)}
                disabled={resetting}
              >
                <X size={16} />
              </button>
            </div>
            <ErrorAlert message={modalError} onDismiss={() => setModalError('')} />
            <form onSubmit={handleResetPassword}>
              <div className="mb-4">
                <label className="form-label small fw-semibold">New Password</label>
                <input
                  type="password"
                  className="form-control"
                  placeholder="Min 8 chars, letter + number"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>
              <div className="d-flex justify-content-end gap-2">
                <button
                  type="button"
                  className="btn btn-light border"
                  onClick={() => setResetTarget(null)}
                  disabled={resetting}
                >
                  Cancel
                </button>
                <button type="submit" className="btn qp-btn-primary" disabled={resetting}>
                  {resetting ? 'Resetting...' : 'Set New Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
