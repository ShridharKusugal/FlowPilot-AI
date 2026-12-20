import React, { useCallback, useEffect, useState } from 'react';
import { Shield, Search, UserPlus, History, Eye, FlaskConical } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  createInvitationApi,
  getApiErrorMessage,
  getUserDetailApi,
  listAuthAuditLogsApi,
  listDepartmentsPublic,
  listInvitationsApi,
  listUsersApi,
  updateUserRoleApi,
  updateUserStatusApi,
  type BackendUser,
} from '../lib/apiClient.ts';
import { ROLE_LABELS, type AuthAuditLog, type UserInvitation, type UserRole } from '../types/domain.ts';
import { ConfirmDialog, Modal, PageHeader, SkeletonRows } from '../components/ui/Primitives.tsx';

export function UserManagementPage() {
  const { profile, isDemoMode } = useAuth();
  const { notify } = useToast();

  const [tab, setTab] = useState<'users' | 'invitations' | 'audit'>('users');
  const [users, setUsers] = useState<BackendUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuthAuditLog[]>([]);
  const [invitations, setInvitations] = useState<UserInvitation[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [includeDemo, setIncludeDemo] = useState(false);

  const [pendingRoleChange, setPendingRoleChange] = useState<{ user: BackendUser; newRole: UserRole } | null>(null);
  const [pendingStatusChange, setPendingStatusChange] = useState<{ user: BackendUser; nextActive: boolean } | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const [detailUser, setDetailUser] = useState<{ user: BackendUser; history: AuthAuditLog[] } | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    fullName: '',
    email: '',
    departmentId: 'DEV',
    role: 'employee' as UserRole,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [userList, deptList, logs, invs] = await Promise.all([
        listUsersApi({
          search: search.trim() || undefined,
          role: roleFilter || undefined,
          department: deptFilter || undefined,
          includeDemo,
        }),
        listDepartmentsPublic(),
        listAuthAuditLogsApi(100),
        listInvitationsApi(),
      ]);
      setUsers(userList);
      setDepartments(deptList);
      setAuditLogs(logs);
      setInvitations(invs);
    } catch (err) {
      notify({
        title: 'Unable to load user directory',
        description: getApiErrorMessage(err),
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, deptFilter, includeDemo, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const confirmRoleUpdate = async () => {
    if (!pendingRoleChange) return;
    setBusyAction(true);
    try {
      await updateUserRoleApi(pendingRoleChange.user.id, pendingRoleChange.newRole);
      notify({
        title: 'Role updated',
        description: `${pendingRoleChange.user.fullName} is now ${ROLE_LABELS[pendingRoleChange.newRole]}.`,
        type: 'success',
      });
      setPendingRoleChange(null);
      await loadData();
    } catch (err) {
      notify({ title: 'Role update blocked', description: getApiErrorMessage(err), type: 'error' });
    } finally {
      setBusyAction(false);
    }
  };

  const confirmStatusUpdate = async () => {
    if (!pendingStatusChange) return;
    setBusyAction(true);
    try {
      await updateUserStatusApi(pendingStatusChange.user.id, pendingStatusChange.nextActive);
      notify({
        title: pendingStatusChange.nextActive ? 'Account activated' : 'Account deactivated',
        description: pendingStatusChange.nextActive
          ? `${pendingStatusChange.user.fullName} can now sign in.`
          : `${pendingStatusChange.user.fullName}'s active sessions were revoked.`,
        type: 'success',
      });
      setPendingStatusChange(null);
      await loadData();
    } catch (err) {
      notify({ title: 'Status update blocked', description: getApiErrorMessage(err), type: 'error' });
    } finally {
      setBusyAction(false);
    }
  };

  const openDetail = async (userId: string) => {
    try {
      const resp = await getUserDetailApi(userId);
      setDetailUser(resp);
    } catch (err) {
      notify({ title: 'Could not load user details', description: getApiErrorMessage(err), type: 'error' });
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    try {
      const resp = await createInvitationApi(inviteForm);
      notify({ title: 'Invitation created', description: resp.notice, type: 'success' });
      setInviteOpen(false);
      setInviteForm({ fullName: '', email: '', departmentId: 'DEV', role: 'employee' });
      await loadData();
    } catch (err) {
      notify({ title: 'Could not create invitation', description: getApiErrorMessage(err), type: 'error' });
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="User Management"
        description="Manage registered accounts, department assignments, roles, account status, and security audit history."
        actions={
          !isDemoMode && (
            <button
              onClick={() => setInviteOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#344B68] border border-[#344B68] px-3.5 py-2 text-[14px] font-medium text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C] cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Invite User</span>
            </button>
          )
        }
      />

      {isDemoMode && (
        <div className="mb-5 rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] px-4 py-3 text-[14px] text-[#202B3A] flex items-center gap-2.5">
          <FlaskConical className="w-4 h-4 shrink-0" />
          <span>Read-only Demo Mode preview. Role changes, account status updates, and invitations require a real Administrator session.</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-[#DCE2E9] mb-5">
        <button
          onClick={() => setTab('users')}
          className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-[14px] font-medium border-b-2 transition-colors cursor-pointer ${
            tab === 'users'
              ? 'border-[#DCE2E9] text-[#202B3A]'
              : 'border-transparent text-[#202B3A] hover:text-[#17263C]'
          }`}
        >
          <Shield className="w-3.5 h-3.5" />
          <span>Accounts ({users.length})</span>
        </button>
        <button
          onClick={() => setTab('invitations')}
          className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-[14px] font-medium border-b-2 transition-colors cursor-pointer ${
            tab === 'invitations'
              ? 'border-[#DCE2E9] text-[#202B3A]'
              : 'border-transparent text-[#202B3A] hover:text-[#17263C]'
          }`}
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>Invitations ({invitations.length})</span>
        </button>
        <button
          onClick={() => setTab('audit')}
          className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-[14px] font-medium border-b-2 transition-colors cursor-pointer ${
            tab === 'audit'
              ? 'border-[#DCE2E9] text-[#202B3A]'
              : 'border-transparent text-[#202B3A] hover:text-[#17263C]'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Audit Trail ({auditLogs.length})</span>
        </button>
      </div>

      {tab === 'users' && (
        <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] overflow-hidden">
          {/* Search & Filters */}
          <div className="p-4 border-b border-[#DCE2E9] flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#202B3A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, email, or title..."
                className="w-full pl-8 pr-3 py-2 text-[14px] rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] focus:outline-none focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] "
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Filter by role"
              className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[14px]"
            >
              <option value="">All roles</option>
              {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              aria-label="Filter by department"
              className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[14px]"
            >
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <label className="inline-flex items-center gap-1.5 text-[14px] text-[#202B3A] whitespace-nowrap cursor-pointer">
              <input
                type="checkbox"
                checked={includeDemo}
                onChange={(e) => setIncludeDemo(e.target.checked)}
                className="rounded border-[#DCE2E9] text-[#202B3A] focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0]"
              />
              <span>Show demo accounts</span>
            </label>
          </div>

          {loading ? (
            <SkeletonRows rows={6} />
          ) : users.length === 0 ? (
            <p className="text-[14px] text-[#202B3A] text-center py-12">No accounts match the current filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#DCE2E9] text-[13px] font-medium text-[#202B3A]">
                    <th className="py-2.5 px-5">User</th>
                    <th className="py-2.5 px-3">Department</th>
                    <th className="py-2.5 px-3">Role</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Last Login</th>
                    <th className="py-2.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE2E9] text-[14px]">
                  {users.map((u) => {
                    const isSelf = profile?.uid === u.id;
                    const lockRole = isDemoMode || u.isDemo || u.email === 'shridharkusugal0@gmail.com';
                    return (
                      <tr key={u.id} className={!u.isActive ? 'opacity-65' : ''}>
                        <td className="py-3 px-5">
                          <div className="font-medium text-[#202B3A]">
                            {u.fullName}
                            {u.isDemo && <span className="ml-2 text-[13px] font-normal text-[#202B3A]">Simulation</span>}
                          </div>
                          <div className="font-mono text-[13px] text-[#202B3A]">{u.email}</div>
                        </td>
                        <td className="py-3 px-3 text-[#202B3A]">
                          {u.departmentName} <span className="font-mono text-[13px] text-[#202B3A]">({u.departmentId})</span>
                        </td>
                        <td className="py-3 px-3">
                          <select
                            value={u.role}
                            disabled={lockRole}
                            aria-label={`Role for ${u.fullName}`}
                            onChange={(e) => {
                              const nextRole = e.target.value as UserRole;
                              if (nextRole !== u.role) setPendingRoleChange({ user: u, newRole: nextRole });
                            }}
                            className="rounded-md border border-[#DCE2E9] bg-[#FFFFFF] px-2.5 py-1 text-[14px]"
                          >
                            {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABELS[r]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`text-[14px] font-medium ${
                              u.isActive ? 'text-[#202B3A]' : 'text-[#202B3A]'
                            }`}
                          >
                            {u.isActive ? 'Active' : 'Deactivated'}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-mono text-[13px] text-[#202B3A] whitespace-nowrap">
                          {u.lastLoginAt
                            ? new Date(u.lastLoginAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
                            : 'Never'}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap space-x-2">
                          <button
                            onClick={() => openDetail(u.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[14px] text-[#202B3A] hover:bg-[#EDF1F5] cursor-pointer"
                            title="View details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {!isDemoMode && !u.isDemo && !isSelf && u.email !== 'shridharkusugal0@gmail.com' && (
                            <button
                              onClick={() => setPendingStatusChange({ user: u, nextActive: !u.isActive })}
                              className={`text-[14px] font-medium hover:underline cursor-pointer ${
                                u.isActive ? 'text-[#202B3A]' : 'text-[#202B3A]'
                              }`}
                            >
                              {u.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'invitations' && (
        <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] overflow-x-auto">
          {invitations.length === 0 ? (
            <p className="text-[14px] text-[#202B3A] text-center py-12">No invitations recorded yet.</p>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DCE2E9] text-[13px] font-medium text-[#202B3A]">
                  <th className="py-2.5 px-5">Recipient</th>
                  <th className="py-2.5 px-3">Department</th>
                  <th className="py-2.5 px-3">Proposed Role</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-5">Expires</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE2E9] text-[14px]">
                {invitations.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-3 px-5">
                      <p className="font-medium text-[#202B3A]">{inv.fullName}</p>
                      <p className="font-mono text-[13px] text-[#202B3A]">{inv.email}</p>
                    </td>
                    <td className="py-3 px-3 text-[#202B3A]">{inv.departmentName || inv.departmentId}</td>
                    <td className="py-3 px-3">{ROLE_LABELS[inv.role]}</td>
                    <td className="py-3 px-3 capitalize text-[#202B3A]">{inv.status}</td>
                    <td className="py-3 px-5 font-mono text-[13px] text-[#202B3A]">
                      {new Date(inv.expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'audit' && (
        <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] overflow-x-auto">
          {auditLogs.length === 0 ? (
            <p className="text-[14px] text-[#202B3A] text-center py-12">No audit events recorded yet.</p>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DCE2E9] text-[13px] font-medium text-[#202B3A]">
                  <th className="py-2.5 px-5">Timestamp</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Actor</th>
                  <th className="py-2.5 px-3">Target</th>
                  <th className="py-2.5 px-5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE2E9] text-[14px]">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-5 font-mono text-[13px] text-[#202B3A] whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-[#202B3A] whitespace-nowrap">
                      {log.action.replace(/_/g, ' ')}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[13px] text-[#202B3A]">
                      {log.actorEmail || 'system'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[13px] text-[#202B3A]">
                      {log.targetEmail || '—'}
                    </td>
                    <td className="py-2.5 px-5 text-[13px] text-[#202B3A] font-mono">
                      {log.details ? JSON.stringify(log.details) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Role Change Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(pendingRoleChange)}
        title="Confirm role change"
        message={
          pendingRoleChange
            ? `Change ${pendingRoleChange.user.fullName}'s role from ${ROLE_LABELS[pendingRoleChange.user.role]} to ${ROLE_LABELS[pendingRoleChange.newRole]}? New permissions take effect immediately.`
            : ''
        }
        confirmLabel="Update role"
        busy={busyAction}
        onConfirm={confirmRoleUpdate}
        onCancel={() => setPendingRoleChange(null)}
      />

      {/* Status Change Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(pendingStatusChange)}
        title={pendingStatusChange?.nextActive ? 'Activate account' : 'Deactivate account'}
        message={
          pendingStatusChange
            ? pendingStatusChange.nextActive
              ? `Re-enable sign-in access for ${pendingStatusChange.user.fullName}?`
              : `Deactivate ${pendingStatusChange.user.fullName}? All active sessions for this user will be revoked immediately and sign-in will be blocked.`
            : ''
        }
        confirmLabel={pendingStatusChange?.nextActive ? 'Activate' : 'Deactivate'}
        destructive={!pendingStatusChange?.nextActive}
        busy={busyAction}
        onConfirm={confirmStatusUpdate}
        onCancel={() => setPendingStatusChange(null)}
      />

      {/* User Details Modal */}
      <Modal
        open={Boolean(detailUser)}
        onClose={() => setDetailUser(null)}
        title={detailUser?.user.fullName || 'Account Details'}
        description={detailUser?.user.email}
        size="md"
      >
        {detailUser && (
          <div className="space-y-5">
            <dl className="grid grid-cols-2 gap-4 text-[14px]">
              <div>
                <dt className="text-[#202B3A]">Assigned Role</dt>
                <dd className="font-medium text-[#202B3A] mt-0.5">{ROLE_LABELS[detailUser.user.role]}</dd>
              </div>
              <div>
                <dt className="text-[#202B3A]">Department</dt>
                <dd className="mt-0.5">{detailUser.user.departmentName} ({detailUser.user.departmentId})</dd>
              </div>
              <div>
                <dt className="text-[#202B3A]">Phone</dt>
                <dd className="mt-0.5 font-mono">{detailUser.user.phone || '—'}</dd>
              </div>
              <div>
                <dt className="text-[#202B3A]">Created</dt>
                <dd className="mt-0.5 font-mono">{new Date(detailUser.user.createdAt).toLocaleDateString('en-IN')}</dd>
              </div>
            </dl>
            <div>
              <h3 className="text-[14px] font-semibold mb-2">Recent Account Events</h3>
              {detailUser.history.length === 0 ? (
                <p className="text-[14px] text-[#202B3A]">No history recorded.</p>
              ) : (
                <ul className="divide-y divide-[#DCE2E9] border border-[#DCE2E9] rounded-lg text-[13px]">
                  {detailUser.history.slice(0, 10).map((h) => (
                    <li key={h.id} className="px-3 py-2 flex items-center justify-between gap-2">
                      <span className="font-medium">{h.action.replace(/_/g, ' ')}</span>
                      <span className="font-mono text-[#202B3A]">{new Date(h.createdAt).toLocaleString('en-IN')}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Invite User Modal */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite User"
        description="Record an invitation for a new team member. Email delivery requires SMTP configuration."
        size="sm"
      >
        <form onSubmit={handleInviteSubmit} className="space-y-3.5">
          <div>
            <label className="block text-[14px] font-medium mb-1">Full name</label>
            <input
              type="text"
              required
              value={inviteForm.fullName}
              onChange={(e) => setInviteForm((f) => ({ ...f, fullName: e.target.value }))}
              className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium mb-1">Work email</label>
            <input
              type="email"
              required
              value={inviteForm.email}
              onChange={(e) => setInviteForm((f) => ({ ...f, email: e.target.value }))}
              className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[14px] font-medium mb-1">Department</label>
              <select
                value={inviteForm.departmentId}
                onChange={(e) => setInviteForm((f) => ({ ...f, departmentId: e.target.value }))}
                className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-2.5 py-2 text-[14px]"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[14px] font-medium mb-1">Role</label>
              <select
                value={inviteForm.role}
                onChange={(e) => setInviteForm((f) => ({ ...f, role: e.target.value as UserRole }))}
                className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-2.5 py-2 text-[14px]"
              >
                {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                  <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setInviteOpen(false)}
              className="px-3.5 py-2 text-[14px] font-medium rounded-lg border border-[#DCE2E9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busyAction}
              className="px-4 py-2 text-[14px] font-medium rounded-lg bg-[#344B68] border border-[#344B68] text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C] cursor-pointer"
            >
              {busyAction ? 'Saving...' : 'Create Invitation'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
