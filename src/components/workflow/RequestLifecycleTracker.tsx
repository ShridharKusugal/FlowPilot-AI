import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  Clock,
  Loader2,
  MessageSquare,
  Play,
  SkipForward,
  X,
} from 'lucide-react';
import type { ApiWorkflowDetail, ApiWorkflowTask } from '../../lib/apiClient.ts';
import { ROLE_LABELS, type UserRole } from '../../types/domain.ts';
import {
  computeOverdueInfo,
  DIRECTORY_ASSIGNEES,
  formatDuration,
  formatShortDateTime,
  getStageStatusStyle,
} from './workflowLayout.ts';

interface RequestLifecycleTrackerProps {
  detail: ApiWorkflowDetail;
  userRole: UserRole | null;
  isDemoMode: boolean;
  busyAction: boolean;
  onApprove: (
    taskId: string,
    decision: 'approved' | 'rejected' | 'clarification_requested',
    comment: string
  ) => Promise<void>;
  onExecute: (taskId: string) => Promise<void>;
  onReassign: (taskId: string, assigneeUid: string) => Promise<void>;
}

function segmentLineClass(fromStatus: string, toStatus: string): string {
  if (toStatus === 'rejected' || toStatus === 'failed' || toStatus === 'cancelled') {
    return 'bg-[#EBCACA]';
  }
  if (fromStatus === 'completed') {
    return 'bg-[#1E6B45]';
  }
  if (toStatus === 'active' || toStatus === 'awaiting_approval') {
    return 'bg-[#344B68]';
  }
  return 'bg-[#DCE2E9]';
}

