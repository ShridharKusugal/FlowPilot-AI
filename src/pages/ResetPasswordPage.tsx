import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout.tsx';
import { getApiErrorMessage, resetPasswordApi } from '../lib/apiClient.ts';

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token) {
      setError('Password reset token is missing. Please request a new reset link.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long and include uppercase, lowercase, number, and symbol.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await resetPasswordApi({ token, password, confirmPassword });
      setDone(resp.message);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not reset password. The link may be expired or already used.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Reset password"
      subtitle="Choose a new strong password for your FlowPilot AI account."
    >
      {!token && !done && (
        <div className="mb-4 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-4 py-3 text-[14px] text-[#202B3A]">
          No reset token detected in the URL. Request a fresh link from the Forgot Password page.
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-4 py-3 text-[14px] text-[#202B3A]">
          {error}
        </div>
      )}

      {done ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-4 py-4 text-[14px] text-[#202B3A] flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{done}</span>
          </div>
          <Link
            to="/login"
            className="inline-flex items-center justify-center w-full rounded-lg bg-[#344B68] border border-[#344B68] px-5 py-2.5 text-[15px] font-semibold text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C] transition-colors"
          >
            Continue to Sign In
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="reset-password" className="block text-[14px] font-medium text-[#202B3A] mb-1.5">
              New password
            </label>
            <div className="relative">
              <input
                id="reset-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] pl-3.5 pr-10 py-2.5 text-[15px] focus:outline-none focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] focus:border-[#344B68]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#202B3A] hover:text-[#17263C]"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="reset-confirm" className="block text-[14px] font-medium text-[#202B3A] mb-1.5">
              Confirm new password
            </label>
            <input
              id="reset-confirm"
              type={showPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3.5 py-2.5 text-[15px] focus:outline-none focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] focus:border-[#344B68]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !token}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#344B68] border border-[#344B68] px-5 py-2.5 text-[15px] font-semibold text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C] transition-colors cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Updating password...</span>
              </>
            ) : (
              <span>Reset password</span>
            )}
          </button>

          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[#202B3A] hover:text-[#17263C]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to sign in
          </Link>
        </form>
      )}
    </AuthLayout>
  );
}
