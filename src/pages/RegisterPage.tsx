import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Eye, EyeOff, Loader2 } from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { listDepartmentsPublic } from '../lib/apiClient.ts';

const FALLBACK_DEPTS = [
  { id: 'DEV', code: 'DEV', name: 'Development' },
  { id: 'FIN', code: 'FIN', name: 'Finance' },
  { id: 'PROC', code: 'PROC', name: 'Procurement' },
  { id: 'HR', code: 'HR', name: 'HR' },
  { id: 'IT', code: 'IT', name: 'IT' },
  { id: 'ADM', code: 'ADM', name: 'Administration' },
];

export function RegisterPage() {
  const { registerAccount } = useAuth();
  const navigate = useNavigate();

  const [departments, setDepartments] = useState(FALLBACK_DEPTS);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [departmentId, setDepartmentId] = useState('DEV');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listDepartmentsPublic()
      .then((list) => {
        if (list.length > 0) setDepartments(list);
      })
      .catch(() => {
        // Fallback list already populated
      });
  }, []);

  const checks = [
    { label: 'At least 8 characters', ok: password.length >= 8 },
    { label: 'One uppercase letter', ok: /[A-Z]/.test(password) },
    { label: 'One lowercase letter', ok: /[a-z]/.test(password) },
    { label: 'One number', ok: /[0-9]/.test(password) },
    { label: 'One special character', ok: /[^A-Za-z0-9]/.test(password) },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setError('Please enter a valid work email address.');
      return;
    }
    const failingCheck = checks.find((c) => !c.ok);
    if (failingCheck) {
      setError(`Password requirement not met: ${failingCheck.label}.`);
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!acceptTerms) {
      setError('Please accept the terms and conditions to create your account.');
      return;
    }

    setSubmitting(true);
    try {
      await registerAccount({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        confirmPassword,
        departmentId,
        phone: phone.trim() || undefined,
        acceptTerms,
      });
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Create account"
      subtitle="New accounts are assigned the Employee role by default. Privileged roles are granted only by an Administrator."
    >
      {error && (
        <div className="mb-4 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-4 py-3 text-[14px] text-[#202B3A]">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        <div>
          <label htmlFor="reg-name" className="block text-[14px] font-medium text-[#202B3A] mb-1">
            Full name
          </label>
          <input
            id="reg-name"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g. Ananya Deshmukh"
            className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3.5 py-2 text-[15px] focus:outline-none focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] focus:border-[#344B68]"
          />
        </div>

        <div>
          <label htmlFor="reg-email" className="block text-[14px] font-medium text-[#202B3A] mb-1">
            Work email
          </label>
          <input
            id="reg-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@company.com"
            className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3.5 py-2 text-[15px] focus:outline-none focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] focus:border-[#344B68]"
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="reg-dept" className="block text-[14px] font-medium text-[#202B3A] mb-1">
              Department
            </label>
            <select
              id="reg-dept"
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px] focus:outline-none focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] focus:border-[#344B68]"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="reg-phone" className="block text-[14px] font-medium text-[#202B3A] mb-1">
              Phone <span className="text-[#202B3A] font-normal">(optional)</span>
            </label>
            <input
              id="reg-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98201 00000"
              className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3.5 py-2 text-[15px] focus:outline-none focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] focus:border-[#344B68]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="reg-password" className="block text-[14px] font-medium text-[#202B3A] mb-1">
            Password
          </label>
          <div className="relative">
            <input
              id="reg-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Create a strong password"
              className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] pl-3.5 pr-10 py-2 text-[15px] focus:outline-none focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] focus:border-[#344B68]"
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
          {password.length > 0 && (
            <ul className="mt-2 grid grid-cols-2 gap-1 text-[13px]">
              {checks.map((c) => (
                <li
                  key={c.label}
                  className={`flex items-center gap-1.5 ${
                    c.ok ? 'text-[#202B3A]' : 'text-[#202B3A]'
                  }`}
                >
                  <Check className="w-3 h-3 shrink-0" />
                  <span>{c.label}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <label htmlFor="reg-confirm" className="block text-[14px] font-medium text-[#202B3A] mb-1">
            Confirm password
          </label>
          <input
            id="reg-confirm"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter password"
            className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3.5 py-2 text-[15px] focus:outline-none focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] focus:border-[#344B68]"
          />
        </div>

        <label className="flex items-start gap-2.5 pt-1 text-[14px] text-[#202B3A] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={acceptTerms}
            onChange={(e) => setAcceptTerms(e.target.checked)}
            className="mt-0.5 rounded border-[#DCE2E9] text-[#202B3A] focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0]"
          />
          <span>I agree to the TechNova organisational terms of use and acceptable workflow governance policy.</span>
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#344B68] border border-[#344B68] px-5 py-2.5 text-[15px] font-semibold text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C] transition-colors cursor-pointer"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Creating account...</span>
            </>
          ) : (
            <span>Create account</span>
          )}
        </button>
      </form>

      <p className="mt-5 text-center text-[14px] text-[#202B3A]">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-[#202B3A] hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
