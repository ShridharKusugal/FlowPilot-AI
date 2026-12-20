import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  getWorkflowDetailApi,
  listWorkflowsApi,
  type ApiWorkflowDetail,
  type ApiWorkflowSummary,
} from '../lib/apiClient.ts';
import { formatCurrency } from '../types/domain.ts';
import { EmptyState, PageHeader, SkeletonRows } from '../components/ui/Primitives.tsx';
import { formatShortDateTime } from '../components/workflow/workflowLayout.ts';

const BANNER_IMAGE = '/src/assets/images/operations_analytics_team_1797714187251.jpg';

interface PipelineStageView {
  index: number;
  title: string;
  sourceLabel: 'AI-Assisted' | 'Verified Backend Rule' | 'Execution Record';
  status: 'completed' | 'awaiting' | 'attention' | 'pending';
  input: string;
  output: string;
  policyRefs: string[];
  timestamp: string | null;
  note: string | null;
}

export function AiIntelligencePage() {
  const navigate = useNavigate();
  const [workflows, setWorkflows] = useState<ApiWorkflowSummary[]>([]);
  const [selectedWfId, setSelectedWfId] = useState<string>('');
  const [detail, setDetail] = useState<ApiWorkflowDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listWorkflowsApi();
      setWorkflows(list);
      if (list.length > 0) {
        setSelectedWfId((prev) => (prev && list.some((w) => w.id === prev) ? prev : list[0].id));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    if (!selectedWfId) return;
    let cancelled = false;
    setLoadingDetail(true);
    getWorkflowDetailApi(selectedWfId)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedWfId]);

  const stages = useMemo<PipelineStageView[]>(() => {
    if (!detail) return [];
    const req = detail.request;
    const wf = detail.workflow;
    const tasks = detail.tasks;
    const policies = detail.policyEvaluations;
    const failedPolicies = policies.filter((p) => p.result === 'fail');
    const warningPolicies = policies.filter((p) => p.result === 'warning');
    const policyCodes = policies.map((p) => p.policyCode);

    const tSub = tasks.find((t) => t.key === 'request_submission');
    const tVal = tasks.find((t) => t.key === 'ai_policy_validation');
    const tActive = tasks.find((t) => t.status === 'active' || t.status === 'awaiting_approval');
    const completedCount = tasks.filter((t) => t.status === 'completed').length;
    const approvalStages = tasks.filter((t) => t.taskType === 'human_approval');

    return [
      {
        index: 1,
        title: 'Request Understanding',
        sourceLabel: 'AI-Assisted',
        status: tSub?.status === 'completed' ? 'completed' : 'pending',
        input: req.description || req.title,
        output: `Classified as "${req.requestType}" request for ${req.departmentName} with ${req.priority} priority.`,
        policyRefs: ['POL-001'],
        timestamp: req.createdAt,
        note: 'Parsed from employee submission text and verified against structured form fields.',
      },
      {
        index: 2,
        title: 'Structured Information Extraction',
        sourceLabel: 'AI-Assisted',
        status: tSub?.status === 'completed' ? 'completed' : 'pending',
        input: `${req.title} · Qty ${req.quantity}`,
        output: `Budget: ${formatCurrency(req.estimatedCost, req.currency)} · Quantity: ${req.quantity} · Specs: ${req.itemSpecs || 'Standard specification'} · Required date: ${req.requiredDate || 'Not specified'}`,
        policyRefs: [],
        timestamp: tSub?.actualCompletionAt || req.createdAt,
        note: req.itemSpecs ? null : 'Detailed item specifications were not provided at intake.',
      },
      {
        index: 3,
        title: 'RAG Policy Retrieval',
        sourceLabel: 'AI-Assisted',
        status: policies.length > 0 ? 'completed' : 'pending',
        input: `${req.departmentName} ${req.requestType} request (${formatCurrency(req.estimatedCost, req.currency)})`,
        output:
          policies.length > 0
            ? `Retrieved ${policies.length} active corporate governance policies matching category and spend threshold.`
            : 'No policies retrieved for this record yet.',
        policyRefs: policyCodes,
        timestamp: policies[0]?.createdAt || tVal?.startedAt || null,
        note: 'RAG retrieves document excerpts for context only; it does not approve or reject requests.',
      },
      {
        index: 4,
        title: 'AI Policy Explanation',
        sourceLabel: 'AI-Assisted',
        status: policies.length > 0 ? 'completed' : 'pending',
        input: policyCodes.length > 0 ? `Policy excerpts: ${policyCodes.join(', ')}` : 'Pending retrieved documents',
        output:
          failedPolicies.length > 0
            ? `Flagged ${failedPolicies.length} policy violation(s) requiring remediation before execution can continue: ${failedPolicies.map((f) => f.policyCode).join(', ')}.`
            : warningPolicies.length > 0
              ? `Highlighted ${warningPolicies.length} policy review condition(s) requiring human verification: ${warningPolicies.map((w) => w.policyCode).join(', ')}.`
              : `Summarised compliance criteria and required ${approvalStages.length}-tier human sign-off for ${formatCurrency(req.estimatedCost, req.currency)}.`,
        policyRefs: failedPolicies.length > 0 ? failedPolicies.map((f) => f.policyCode) : policyCodes.slice(0, 3),
        timestamp: tVal?.startedAt || policies[0]?.createdAt || null,
        note: 'Explanation text is informational. Final gating decisions come strictly from deterministic rules below.',
      },
      {
        index: 5,
        title: 'Deterministic Policy Validation',
        sourceLabel: 'Verified Backend Rule',
        status:
          failedPolicies.length > 0
            ? 'attention'
            : policies.length > 0
              ? 'completed'
              : 'pending',
        input: `Estimated amount ${formatCurrency(req.estimatedCost, req.currency)} · Vendor & budget rules`,
        output:
          failedPolicies.length > 0
            ? `Blocked by backend rule engine: ${failedPolicies.map((f) => `${f.policyCode} — ${f.reason}`).join(' | ')}`
            : `Passed all ${policies.length} deterministic backend validations without blocking violations.`,
        policyRefs: policyCodes,
        timestamp: tVal?.actualCompletionAt || policies[policies.length - 1]?.createdAt || null,
        note: 'Executed deterministically on the server — cannot be bypassed by AI output or client UI.',
      },
      {
        index: 6,
        title: 'Workflow Planning',
        sourceLabel: 'Verified Backend Rule',
        status: tasks.length > 0 ? 'completed' : 'pending',
        input: `Required roles: ${approvalStages.map((a) => a.assignedRole.replace(/_/g, ' ')).join(', ')}`,
        output: `Generated ${tasks.length}-stage dependency graph (${wf.workflowNumber}) with parallel Finance & Vendor Review lanes joining at Director Approval.`,
        policyRefs: ['POL-002', 'POL-003'].filter((c) => policyCodes.includes(c)),
        timestamp: wf.createdAt,
        note: 'Every edge and approval lock is persisted in the database.',
      },
      {
        index: 7,
        title: 'Execution Coordination',
        sourceLabel: 'Execution Record',
        status:
          wf.status === 'completed'
            ? 'completed'
            : wf.status === 'rejected' || wf.status === 'failed'
              ? 'attention'
              : tActive
                ? 'awaiting'
                : 'pending',
        input: `${completedCount} of ${tasks.length} workflow stages finished`,
        output:
          wf.status === 'completed'
            ? 'All workflow stages executed and closed with full audit logging.'
            : wf.status === 'rejected'
              ? `Execution halted at "${wf.currentStage}" following a policy or approval rejection.`
              : `Currently coordinating "${wf.currentStage}". ${detail.timeline.length} persisted execution events logged.`,
        policyRefs: tActive?.policyRefs || [],
        timestamp: wf.updatedAt,
        note: detail.quotations.length === 0 ? 'No vendor quotations recorded yet for this workflow.' : `${detail.quotations.length} vendor quotations logged.`,
      },
    ];
  }, [detail]);

  const statusMeta = (status: PipelineStageView['status']) => {
    switch (status) {
      case 'completed':
        return { label: 'Completed', icon: CheckCircle2, cls: 'text-[#202B3A]' };
      case 'attention':
        return { label: 'Blocked / Issue', icon: XCircle, cls: 'text-[#202B3A]' };
      case 'awaiting':
        return { label: 'In Progress', icon: Clock, cls: 'text-[#202B3A]' };
      default:
        return { label: 'Pending', icon: AlertTriangle, cls: 'text-[#202B3A]' };
    }
  };

  return (
    <div>
      <PageHeader
        title="AI Intelligence Centre"
        description="Inspect every processing stage from request understanding to deterministic policy validation and workflow coordination."
        actions={
          <button
            type="button"
            onClick={loadList}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE2E9] bg-[#FFFFFF] px-3.5 py-2 text-[15px] font-medium text-[#202B3A] hover:bg-[#EDF1F5] cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      {/* Restrained editorial banner separating AI explanations from verified backend decisions */}
      <section className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] overflow-hidden mb-6 grid md:grid-cols-12 items-stretch">
        <div className="md:col-span-7 p-6 flex flex-col justify-between gap-4">
          <div>
            <p className="text-[14px] font-medium text-[#202B3A]">
              Transparent decision audit
            </p>
            <h2 className="text-[20px] font-semibold text-[#202B3A] mt-1 leading-snug">
              AI explains context. Backend rules enforce compliance.
            </h2>
            <p className="text-[14px] text-[#202B3A] mt-2 leading-relaxed">
              Every stage below distinguishes between LLM-assisted extraction or RAG explanations and verified deterministic backend policy checks that gate real approvals.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="ai-wf-select" className="text-[13px] font-medium text-[#202B3A]">
              Inspect workflow:
            </label>
            <select
              id="ai-wf-select"
              value={selectedWfId}
              onChange={(e) => setSelectedWfId(e.target.value)}
              className="flex-1 min-w-[240px] rounded-md border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px] text-[#202B3A] focus:outline-none focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] "
            >
              {workflows.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.workflowNumber} — {w.name}
                </option>
              ))}
            </select>
            {detail && (
              <button
                type="button"
                onClick={() => navigate(`/workflows/${detail.workflow.id}`)}
                className="inline-flex items-center gap-1.5 text-[15px] font-medium text-[#202B3A] hover:underline whitespace-nowrap cursor-pointer"
              >
                Open Workflow <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="hidden md:block md:col-span-5 relative bg-[#FFFFFF] min-h-[200px]">
          <img
            src={BANNER_IMAGE}
            alt="Operations analysts reviewing business workflow performance"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </section>

      {loading || (loadingDetail && !detail) ? (
        <div className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] p-4">
          <SkeletonRows rows={7} />
        </div>
      ) : !detail ? (
        <EmptyState
          icon={<Cpu className="w-5 h-5" />}
          title="No workflow selected"
          description="Submit a business request first to inspect its 7-stage AI extraction, RAG retrieval, and policy validation trace."
        />
      ) : (
        <div className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] divide-y divide-[#DCE2E9]">
          {stages.map((st) => {
            const meta = statusMeta(st.status);
            const StatusIcon = meta.icon;
            const isVerified = st.sourceLabel === 'Verified Backend Rule';

            return (
              <article key={st.index} className="p-6">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 mb-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="font-mono text-[13px] font-semibold text-[#202B3A] tabular-nums pt-0.5 shrink-0">
                      0{st.index}
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[16px] font-semibold text-[#202B3A]">
                        {st.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-[14px] text-[#202B3A] mt-0.5">
                        <span className="inline-flex items-center gap-1 font-medium text-[#202B3A]">
                          {isVerified ? (
                            <ShieldCheck className="w-3.5 h-3.5 text-[#202B3A]" />
                          ) : (
                            <Cpu className="w-3.5 h-3.5 text-[#202B3A]" />
                          )}
                          {st.sourceLabel}
                        </span>
                        {st.policyRefs.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[#202B3A]">
                              {st.policyRefs.join(', ')}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0 sm:text-right pl-7 sm:pl-0">
                    <span className={`inline-flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap ${meta.cls}`}>
                      <StatusIcon className="w-4 h-4 shrink-0" />
                      {meta.label}
                    </span>
                    <span className="font-mono tabular-nums text-[14px] text-[#202B3A] whitespace-nowrap">
                      {formatShortDateTime(st.timestamp)}
                    </span>
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-4 pl-7">
                  <div className="rounded-md bg-[#FFFFFF] p-3.5 border border-[#DCE2E9]">
                    <p className="text-[13px] font-medium text-[#202B3A] mb-1">
                      Input information
                    </p>
                    <p className="text-[15px] text-[#202B3A] leading-relaxed">
                      {st.input}
                    </p>
                  </div>
                  <div className="rounded-md bg-[#FFFFFF] p-3.5 border border-[#DCE2E9]">
                    <p className="text-[13px] font-medium text-[#202B3A] mb-1">
                      Output / decision
                    </p>
                    <p className="text-[15px] text-[#202B3A] leading-relaxed">
                      {st.output}
                    </p>
                  </div>
                </div>

                {st.note && (
                  <p className="pl-7 mt-2.5 text-[14px] text-[#202B3A]">
                    {st.note}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