function TimelineNode({ status }: { status: string }) {
  if (status === 'completed') {
    return (
      <span
        aria-hidden="true"
        className="w-[26px] h-[26px] rounded-full bg-[#1E6B45] text-[#FFFFFF] flex items-center justify-center shrink-0"
      >
        <Check className="w-4 h-4 stroke-[2.5]" />
      </span>
    );
  }
  if (status === 'awaiting_approval') {
    return (
      <span
        aria-hidden="true"
        className="w-[26px] h-[26px] rounded-full bg-[#FBF6EC] border-2 border-[#946200] text-[#946200] ring-4 ring-[#FBF6EC] flex items-center justify-center shrink-0"
      >
        <Clock className="w-3.5 h-3.5 stroke-[2.25]" />
      </span>
    );
  }
  if (status === 'active') {
    return (
      <span
        aria-hidden="true"
        className="w-[26px] h-[26px] rounded-full bg-[#FFFFFF] border-2 border-[#344B68] ring-4 ring-[#E5EAF0] flex items-center justify-center shrink-0"
      >
        <span className="w-2.5 h-2.5 rounded-full bg-[#344B68]" />
      </span>
    );
  }
  if (status === 'rejected' || status === 'failed' || status === 'cancelled') {
    return (
      <span
        aria-hidden="true"
        className="w-[26px] h-[26px] rounded-full bg-[#9B2C2C] text-[#FFFFFF] flex items-center justify-center shrink-0"
      >
        <X className="w-3.5 h-3.5 stroke-[2.5]" />
      </span>
    );
  }
  if (status === 'skipped') {
    return (
      <span
        aria-hidden="true"
        className="w-[26px] h-[26px] rounded-full bg-[#F3F5F8] border border-dashed border-[#9BA8B8] text-[#748194] flex items-center justify-center shrink-0"
      >
        <SkipForward className="w-3 h-3" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="w-[20px] h-[20px] my-[3px] rounded-full bg-[#FFFFFF] border-2 border-[#C5CED9] shrink-0"
    />
  );
}

export function RequestLifecycleTracker({
  detail,
  userRole,
  isDemoMode,
  busyAction,
  onApprove,
  onExecute,
  onReassign,
}: RequestLifecycleTrackerProps) {
  const ordered = useMemo(
    () => [...detail.tasks].sort((a, b) => a.order - b.order),
    [detail.tasks]
  );

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [commentsByTask, setCommentsByTask] = useState<Record<string, string>>({});
  const [lastWorkflowId, setLastWorkflowId] = useState(detail.workflow.id);

  if (lastWorkflowId !== detail.workflow.id) {
    setLastWorkflowId(detail.workflow.id);
    setExpandedId(null);
    setCommentsByTask({});
  }

  const canReassign = Boolean(
    userRole && !isDemoMode && ['administrator', 'director', 'department_manager'].includes(userRole)
  );

  const taskByKey = useMemo(() => new Map(ordered.map((t) => [t.key, t])), [ordered]);

  const parallelTaskIds = useMemo(() => {
    const ids = new Set<string>();
    const activeParallel = detail.responsibility?.parallelStages || [];
    if (activeParallel.length > 1) {
      for (const ps of activeParallel) ids.add(ps.id);
    }
    const byDepSig = new Map<string, string[]>();
    for (const t of ordered) {
      if (t.dependencies.length > 0) {
        const sig = [...t.dependencies].sort().join('|');
        const arr = byDepSig.get(sig) || [];
        arr.push(t.id);
        byDepSig.set(sig, arr);
      }
    }
    for (const group of byDepSig.values()) {
      if (group.length > 1) {
        for (const id of group) ids.add(id);
      }
    }
    return ids;
  }, [ordered, detail.responsibility]);

  const prog = detail.progress;
  const barColor = prog.failedStages > 0 ? 'bg-[#9B2C2C]' : 'bg-[#344B68]';

  const getExecuteLabel = (task: ApiWorkflowTask) => {
    if (task.key === 'generate_po') return 'Generate Purchase Order';
    if (task.key === 'vendor_verification_quotes') return 'Complete Vendor Verification';
    if (task.key === 'purchase_execution') return 'Mark Fulfilment Complete';
    return 'Complete Stage';
  };

  return (
    <section
      aria-label="Request tracking timeline"
      className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3">
        <h2 className="text-[20px] font-semibold text-[#17263C]">
          Request Tracking Timeline
        </h2>
        <p className="text-[14px] font-medium text-[#596779] tabular-nums">
          {prog.completedStages} of {prog.totalStages} completed ({prog.progressPercent}%)
        </p>
      </div>

      <div
        className="h-2 rounded-full bg-[#E5EAF0] overflow-hidden mb-6"
        role="progressbar"
        aria-valuenow={prog.progressPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Request tracking progress"
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${prog.progressPercent}%` }}
        />
      </div>

      {ordered.length === 0 ? (
        <p className="text-[15px] text-[#748194] py-2">
          No tracking stages have been generated for this request yet.
        </p>
      ) : (
        <ol className="relative">
          {ordered.map((task, idx) => {
            const prevTask = idx > 0 ? ordered[idx - 1] : null;
            const nextTask = idx < ordered.length - 1 ? ordered[idx + 1] : null;
            const style = getStageStatusStyle(task.status);
            const isExpanded = expandedId === task.id;
            const isCurrent = task.status === 'active' || task.status === 'awaiting_approval';
            const isFailed =
              task.status === 'rejected' ||
              task.status === 'failed' ||
              task.status === 'cancelled';
            const isSkipped = task.status === 'skipped';
            const isUpcoming = task.status === 'pending';
            const isParallel = parallelTaskIds.has(task.id);

            const roleLabel = ROLE_LABELS[task.assignedRole] || task.assignedRole.replace(/_/g, ' ');
            const overdue = computeOverdueInfo(
              task.status,
              task.expectedCompletionAt || task.slaDeadline
            );

            const linkedApproval = detail.approvals.find((a) => a.taskId === task.id) || null;
            const depStages = task.dependencies
              .map((k) => taskByKey.get(k))
              .filter(Boolean) as ApiWorkflowTask[];

            const canApprove = Boolean(
              userRole &&
                !isDemoMode &&
                task.taskType === 'human_approval' &&
                task.status === 'awaiting_approval' &&
                (userRole === 'administrator' || userRole === task.assignedRole)
            );
            const canExecute = Boolean(
              userRole &&
                !isDemoMode &&
                task.taskType !== 'human_approval' &&
                task.status === 'active' &&
                (userRole === 'administrator' || userRole === task.assignedRole)
            );

            const commentVal = commentsByTask[task.id] || '';
            const setCommentVal = (v: string) =>
              setCommentsByTask((prev) => ({ ...prev, [task.id]: v }));

            const displayTimestamp = isUpcoming
              ? null
              : task.status === 'completed' || isFailed || isSkipped
                ? task.actualCompletionAt || task.startedAt
                : task.startedAt;

            let summaryText = '';
            if (task.status === 'completed') {
              summaryText =
                task.executionResult ||
                linkedApproval?.decisionComment ||
                `Completed by ${task.assigneeName}.`;
            } else if (task.status === 'awaiting_approval') {
              summaryText = `Awaiting approval from ${task.assigneeName} (${task.departmentName}).`;
            } else if (task.status === 'active') {
              summaryText = `Currently being handled by ${task.assigneeName} (${task.departmentName}).`;
            } else if (isFailed) {
              summaryText =
                task.executionResult ||
                linkedApproval?.decisionComment ||
                `${style.label} at this stage.`;
            } else if (isSkipped) {
              summaryText = task.executionResult || 'Skipped based on workflow rules.';
            } else if (isUpcoming && depStages.length > 0) {
              summaryText = `Waiting for ${depStages.map((d) => d.title).join(', ')}.`;
            }

            const titleClass = isUpcoming
              ? 'text-[15px] font-medium text-[#748194]'
              : isCurrent
                ? 'text-[16px] font-semibold text-[#17263C]'
                : isFailed
                  ? 'text-[15px] font-semibold text-[#9B2C2C]'
                  : 'text-[15px] font-semibold text-[#202B3A]';

            return (
              <li key={task.id} className="grid grid-cols-[28px_minmax(0,1fr)] gap-4">
                <div className="flex flex-col items-center">
                  <div
                    className={`w-[2px] h-1 ${
                      prevTask ? segmentLineClass(prevTask.status, task.status) : 'bg-transparent'
                    }`}
                  />
                  <TimelineNode status={task.status} />
                  {nextTask && (
                    <div
                      className={`w-[2px] flex-1 min-h-[28px] ${segmentLineClass(
                        task.status,
                        nextTask.status
                      )}`}
                    />
                  )}
                </div>

                <div className={nextTask ? 'pb-6' : 'pb-0'}>
                  <button
                    type="button"
                    onClick={() => setExpandedId((prev) => (prev === task.id ? null : task.id))}
                    aria-expanded={isExpanded}
                    className="group w-full text-left rounded-md -mx-2 px-2 py-1 hover:bg-[#EDF1F5] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#344B68]"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 sm:gap-6">
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
                        <span className={titleClass}>{task.title}</span>
                        {isCurrent && (
                          <span className={`text-[13px] font-semibold ${style.text}`}>
                            · {style.label}
                          </span>
                        )}
                        {isSkipped && (
                          <span className="text-[13px] text-[#748194]">
                            · Skipped
                          </span>
                        )}
                        {isParallel && (
                          <span className="text-[13px] text-[#526780]">
                            · Parallel stage
                          </span>
                        )}
                        {overdue.isOverdue && (
                          <span className="text-[13px] font-medium text-[#9B2C2C]">
                            · Delayed by {formatDuration(overdue.overdueHours)}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {displayTimestamp && (
                          <time
                            dateTime={displayTimestamp}
                            className="text-[13px] text-[#748194] tabular-nums whitespace-nowrap"
                          >
                            {formatShortDateTime(displayTimestamp)}
                          </time>
                        )}
                        <ChevronDown
                          className={`w-4 h-4 text-[#748194] transition-transform duration-150 ${
                            isExpanded ? 'rotate-180' : ''
                          }`}
                        />
                      </div>
                    </div>

                    {summaryText && (
                      <p
                        className={`mt-1 text-[14px] leading-relaxed ${
                          isFailed
                            ? 'text-[#9B2C2C]'
                            : isUpcoming
                              ? 'text-[#748194]'
                              : 'text-[#596779]'
                        }`}
                      >
                        {summaryText}
                      </p>
                    )}

                    {!isUpcoming && (
                      <p className="mt-1 text-[13px] text-[#748194]">
                        {task.departmentName} · {task.assigneeName} ({roleLabel})
                      </p>
                    )}
                  </button>

                  {canApprove && (
                    <div className="mt-3 pt-3 border-t border-[#DCE2E9] space-y-2.5 max-w-2xl">
                      <textarea
                        rows={2}
                        value={commentVal}
                        onChange={(e) => setCommentVal(e.target.value)}
                        placeholder="Add decision notes (required when rejecting or requesting info)..."
                        className="w-full rounded-md border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[14px] text-[#202B3A] placeholder:text-[#748194] focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] resize-none"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => onApprove(task.id, 'approved', commentVal)}
                          className="inline-flex items-center gap-1.5 h-9 rounded-md bg-[#344B68] px-4 text-[14px] font-semibold text-[#FFFFFF] hover:bg-[#17263C] transition-colors cursor-pointer"
                        >
                          {busyAction ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => onApprove(task.id, 'clarification_requested', commentVal)}
                          className="inline-flex items-center gap-1.5 h-9 rounded-md border border-[#DCE2E9] bg-[#FFFFFF] px-3.5 text-[14px] font-medium text-[#202B3A] hover:bg-[#EDF1F5] transition-colors cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-[#526780]" />
                          Request Info
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => onApprove(task.id, 'rejected', commentVal)}
                          className="inline-flex items-center gap-1.5 h-9 rounded-md border border-[#EBCACA] bg-[#FDF2F2] px-3.5 text-[14px] font-medium text-[#9B2C2C] hover:bg-[#F9E3E3] transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      </div>
                    </div>
                  )}

                  {canExecute && (
                    <div className="mt-3">
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => onExecute(task.id)}
                        className="inline-flex items-center gap-1.5 h-9 rounded-md bg-[#344B68] px-4 text-[14px] font-semibold text-[#FFFFFF] hover:bg-[#17263C] transition-colors cursor-pointer"
                      >
                        {busyAction ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        {getExecuteLabel(task)}
                      </button>
                    </div>
                  )}

                  {isExpanded && (
                    <div className="mt-3 pt-3 border-t border-[#DCE2E9] space-y-3 text-[14px]">
                      {task.description && (
                        <p className="text-[#596779] leading-relaxed max-w-3xl">
                          {task.description}
                        </p>
                      )}

                      <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-2.5">
                        <div>
                          <dt className="text-[13px] text-[#748194]">Assigned Owner</dt>
                          <dd className="mt-0.5 text-[#202B3A] font-medium">
                            {canReassign ? (
                              <select
                                value={task.assigneeUid || ''}
                                disabled={busyAction}
                                onChange={(e) => {
                                  if (e.target.value) onReassign(task.id, e.target.value);
                                }}
                                aria-label={`Reassign ${task.title}`}
                                className="w-full max-w-[220px] rounded-md border border-[#DCE2E9] bg-[#FFFFFF] px-2.5 py-1.5 text-[13px] text-[#202B3A] focus:outline-none focus:border-[#344B68]"
                              >
                                <option value="">{task.assigneeName}</option>
                                {DIRECTORY_ASSIGNEES.map((a) => (
                                  <option key={a.uid} value={a.uid}>
                                    {a.name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              `${task.assigneeName} (${roleLabel})`
                            )}
                          </dd>
                        </div>

                        {task.startedAt && (
                          <div>
                            <dt className="text-[13px] text-[#748194]">Started</dt>
                            <dd className="mt-0.5 text-[#202B3A] tabular-nums">
                              {formatShortDateTime(task.startedAt)}
                            </dd>
                          </div>
                        )}

                        {(task.actualCompletionAt || task.expectedCompletionAt) && (
                          <div>
                            <dt className="text-[13px] text-[#748194]">
                              {task.actualCompletionAt ? 'Completed' : 'Expected completion'}
                            </dt>
                            <dd className="mt-0.5 text-[#202B3A] tabular-nums">
                              {formatShortDateTime(
                                task.actualCompletionAt || task.expectedCompletionAt
                              )}
                            </dd>
                          </div>
                        )}

                        {(task.expectedHours > 0 || task.actualHours !== null) && (
                          <div>
                            <dt className="text-[13px] text-[#748194]">SLA / Duration</dt>
                            <dd className="mt-0.5 text-[#202B3A] tabular-nums">
                              {task.expectedHours > 0
                                ? `${formatDuration(task.expectedHours)} target`
                                : ''}
                              {task.expectedHours > 0 && task.actualHours !== null ? ' · ' : ''}
                              {task.actualHours !== null
                                ? `${formatDuration(task.actualHours)} actual`
                                : ''}
                            </dd>
                          </div>
                        )}
                      </dl>

                      {depStages.length > 0 && (
                        <p className="text-[#596779]">
                          <span className="font-medium text-[#202B3A]">Depends on: </span>
                          {depStages.map((d) => d.title).join(', ')}
                        </p>
                      )}

                      {task.policyRefs.length > 0 && (
                        <p className="text-[13px] text-[#596779]">
                          Policy references:{' '}
                          <span className="text-[#202B3A] font-mono">
                            {task.policyRefs.join(', ')}
                          </span>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
