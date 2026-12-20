import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, MessageSquare, UserCheck, XCircle } from 'lucide-react';
import { useWorkspace } from '../context/DataContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { decideApprovalAction } from '../lib/dataService.ts';
import { formatCurrency, ROLE_LABELS, type Approval } from '../types/domain.ts';
import { EmptyState, Modal, PageHeader, StatusLabel } from '../components/ui/Primitives.tsx';

export function ApprovalCentrePage() {
  const { data, refresh } = useWorkspace();
  const { profile, activeRole } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'pending' | 'history'>('pending');
  const [selected, setSelected] = useState<Approval | null>(null);
  const [decision, setDecision] = useState<'approved' | 'rejected' | 'clarification_requested'>('approved');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  const pendingApprovals = useMemo(
    () => data.approvals.filter((a) => a.status === 'pending' || a.status === 'clarification_requested'),
    [data.approvals]
  );
  const historyApprovals = useMemo(
    () => data.approvals.filter((a) => a.status === 'approved' || a.status === 'rejected'),
    [data.approvals]
  );

  const list = tab === 'pending' ? pendingApprovals : historyApprovals;

  const canAct = (apr: Approval) =>
    Boolean(profile && (profile.role === 'administrator' || profile.role === apr.requiredRole));

  const openDecisionModal = (apr: Approval, mode: 'approved' | 'rejected' | 'clarification_requested') => {
    setSelected(apr);
    setDecision(mode);
    setComment('');
  };

  const confirmDecision = async () => {
    if (!profile || !selected) return;
    setBusy(true);
    try {
      await decideApprovalAction({
        approval: selected,
        decision,
        comment: comment.trim() || (decision === 'approved' ? 'Reviewed and approved against active policies.' : 'Action requested.'),
        actor: profile,
      });
      notify({
        title: `${selected.stageName}: ${decision.replace(/_/g, ' ')}`,
        description: decision === 'approved' ? 'Subsequent workflow steps unlocked automatically.' : 'Recorded permanently in audit trail.',
        type: decision === 'rejected' ? 'error' : 'success',
      });
      setSelected(null);
      await refresh();
    } catch (err) {
      notify({ title: 'Approval action failed', description: err instanceof Error ? err.message : '', type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Approval Centre"
        description="Mandatory human authorisation gates for departmental, financial, and executive sign-off. AI agents cannot approve requests."
        actions={
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#FFFFFF]">
            <button
              onClick={() => setTab('pending')}
              className={`px-3.5 py-1.5 text-[14px] font-medium rounded-md transition-colors ${
                tab === 'pending'
                  ? 'bg-[#FFFFFF] text-[#202B3A]'
                  : 'text-[#202B3A]'
              }`}
            >
              Pending ({pendingApprovals.length})
            </button>
            <button
              onClick={() => setTab('history')}
              className={`px-3.5 py-1.5 text-[14px] font-medium rounded-md transition-colors ${
                tab === 'history'
                  ? 'bg-[#FFFFFF] text-[#202B3A]'
                  : 'text-[#202B3A]'
              }`}
            >
              History ({historyApprovals.length})
            </button>
          </div>
        }
      />

      {list.length === 0 ? (
        <EmptyState
          icon={<UserCheck className="w-5 h-5" />}
          title={tab === 'pending' ? 'All approvals are clear' : 'No completed approval decisions yet'}
          description={tab === 'pending' ? 'Requests requiring your review will appear here automatically once policy validation completes.' : 'Approved and rejected gate decisions are permanently archived here.'}
        />
      ) : (
        <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] divide-y divide-[#DCE2E9] overflow-hidden">
          {list.map((apr) => {
            const authorized = canAct(apr);
            const matchesRoleView = activeRole === 'administrator' || activeRole === apr.requiredRole;
            return (
              <div key={apr.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[14px] text-[#202B3A]">
                    <span className="font-mono">{apr.requestNumber}</span>
                    <span aria-hidden="true">·</span>
                    <span>{apr.departmentId}</span>
                    <span aria-hidden="true">·</span>
                    <span>{ROLE_LABELS[apr.requiredRole] || apr.requiredRole}</span>
                    <span aria-hidden="true">·</span>
                    <StatusLabel status={apr.status} />
                  </div>
                  <h3 className="text-[15px] font-semibold text-[#202B3A] mt-1">
                    {apr.requestTitle || apr.stageName}
                  </h3>
                  <p className="text-[14px] text-[#202B3A] mt-0.5">
                    Gate: <span className="font-medium">{apr.stageName}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatCurrency(apr.estimatedCost || 0, apr.currency)}</span>
                    {(apr.policyRefs || []).length > 0 && (
                      <>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="font-mono text-[#202B3A]">{(apr.policyRefs || []).join(', ')}</span>
                      </>
                    )}
                  </p>
                  {apr.decisionComment && (
                    <p className="text-[14px] text-[#202B3A] mt-1.5 italic">
                      “{apr.decisionComment}” — {apr.approverName}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  <button
                    onClick={() => navigate(`/workflows/${apr.workflowId}`)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-[14px] font-medium rounded-lg border border-[#DCE2E9] hover:bg-[#EDF1F5]"
                  >
                    Workflow <ArrowRight className="w-3 h-3" />
                  </button>
                  {tab === 'pending' && authorized && matchesRoleView && (
                    <>
                      <button
                        onClick={() => openDecisionModal(apr, 'approved')}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 text-[14px] font-medium rounded-lg bg-[#344B68] border border-[#344B68] text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C]"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve
                      </button>
                      <button
                        onClick={() => openDecisionModal(apr, 'clarification_requested')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-[14px] font-medium rounded-lg border border-[#DCE2E9] text-[#202B3A] hover:bg-[#EDF1F5]"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Clarify
                      </button>
                      <button
                        onClick={() => openDecisionModal(apr, 'rejected')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-[14px] font-medium rounded-lg border border-[#DCE2E9] text-[#202B3A] hover:bg-[#EDF1F5]"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </>
                  )}
                  {tab === 'pending' && !authorized && (
                    <span className="text-[13px] text-[#202B3A]">
                      Requires {ROLE_LABELS[apr.requiredRole]}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={
          decision === 'approved'
            ? 'Confirm Approval'
            : decision === 'rejected'
            ? 'Reject Request Gate'
            : 'Request Additional Information'
        }
        description={selected ? `${selected.requestNumber} · ${selected.stageName}` : undefined}
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-[14px] text-[#202B3A]">
            This decision will be permanently recorded under your account ({profile?.displayName}) in the immutable audit trail.
          </p>
          <textarea
            rows={3}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={decision === 'rejected' ? 'Provide reason for rejection...' : 'Optional approval notes or conditions...'}
            className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] text-[#202B3A] placeholder:text-[#748194] px-3 py-2 text-[15px]"
          />
          <div className="flex justify-end gap-2">
            <button onClick={() => setSelected(null)} className="px-4 py-2 text-[14px] font-medium rounded-md border border-[#DCE2E9] text-[#202B3A] bg-[#FFFFFF] hover:bg-[#EDF1F5] cursor-pointer">
              Cancel
            </button>
            <button
              onClick={confirmDecision}
              disabled={busy}
              className={`px-4 py-2 text-[14px] font-semibold rounded-md border transition-colors cursor-pointer ${
                decision === 'rejected'
                  ? 'bg-[#9B2C2C] text-[#FFFFFF] border-[#9B2C2C] hover:bg-[#7F2020]'
                  : decision === 'clarification_requested'
                    ? 'bg-[#FFFFFF] text-[#344B68] border-[#344B68] hover:bg-[#EDF1F5]'
                    : 'bg-[#344B68] text-[#FFFFFF] border-[#344B68] hover:bg-[#17263C]'
              }`}
            >
              {busy ? 'Recording...' : decision === 'approved' ? 'Confirm Approval' : decision === 'rejected' ? 'Confirm Rejection' : 'Send Clarification Request'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
