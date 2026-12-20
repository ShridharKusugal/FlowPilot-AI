import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  MessageSquare,
  XCircle,
} from 'lucide-react';
import type { ApiWorkflowDetail } from '../../lib/apiClient.ts';
import { formatCurrency, ROLE_LABELS, type UserRole } from '../../types/domain.ts';
import { formatShortDate, formatShortDateTime } from './workflowLayout.ts';

function formatEventTitle(eventType: string): string {
  const map: Record<string, string> = {
    REQUEST_CREATED: 'Request created',
    AI_ANALYSIS_COMPLETED: 'AI analysis completed',
    AI_EXTRACTION_COMPLETED: 'AI analysis completed',
    RAG_POLICY_RETRIEVED: 'Policy rules retrieved',
    POLICY_EVALUATION_COMPLETED: 'Policy validation completed',
    POLICY_VIOLATION_REJECTED: 'Policy check failed',
    WORKFLOW_GENERATED: 'Workflow generated',
    PARALLEL_TASKS_STARTED: 'Execution started',
    TASK_UNLOCKED: 'Stage unlocked',
    APPROVAL_REQUESTED: 'Approval assigned',
    APPROVAL_GRANTED: 'Approval decision recorded',
    APPROVAL_REJECTED: 'Approval rejected',
    CLARIFICATION_REQUESTED: 'Information requested',
    TASK_ASSIGNED: 'Task assigned',
    TASK_STARTED: 'Execution started',
    TASK_COMPLETED: 'Stage completed',
    QUOTATIONS_RECEIVED: 'Vendor quotations received',
    QUOTATIONS_VERIFIED: 'Vendor quotations verified',
    VENDOR_VERIFIED: 'Vendor verified',
    PO_GENERATED: 'Purchase order generated',
    EXECUTION_STARTED: 'Execution started',
    EXECUTION_COMPLETED: 'Execution completed',
    WORKFLOW_COMPLETED: 'Request completed',
    SLA_ESCALATION: 'SLA escalation triggered',
  };
  return (
    map[eventType] ||
    eventType
      .toLowerCase()
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

export function ActivityTimelineTab({ detail }: { detail: ApiWorkflowDetail }) {
  const orderedEvents = useMemo(
    () =>
      [...detail.timeline].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    [detail.timeline]
  );

  if (orderedEvents.length === 0) {
    return (
      <p className="text-[15px] text-[#748194] py-2">
        No activity events have been recorded yet.
      </p>
    );
  }

  return (
    <ol className="divide-y divide-[#DCE2E9]">
      {orderedEvents.map((ev) => {
        const isError =
          ev.eventType.includes('REJECT') ||
          ev.eventType.includes('VIOLATION') ||
          ev.eventType.includes('ESCALAT');
        const isDone =
          ev.eventType.includes('GRANTED') ||
          ev.eventType.includes('COMPLETED') ||
          ev.eventType.includes('PO_GENERATED') ||
          ev.eventType.includes('VERIFIED');

        const dotClass = isError
          ? 'bg-[#9B2C2C]'
          : isDone
            ? 'bg-[#1E6B45]'
            : ev.eventType.includes('REQUESTED')
              ? 'bg-[#946200]'
              : 'bg-[#344B68]';

        const roleDisplay =
          ROLE_LABELS[ev.actorRole as UserRole] || ev.actorRole.replace(/_/g, ' ');

        return (
          <li key={ev.id} className="py-3.5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
            <div className="flex items-start gap-3 min-w-0">
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full mt-2 shrink-0 ${dotClass}`}
              />
              <div className="min-w-0">
                <p className="text-[15px] font-medium text-[#17263C]">
                  {formatEventTitle(ev.eventType)}
                </p>
                <p className="text-[14px] text-[#596779] mt-0.5 leading-relaxed">
                  {ev.description}
                </p>
                <p className="text-[13px] text-[#748194] mt-1">
                  {ev.actorName} · {roleDisplay}
                </p>
              </div>
            </div>
            <time
              dateTime={ev.createdAt}
              className="text-[13px] text-[#748194] tabular-nums whitespace-nowrap shrink-0 pl-5 sm:pl-0 sm:pt-0.5"
            >
              {formatShortDateTime(ev.createdAt)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}

export function RequestDetailsTab({ detail }: { detail: ApiWorkflowDetail }) {
  const { request, workflow } = detail;

  const rows: Array<[string, string]> = [];
  if (request.description?.trim()) rows.push(['Description', request.description.trim()]);
  if (request.requestType?.trim()) rows.push(['Request Type', request.requestType.replace(/_/g, ' ')]);
  if (request.quantity > 1 || request.itemSpecs?.trim()) {
    const qtyParts: string[] = [];
    if (request.quantity > 0) qtyParts.push(`${request.quantity} unit${request.quantity === 1 ? '' : 's'}`);
    if (request.itemSpecs?.trim()) qtyParts.push(request.itemSpecs.trim());
    rows.push(['Quantity & Specifications', qtyParts.join(' — ')]);
  }
  if (request.estimatedCost > 0) {
    rows.push(['Estimated Budget', formatCurrency(request.estimatedCost, request.currency)]);
  }
  if (request.priority?.trim()) rows.push(['Priority', request.priority]);
  if (request.requiredDate) rows.push(['Required Delivery Date', formatShortDate(request.requiredDate)]);
  if (workflow.slaDeadline) rows.push(['Target Completion', formatShortDateTime(workflow.slaDeadline)]);
  if (request.updatedAt) rows.push(['Last Updated', formatShortDateTime(request.updatedAt)]);

  if (rows.length === 0) {
    return (
      <p className="text-[15px] text-[#748194] py-2">
        No additional request details are recorded.
      </p>
    );
  }

  return (
    <dl className="divide-y divide-[#DCE2E9]">
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="py-3 grid grid-cols-1 sm:grid-cols-[220px_1fr] gap-1 sm:gap-6 text-[14px]"
        >
          <dt className="text-[#596779] font-medium">{label}</dt>
          <dd className="text-[#202B3A] first-letter:uppercase break-words">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function PolicyChecksTab({ detail }: { detail: ApiWorkflowDetail }) {
  if (detail.policyEvaluations.length === 0) {
    return (
      <p className="text-[15px] text-[#748194] py-2">
        No policy checks have been recorded for this request.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse min-w-[640px]">
        <thead>
          <tr className="border-b border-[#DCE2E9] text-[13px] font-semibold text-[#596779]">
            <th className="py-2.5 pr-4 w-[100px]">Policy</th>
            <th className="py-2.5 pr-4">Rule & Explanation</th>
            <th className="py-2.5 pr-4 w-[240px]">Evidence</th>
            <th className="py-2.5 w-[130px] text-right">Result</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#DCE2E9] text-[14px]">
          {detail.policyEvaluations.map((pe) => {
            const label =
              pe.result === 'pass'
                ? 'Passed'
                : pe.result === 'fail'
                  ? 'Failed'
                  : pe.result === 'warning'
                    ? 'Needs Review'
                    : 'Rule Applied';
            const cls =
              pe.result === 'pass'
                ? 'text-[#1E6B45]'
                : pe.result === 'fail'
                  ? 'text-[#9B2C2C]'
                  : pe.result === 'warning'
                    ? 'text-[#946200]'
                    : 'text-[#344B68]';

            return (
              <tr key={pe.id} className="align-top">
                <td className="py-3 pr-4 font-medium text-[#17263C] whitespace-nowrap font-mono">
                  {pe.policyCode}
                </td>
                <td className="py-3 pr-4">
                  <p className="font-medium text-[#202B3A]">{pe.policyTitle}</p>
                  <p className="text-[#596779] mt-0.5 leading-relaxed">{pe.reason}</p>
                </td>
                <td className="py-3 pr-4 text-[#596779] leading-relaxed">
                  {pe.evidence}
                </td>
                <td className={`py-3 text-right font-semibold whitespace-nowrap ${cls}`}>
                  {label}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ApprovalTrackingTab({
  detail,
  userRole,
  isDemoMode,
  busyAction,
  onApprove,
}: {
  detail: ApiWorkflowDetail;
  userRole: UserRole | null;
  isDemoMode: boolean;
  busyAction: boolean;
  onApprove: (
    taskId: string,
    decision: 'approved' | 'rejected' | 'clarification_requested',
    comment: string
  ) => Promise<void>;
}) {
  const [comments, setComments] = useState<Record<string, string>>({});
  const taskMap = useMemo(() => new Map(detail.tasks.map((t) => [t.id, t])), [detail.tasks]);

  if (detail.approvals.length === 0) {
    return (
      <p className="text-[15px] text-[#748194] py-2">
        No approval gates are configured for this request.
      </p>
    );
  }

  return (
    <div className="divide-y divide-[#DCE2E9]">
      {detail.approvals.map((apr, idx) => {
        const task = taskMap.get(apr.taskId);
        const roleLabel = ROLE_LABELS[apr.requiredRole] || apr.requiredRole.replace(/_/g, ' ');
        const isPending = apr.status === 'pending' || task?.status === 'awaiting_approval';
        const canDecide = Boolean(
          userRole &&
            !isDemoMode &&
            isPending &&
            task &&
            (userRole === 'administrator' || userRole === apr.requiredRole)
        );

        const statusMeta =
          apr.status === 'approved'
            ? { label: 'Approved', cls: 'text-[#1E6B45] font-semibold' }
            : apr.status === 'rejected'
              ? { label: 'Rejected', cls: 'text-[#9B2C2C] font-semibold' }
              : apr.status === 'pending'
                ? { label: 'Awaiting Decision', cls: 'text-[#946200] font-semibold' }
                : apr.status === 'clarification_requested'
                  ? { label: 'Info Requested', cls: 'text-[#344B68] font-semibold' }
                  : { label: 'Pending', cls: 'text-[#748194]' };

        const comment = comments[apr.taskId] || '';

        return (
          <div key={apr.id} className="py-4 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
              <div>
                <p className="text-[15px] font-semibold text-[#17263C]">
                  Level {idx + 1}: {apr.stageName}
                </p>
                <p className="text-[13px] text-[#596779] mt-0.5">
                  {apr.approverName || task?.assigneeName || 'Unassigned'} · {roleLabel}
                  {apr.decidedAt ? ` · Decided ${formatShortDateTime(apr.decidedAt)}` : ''}
                </p>
              </div>
              <span className={`text-[13px] whitespace-nowrap ${statusMeta.cls}`}>
                {statusMeta.label}
              </span>
            </div>

            {apr.decisionComment && (
              <p className="text-[14px] text-[#596779]">{apr.decisionComment}</p>
            )}

            {canDecide && (
              <div className="pt-2 space-y-2.5 max-w-2xl">
                <textarea
                  rows={2}
                  value={comment}
                  onChange={(e) =>
                    setComments((prev) => ({ ...prev, [apr.taskId]: e.target.value }))
                  }
                  placeholder="Add decision comment or reason..."
                  className="w-full rounded-md border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[14px] text-[#202B3A] placeholder:text-[#748194] focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] resize-none"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => onApprove(apr.taskId, 'approved', comment)}
                    className="inline-flex items-center gap-1.5 h-9 rounded-md bg-[#344B68] px-4 text-[14px] font-semibold text-[#FFFFFF] hover:bg-[#17263C] cursor-pointer"
                  >
                    {busyAction ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => onApprove(apr.taskId, 'clarification_requested', comment)}
                    className="inline-flex items-center gap-1.5 h-9 rounded-md border border-[#DCE2E9] bg-[#FFFFFF] px-3.5 text-[14px] font-medium text-[#202B3A] hover:bg-[#EDF1F5] cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-[#526780]" />
                    Request Info
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => onApprove(apr.taskId, 'rejected', comment)}
                    className="inline-flex items-center gap-1.5 h-9 rounded-md border border-[#EBCACA] bg-[#FDF2F2] px-3.5 text-[14px] font-medium text-[#9B2C2C] hover:bg-[#F9E3E3] cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}

      {detail.approvalHistory.length > 0 && (
        <div className="pt-4">
          <p className="text-[14px] font-semibold text-[#17263C] mb-2">
            Recorded History
          </p>
          <ul className="space-y-2">
            {detail.approvalHistory.map((h) => (
              <li key={h.id} className="text-[14px] flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                <span className="text-[#202B3A]">
                  <span className="font-medium">{h.actorName}</span>{' '}
                  <span className="text-[#596779]">
                    ({h.action.replace(/_/g, ' ')})
                  </span>
                  {h.comment ? ` — ${h.comment}` : ''}
                </span>
                <time className="text-[13px] text-[#748194] tabular-nums whitespace-nowrap shrink-0">
                  {formatShortDateTime(h.createdAt)}
                </time>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function QuotationsTab({ detail }: { detail: ApiWorkflowDetail }) {
  if (detail.quotations.length === 0) {
    return (
      <p className="text-[15px] text-[#748194] py-2">
        No vendor quotations have been recorded for this request yet.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse min-w-[640px]">
        <thead>
          <tr className="border-b border-[#DCE2E9] text-[13px] font-semibold text-[#596779]">
            <th className="py-2.5 pr-4">Vendor</th>
            <th className="py-2.5 pr-4">Verification</th>
            <th className="py-2.5 pr-4 text-right">Amount</th>
            <th className="py-2.5 pr-4 text-right">Delivery</th>
            <th className="py-2.5 pr-4 text-right">Warranty</th>
            <th className="py-2.5 text-right">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#DCE2E9] text-[14px]">
          {detail.quotations.map((q) => {
            const verCls =
              q.vendorVerificationStatus === 'verified'
                ? 'text-[#1E6B45]'
                : q.vendorVerificationStatus === 'rejected'
                  ? 'text-[#9B2C2C]'
                  : 'text-[#946200]';

            return (
              <tr key={q.id}>
                <td className="py-3 pr-4">
                  <p className="font-medium text-[#17263C]">{q.vendorName}</p>
                  <p className="text-[13px] text-[#748194]">
                    {q.vendorCode}
                    {q.vendorRating > 0 ? ` · ${q.vendorRating.toFixed(1)}/5 rating` : ' · Unrated'}
                  </p>
                </td>
                <td className={`py-3 pr-4 capitalize font-medium whitespace-nowrap ${verCls}`}>
                  {q.vendorVerificationStatus === 'pending' ? 'Pending verification' : q.vendorVerificationStatus}
                </td>
                <td className="py-3 pr-4 text-right font-medium tabular-nums text-[#202B3A] whitespace-nowrap">
                  {formatCurrency(q.amount, q.currency)}
                </td>
                <td className="py-3 pr-4 text-right tabular-nums text-[#596779] whitespace-nowrap">
                  {q.deliveryDays} days
                </td>
                <td className="py-3 pr-4 text-right tabular-nums text-[#596779] whitespace-nowrap">
                  {q.warrantyMonths > 0 ? `${q.warrantyMonths} mo` : '—'}
                </td>
                <td className="py-3 text-right capitalize font-medium text-[#344B68] whitespace-nowrap">
                  {q.selected ? 'Selected' : q.status.replace(/_/g, ' ')}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function PurchaseOrderTab({ detail }: { detail: ApiWorkflowDetail }) {
  if (detail.purchaseOrders.length === 0) {
    return (
      <p className="text-[15px] text-[#748194] py-2">
        No purchase order has been issued for this request yet.
      </p>
    );
  }

  return (
    <div className="divide-y divide-[#DCE2E9]">
      {detail.purchaseOrders.map((po) => {
        const statusCls =
          po.status === 'fulfilled'
            ? 'text-[#1E6B45] font-semibold'
            : po.status === 'cancelled'
              ? 'text-[#9B2C2C] font-semibold'
              : 'text-[#344B68] font-semibold';

        return (
          <div key={po.id} className="py-3.5 space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
              <div>
                <p className="text-[15px] font-semibold text-[#17263C] tabular-nums font-mono">
                  {po.poNumber}
                </p>
                <p className="text-[14px] text-[#596779]">
                  {po.vendorName} · {po.itemsSummary}
                </p>
              </div>
              <span className={`text-[13px] capitalize ${statusCls}`}>
                {po.status}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-[#596779]">
              <span className="font-semibold text-[#202B3A] tabular-nums">
                {formatCurrency(po.totalAmount, po.currency)}
              </span>
              {po.approvedBySummary && <span>Approval: {po.approvedBySummary}</span>}
              {po.issuedAt && (
                <span className="tabular-nums">Issued {formatShortDate(po.issuedAt)}</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function DocumentsTab({ detail }: { detail: ApiWorkflowDetail }) {
  const docs = detail.documents;

  if (docs.length === 0) {
    return (
      <p className="text-[15px] text-[#748194] py-2">
        No purchase orders, policy documents, or attachments are linked to this request yet.
      </p>
    );
  }

  return (
    <div className="divide-y divide-[#DCE2E9]">
      {docs.map((doc) => (
        <div
          key={doc.id}
          className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[14px]"
        >
          <div className="min-w-0">
            <p className="font-medium text-[#17263C]">
              {doc.code} — {doc.title}
            </p>
            <p className="text-[13px] text-[#596779] mt-0.5 truncate">
              {doc.subtitle}
            </p>
          </div>
          <span className="text-[13px] text-[#748194] tabular-nums whitespace-nowrap shrink-0">
            {formatShortDate(doc.issuedAt)}
          </span>
        </div>
      ))}
    </div>
  );
}
