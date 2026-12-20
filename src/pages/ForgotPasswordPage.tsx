import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Loader2, CheckCircle2 } from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout.tsx';
import { forgotPasswordApi, getApiErrorMessage } from '../lib/apiClient.ts';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ message: string; resetPreviewUrl?: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await forgotPasswordApi(email.trim());
      setResult({ message: resp.message, resetPreviewUrl: resp.resetPreviewUrl });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not process password reset request.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Forgot password"
      subtitle="Enter your work email address to generate a single-use password reset link."
    >
      {error && (
        <div className="mb-4 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-4 py-3 text-[14px] text-[#202B3A]">
          {error}
        </div>
      )}

      {result ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-4 py-4 text-[14px] text-[#202B3A] flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{result.message}</span>
          </div>

          {result.resetPreviewUrl && (
            <div className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-4 py-3.5 text-[14px] text-[#202B3A]">
              <p className="font-semibold mb-1">Development preview link</p>
              <p className="text-[14px] mb-2">
                Email delivery (SMTP) is not configured in this environment, so you can open the single-use reset link directly:
              </p>
              <Link
                to={result.resetPreviewUrl}
                className="font-medium underline text-[#202B3A] break-all"
              >
                Open Reset Password Page
              </Link>
            </div>
          )}

          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[#202B3A] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="forgot-email" className="block text-[14px] font-medium text-[#202B3A] mb-1.5">
              Work email address
            </label>
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3.5 py-2.5 text-[15px] focus:outline-none focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] focus:border-[#344B68]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#344B68] border border-[#344B68] px-5 py-2.5 text-[15px] font-semibold text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C] transition-colors cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Generating reset link...</span>
              </>
            ) : (
              <span>Send reset link</span>
            )}
          </button>

          <div className="pt-2">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[#202B3A] hover:text-[#17263C]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to sign in
            </Link>
          </div>
        </form>
      )}
    </AuthLayout>
  );
}
