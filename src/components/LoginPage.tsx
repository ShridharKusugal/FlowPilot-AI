import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Loader2, ShieldCheck, FlaskConical } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { AuthLayout } from './AuthLayout.tsx';
import { ROLE_LABELS, type UserRole } from '../types/domain.ts';

export function LoginPage() {
  const { loginWithEmail, signInWithGoogle, enterOrSwitchDemoMode, error, clearError } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [demoRole, setDemoRole] = useState<UserRole>('employee');
  const [demoBusy, setDemoBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const displayedError = localError || error;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSuccessMsg(null);
    clearError();

    const cleanEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setLocalError('Please enter a valid work email address.');
      return;
    }
    if (!password) {
      setLocalError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      await loginWithEmail(cleanEmail, password, rememberMe);
      setSuccessMsg('Signed in successfully. Redirecting...');
      navigate('/', { replace: true });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLocalError(null);
    clearError();
    setGoogleBusy(true);
    try {
      await signInWithGoogle();
      navigate('/', { replace: true });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleDemoEnter = async () => {
    setLocalError(null);
    clearError();
    setDemoBusy(true);
    try {
      await enterOrSwitchDemoMode(demoRole);
      navigate('/', { replace: true });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not enter Demo Mode.');
    } finally {
      setDemoBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Sign in to workspace"
      subtitle="Authenticate with your work email or Google account to access workflows and approvals."
    >
      {displayedError && (
        <div className="mb-4 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-4 py-3 text-[14px] text-[#202B3A]">
          {displayedError}
        </div>
      )}
      {successMsg && (
        <div className="mb-4 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-4 py-3 text-[14px] text-[#202B3A]">
          {successMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="login-email" className="block text-[14px] font-medium text-[#202B3A] mb-1.5">
            Email address
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@company.com"
            className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3.5 py-2.5 text-[15px] focus:outline-none focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] focus:border-[#344B68]"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="login-password" className="block text-[14px] font-medium text-[#202B3A]">
              Password
            </label>
            <Link
              to="/forgot-password"
              className="text-[14px] font-medium text-[#202B3A] hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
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

        <label className="flex items-center gap-2 text-[14px] text-[#202B3A] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
            className="rounded border-[#DCE2E9] text-[#202B3A] focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0]"
          />
          <span>Remember me for 30 days</span>
        </label>

        <button
          type="submit"
          disabled={submitting || googleBusy || demoBusy}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#344B68] border border-[#344B68] px-5 py-2.5 text-[15px] font-semibold text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C] transition-colors cursor-pointer"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Signing in...</span>
            </>
          ) : (
            <>
              <span>Sign in</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </form>

      <div className="my-5 flex items-center gap-3 text-[14px] text-[#202B3A]">
        <div className="h-px flex-1 bg-[#FFFFFF]" />
        <span>or</span>
        <div className="h-px flex-1 bg-[#FFFFFF]" />
      </div>

      <button
        type="button"
        onClick={handleGoogleLogin}
        disabled={googleBusy || submitting || demoBusy}
        className="w-full inline-flex items-center justify-center gap-2.5 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-5 py-2.5 text-[15px] font-medium text-[#202B3A] hover:bg-[#EDF1F5] transition-colors cursor-pointer"
      >
        {googleBusy ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <ShieldCheck className="w-4 h-4 text-[#202B3A]" />
        )}
        <span>{googleBusy ? 'Connecting Google...' : 'Continue with Google'}</span>
      </button>

      <p className="mt-5 text-center text-[14px] text-[#202B3A]">
        New to FlowPilot AI?{' '}
        <Link to="/register" className="font-medium text-[#202B3A] hover:underline">
          Create an account
        </Link>
      </p>

      {/* Clearly Separated Demo Simulation Launcher */}
      <div className="mt-7 pt-5 border-t border-[#DCE2E9]">
        <div className="flex items-center gap-2 text-[14px] font-medium text-[#202B3A] mb-2">
          <FlaskConical className="w-3.5 h-3.5 text-[#202B3A]" />
          <span>Demo Mode (Simulation only)</span>
        </div>
        <p className="text-[13px] text-[#202B3A] mb-2.5">
          Explore role-specific views using predefined simulated accounts. Does not affect real user permissions.
        </p>
        <div className="flex items-center gap-2">
          <select
            value={demoRole}
            onChange={(e) => setDemoRole(e.target.value as UserRole)}
            aria-label="Select demo simulation role"
            className="flex-1 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[14px] focus:outline-none focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] "
          >
            {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleDemoEnter}
            disabled={demoBusy || submitting || googleBusy}
            className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3.5 py-2 text-[14px] font-medium text-[#202B3A] hover:bg-[#EDF1F5] transition-colors whitespace-nowrap cursor-pointer"
          >
            {demoBusy ? 'Starting...' : 'Enter Demo'}
          </button>
        </div>
      </div>
    </AuthLayout>
  );
}
