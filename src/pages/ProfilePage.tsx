import React, { useState } from 'react';
import { Shield, KeyRound, FlaskConical, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { changePasswordApi, getApiErrorMessage, updateProfileApi } from '../lib/apiClient.ts';
import { ROLE_LABELS } from '../types/domain.ts';
import { PageHeader } from '../components/ui/Primitives.tsx';

export function ProfilePage() {
  const { profile, isDemoMode, refreshProfile } = useAuth();
  const { notify } = useToast();

  const [fullName, setFullName] = useState(profile?.displayName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [title, setTitle] = useState(profile?.title || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  if (!profile) return null;

  const canEdit = !isDemoMode;
  const isLocalAuth = profile.authProvider === 'local' && !isDemoMode;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setSavingProfile(true);
    try {
      await updateProfileApi({
        fullName: fullName.trim(),
        phone: phone.trim() || undefined,
        title: title.trim() || undefined,
      });
      await refreshProfile();
      notify({ title: 'Profile updated', description: 'Your account details have been saved.', type: 'success' });
    } catch (err) {
      notify({ title: 'Update failed', description: getApiErrorMessage(err), type: 'error' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      notify({ title: 'Passwords do not match', type: 'error' });
      return;
    }
    setSavingPw(true);
    try {
      const resp = await changePasswordApi({ currentPassword, newPassword, confirmPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      notify({ title: 'Password updated', description: resp.message, type: 'success' });
    } catch (err) {
      notify({ title: 'Password update failed', description: getApiErrorMessage(err), type: 'error' });
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="User Profile"
        description="View your authenticated role, department assignment, and manage account security."
      />

      {isDemoMode && (
        <div className="mb-6 rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] px-4 py-3.5 text-[14px] text-[#202B3A] flex items-center gap-2.5">
          <FlaskConical className="w-4 h-4 shrink-0" />
          <span>You are viewing a simulated Demo Mode account. Profile edits and password changes are disabled.</span>
        </div>
      )}

      {/* Account Overview */}
      <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] p-6 mb-6">
        <div className="flex items-center gap-2 mb-4">
          <Shield className="w-4 h-4 text-[#202B3A]" />
          <h2 className="text-[15px] font-semibold">Account & Access</h2>
        </div>

        <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4 text-[14px] pb-5 border-b border-[#DCE2E9]">
          <div>
            <dt className="text-[#202B3A]">Email address</dt>
            <dd className="font-mono text-[#202B3A] mt-0.5">{profile.email}</dd>
          </div>
          <div>
            <dt className="text-[#202B3A]">Assigned Role</dt>
            <dd className="font-medium text-[#202B3A] mt-0.5">{ROLE_LABELS[profile.role]}</dd>
          </div>
          <div>
            <dt className="text-[#202B3A]">Department</dt>
            <dd className="text-[#202B3A] mt-0.5">
              {profile.departmentName || profile.departmentId} ({profile.departmentId})
            </dd>
          </div>
          <div>
            <dt className="text-[#202B3A]">Sign-in Provider</dt>
            <dd className="capitalize text-[#202B3A] mt-0.5">{profile.authProvider || 'local'}</dd>
          </div>
          <div>
            <dt className="text-[#202B3A]">Account Created</dt>
            <dd className="font-mono text-[#202B3A] mt-0.5">
              {new Date(profile.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
            </dd>
          </div>
          <div>
            <dt className="text-[#202B3A]">Last Sign-In</dt>
            <dd className="font-mono text-[#202B3A] mt-0.5">
              {profile.lastLoginAt
                ? new Date(profile.lastLoginAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
                : 'Current session'}
            </dd>
          </div>
        </dl>

        <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-name" className="block text-[14px] font-medium text-[#202B3A] mb-1">
                Full name
              </label>
              <input
                id="prof-name"
                type="text"
                value={fullName}
                disabled={!canEdit}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
              />
            </div>
            <div>
              <label htmlFor="prof-phone" className="block text-[14px] font-medium text-[#202B3A] mb-1">
                Phone number
              </label>
              <input
                id="prof-phone"
                type="tel"
                value={phone}
                disabled={!canEdit}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
              />
            </div>
          </div>
          <div>
            <label htmlFor="prof-title" className="block text-[14px] font-medium text-[#202B3A] mb-1">
              Job title
            </label>
            <input
              id="prof-title"
              type="text"
              value={title}
              disabled={!canEdit}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
            />
          </div>

          {canEdit && (
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-2 rounded-lg bg-[#344B68] border border-[#344B68] px-4 py-2 text-[14px] font-medium text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C] cursor-pointer"
            >
              {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Save profile changes</span>
            </button>
          )}
        </form>
      </div>

      {/* Password Change Section */}
      {isLocalAuth && (
        <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] p-6">
          <div className="flex items-center gap-2 mb-4">
            <KeyRound className="w-4 h-4 text-[#202B3A]" />
            <h2 className="text-[15px] font-semibold">Change Password</h2>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-4">
            <div>
              <label htmlFor="pw-current" className="block text-[14px] font-medium text-[#202B3A] mb-1">
                Current password
              </label>
              <input
                id="pw-current"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pw-new" className="block text-[14px] font-medium text-[#202B3A] mb-1">
                  New password
                </label>
                <input
                  id="pw-new"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
                />
              </div>
              <div>
                <label htmlFor="pw-confirm" className="block text-[14px] font-medium text-[#202B3A] mb-1">
                  Confirm new password
                </label>
                <input
                  id="pw-confirm"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingPw || !currentPassword || !newPassword}
              className="inline-flex items-center gap-2 rounded-lg bg-[#344B68] border border-[#344B68] px-4 py-2 text-[14px] font-semibold text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C] cursor-pointer"
            >
              {savingPw && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Update password</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
