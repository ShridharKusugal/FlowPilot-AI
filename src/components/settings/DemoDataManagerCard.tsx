import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CloudUpload,
  Database,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  getApiErrorMessage,
  getDemoDataStatusApi,
  loadDemoDataApi,
  resetDemoDataApi,
  type DemoDataStatusResponse,
} from '../../lib/apiClient.ts';
import { syncWorkspaceToFirestore, type FirestoreSyncResult } from '../../lib/firestoreSync.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useWorkspace } from '../../context/DataContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';

export function DemoDataManagerCard() {
  const { profile, isDemoMode, firebaseUser, signInWithGoogle } = useAuth();
  const { data: workspaceData, refresh: refreshWorkspace } = useWorkspace();
  const { notify } = useToast();

  const [status, setStatus] = useState<DemoDataStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [acting, setActing] = useState<'load' | 'reset' | 'sync' | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSkipped, setLastSkipped] = useState<string[]>([]);
  const [lastSync, setLastSync] = useState<FirestoreSyncResult | null>(null);

  const isAdmin = profile?.role === 'administrator';

  const fetchStatus = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await getDemoDataStatusApi();
      setStatus(resp);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not retrieve demo dataset status.'));
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  if (!isAdmin) return null;

  const handleLoad = async () => {
    if (isDemoMode) return;
    setActing('load');
    setError(null);
    setLastSkipped([]);
    try {
      const res = await loadDemoDataApi();
      setLastSkipped(res.skippedNonDemo || []);
      const totalUpserted = Object.values(res.upserted).reduce((a, b) => a + b, 0);
      notify({
        title: 'Demo dataset loaded',
        description: `Upserted ${totalUpserted} record(s). Foreign key check: ${res.validation.passed ? 'passed' : 'issues detected'}.`,
        type: res.validation.passed ? 'success' : 'error',
      });
      await Promise.all([fetchStatus(), refreshWorkspace()]);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to load demo dataset.');
      setError(msg);
      notify({ title: 'Load failed', description: msg, type: 'error' });
    } finally {
      setActing(null);
    }
  };

  const handleReset = async () => {
    if (isDemoMode) return;
    setActing('reset');
    setError(null);
    setConfirmReset(false);
    try {
      const res = await resetDemoDataApi();
      const totalDeleted = Object.values(res.deleted).reduce((a, b) => a + b, 0);
      notify({
        title: 'Demo records removed',
        description: `Deleted ${totalDeleted} demo-tagged record(s). Production records were preserved.`,
        type: 'success',
      });
      setLastSkipped([]);
      await Promise.all([fetchStatus(), refreshWorkspace()]);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to reset demo dataset.');
      setError(msg);
      notify({ title: 'Reset failed', description: msg, type: 'error' });
    } finally {
      setActing(null);
    }
  };

  const handleSyncToFirestore = async () => {
    if (!profile || isDemoMode) return;
    setActing('sync');
    setError(null);
    try {
      if (!firebaseUser || !firebaseUser.emailVerified) {
        await signInWithGoogle();
      }
      const res = await syncWorkspaceToFirestore(workspaceData, {
        uid: profile.uid,
        email: profile.email,
        displayName: profile.displayName,
        role: profile.role,
      });
      setLastSync(res);
      notify({
        title: 'Synced to Firebase Firestore',
        description: `Wrote ${res.totalWritten} document(s) across ${Object.keys(res.collections).length} collections. Open the Database tab to browse them.`,
        type: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to sync records to Firebase Firestore.';
      setError(msg);
      notify({ title: 'Firebase sync failed', description: msg, type: 'error' });
    } finally {
      setActing(null);
    }
  };

  const totalDemo = (status?.counts || []).reduce((sum, c) => sum + c.demo, 0);
  const totalProd = (status?.counts || []).reduce((sum, c) => sum + c.production, 0);
  const totalAll = (status?.counts || []).reduce((sum, c) => sum + c.total, 0);

  return (
    <section className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-[#DCE2E9] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 rounded-md border border-[#DCE2E9] bg-[#FFFFFF] p-2 text-[#202B3A]">
            <Database className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[15px] font-semibold text-[#202B3A]">
                Demo Data Manager
              </h2>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded text-[13px] font-medium border ${
                  status?.datasetLoaded
                    ? 'bg-[#FFFFFF] text-[#202B3A] border-[#DCE2E9]'
                    : 'bg-[#FFFFFF] text-[#202B3A] border-[#DCE2E9]'
                }`}
              >
                {status?.datasetLoaded ? 'Demo Loaded' : 'Not Loaded'}
              </span>
            </div>
            <p className="text-[14px] text-[#202B3A] mt-0.5">
              {status?.datasetInfo
                ? `${status.datasetInfo.name} (v${status.datasetInfo.version}) · ${status.datasetInfo.currency} · Idempotent upsert · Production rows protected`
                : 'Load or safely reset TechNova Solutions sample records flagged with is_demo = 1.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={fetchStatus}
            disabled={loading || acting !== null}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-1.5 text-[14px] font-medium text-[#202B3A] hover:bg-[#EDF1F5]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Counts
          </button>

          <button
            type="button"
            onClick={handleLoad}
            disabled={isDemoMode || acting !== null || loading}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#344B68] border border-[#344B68] px-3.5 py-1.5 text-[14px] font-medium text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C]"
          >
            <Database className="w-3.5 h-3.5" />
            {acting === 'load' ? 'Loading...' : status?.datasetLoaded ? 'Reload Demo Data' : 'Load Demo Data'}
          </button>

          <button
            type="button"
            onClick={handleSyncToFirestore}
            disabled={isDemoMode || acting !== null || loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-1.5 text-[14px] font-medium text-[#202B3A] hover:bg-[#EDF1F5]"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            {acting === 'sync' ? 'Syncing...' : 'Sync to Firebase'}
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              disabled={isDemoMode || acting !== null || !status?.datasetLoaded}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-1.5 text-[14px] font-medium text-[#202B3A] hover:bg-[#EDF1F5]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Reset Demo Data
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE2E9] bg-[#FDF2F2] px-2.5 py-1">
              <span className="text-[13px] font-medium text-[#202B3A]">Delete {totalDemo} demo rows?</span>
              <button
                type="button"
                onClick={handleReset}
                disabled={acting !== null}
                className="rounded bg-[#FDF2F2] border border-[#DCE2E9] px-2 py-0.5 text-[13px] font-medium text-white"
              >
                {acting === 'reset' ? 'Resetting...' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded px-1.5 py-0.5 text-[13px] text-[#202B3A] hover:text-[#17263C]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Notices */}
      {isDemoMode && (
        <div className="px-6 py-2.5 bg-[#FFFFFF] border-b border-[#DCE2E9] text-[14px] text-[#202B3A] flex items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5 text-[#202B3A] shrink-0" />
          Demo Mode is read-only. Sign in with a real Administrator account to load or reset database records.
        </div>
      )}

      {error && (
        <div className="px-6 py-3 bg-[#FDF2F2] border-b border-[#DCE2E9] text-[14px] text-[#202B3A] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {lastSync && (
        <div className="px-6 py-3 bg-[#FFFFFF] border-b border-[#DCE2E9] text-[14px] text-[#202B3A] space-y-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#202B3A]">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#202B3A]" />
              Synced {lastSync.totalWritten} documents to Firebase Firestore ({Object.keys(lastSync.collections).length} collections)
            </span>
            <span className="text-[13px] text-[#202B3A]">
              {new Date(lastSync.syncedAt).toLocaleString()}
            </span>
          </div>
          <p className="text-[13px] text-[#202B3A] break-words">
            {Object.entries(lastSync.collections)
              .map(([name, count]) => `${name}: ${count}`)
              .join(' · ')}
          </p>
        </div>
      )}

      {/* Summary strip */}
      <div className="grid grid-cols-3 divide-x divide-[#DCE2E9] border-b border-[#DCE2E9] bg-[#FFFFFF]">
        <div className="px-6 py-3">
          <p className="text-[13px] uppercase tracking-wider text-[#202B3A] font-medium">Demo Records</p>
          <p className="text-lg font-semibold text-[#202B3A] tabular-nums mt-0.5">{totalDemo}</p>
        </div>
        <div className="px-6 py-3">
          <p className="text-[13px] uppercase tracking-wider text-[#202B3A] font-medium">Production Records</p>
          <p className="text-lg font-semibold text-[#202B3A] tabular-nums mt-0.5">{totalProd}</p>
        </div>
        <div className="px-6 py-3">
          <p className="text-[13px] uppercase tracking-wider text-[#202B3A] font-medium">Total Persisted</p>
          <p className="text-lg font-semibold text-[#202B3A] tabular-nums mt-0.5">{totalAll}</p>
        </div>
      </div>

      {/* Record Counts Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-[14px]">
          <thead>
            <tr className="border-b border-[#DCE2E9] bg-[#FFFFFF] text-[13px] uppercase tracking-wider text-[#202B3A]">
              <th className="py-2.5 px-6 font-medium">Entity</th>
              <th className="py-2.5 px-4 font-medium text-right">Demo (is_demo=1)</th>
              <th className="py-2.5 px-4 font-medium text-right">Production (is_demo=0)</th>
              <th className="py-2.5 px-6 font-medium text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DCE2E9]">
            {(status?.counts || []).map((row) => (
              <tr key={row.table} className="hover:bg-[#EDF1F5]">
                <td className="py-2 px-6">
                  <span className="font-medium text-[#202B3A]">{row.label}</span>
                  <span className="ml-2 font-mono text-[13px] text-[#202B3A]">{row.table}</span>
                </td>
                <td className="py-2 px-4 text-right font-mono tabular-nums text-[#202B3A]">
                  {row.demo}
                </td>
                <td className="py-2 px-4 text-right font-mono tabular-nums text-[#202B3A]">
                  {row.production}
                </td>
                <td className="py-2 px-6 text-right font-mono tabular-nums font-medium text-[#202B3A]">
                  {row.total}
                </td>
              </tr>
            ))}
            {!status && (
              <tr>
                <td colSpan={4} className="py-6 px-6 text-center text-[#202B3A]">
                  {loading ? 'Reading SQLite record counts...' : 'Click Refresh Counts to inspect database tables.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Integrity Validation Footer */}
      {status?.validation && (
        <div className="px-6 py-4 border-t border-[#DCE2E9] bg-[#FFFFFF] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
            <div className="flex items-center gap-2">
              {status.validation.passed ? (
                <CheckCircle2 className="w-4 h-4 text-[#202B3A]" />
              ) : (
                <AlertCircle className="w-4 h-4 text-[#202B3A]" />
              )}
              <span className="font-medium text-[#202B3A]">
                Foreign Key Integrity:{' '}
                {status.validation.passed
                  ? 'Passed (0 violations)'
                  : `${status.validation.foreignKeyErrors.length} violation(s) found`}
              </span>
            </div>
            {status.lastRun && (
              <span className="text-[13px] text-[#202B3A]">
                Last action: <strong className="font-medium text-[#202B3A] uppercase">{status.lastRun.action}</strong>{' '}
                · {new Date(status.lastRun.createdAt).toLocaleString()}
              </span>
            )}
          </div>

          {lastSkipped.length > 0 && (
            <div className="rounded-md border border-[#DCE2E9] bg-[#FFFFFF] p-3 text-[13px] text-[#202B3A]">
              <p className="font-medium mb-1">
                Protected non-demo records skipped ({lastSkipped.length}):
              </p>
              <p className="text-[#202B3A] font-mono break-words">{lastSkipped.join(', ')}</p>
            </div>
          )}

          {status.validation.consistencyWarnings.length > 0 && (
            <div className="rounded-md border border-[#DCE2E9] bg-[#FFFFFF] p-3 space-y-1">
              <p className="text-[13px] font-medium text-[#202B3A]">
                Data consistency notes ({status.validation.consistencyWarnings.length})
              </p>
              <ul className="space-y-1 text-[13px] text-[#202B3A] list-disc pl-4">
                {status.validation.consistencyWarnings.slice(0, 6).map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
