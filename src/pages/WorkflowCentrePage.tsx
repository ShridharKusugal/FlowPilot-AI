import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  assignWorkflowTaskApi,
  decideWorkflowApprovalApi,
  executeWorkflowTaskApi,
  getApiErrorMessage,
  getWorkflowDetailApi,
  listWorkflowsApi,
  type ApiWorkflowDetail,
  type ApiWorkflowListParams,
  type ApiWorkflowSummary,
} from '../lib/apiClient.ts';
import { formatCurrency, ROLE_LABELS, type UserRole } from '../types/domain.ts';
import { EmptyState, fpUi, SkeletonRows } from '../components/ui/Primitives.tsx';
import {
  DIRECTORY_ASSIGNEES,
  formatDuration,
  formatShortDate,
  formatShortDateTime,
  getWorkflowStatusLabel,
  getWorkflowStatusTone,
} from '../components/workflow/workflowLayout.ts';
import { RequestLifecycleTracker } from '../components/workflow/RequestLifecycleTracker.tsx';
import {
  ActivityTimelineTab,
  ApprovalTrackingTab,
  DocumentsTab,
  PolicyChecksTab,
  PurchaseOrderTab,
  QuotationsTab,
  RequestDetailsTab,
} from '../components/workflow/WorkflowTabs.tsx';

type SectionKey =
  | 'details'
  | 'approvals'
  | 'policies'
  | 'quotations'
  | 'purchase_order'
  | 'documents'
  | 'activity';

function buildCurrentHeadline(status: string, currentStage: string): string {
  const stage = currentStage?.trim() || '';
  if (status === 'completed') return 'Completed';
  if (status === 'cancelled') return 'Cancelled';
  if (status === 'draft') {
    if (!stage) return 'Draft — Not Yet Submitted';
    return /^draft\b/i.test(stage) ? stage : `Draft — ${stage}`;
  }
  if (status === 'rejected') {
    if (!stage) return 'Rejected';
    return /^rejected\b/i.test(stage) ? stage : `Rejected — ${stage}`;
  }
  if (status === 'failed') {
    if (!stage) return 'Failed';
    return /^failed\b/i.test(stage) ? stage : `Failed — ${stage}`;
  }
  if (status === 'on_hold') {
    if (!stage) return 'On Hold';
    return /^on hold\b/i.test(stage) ? stage : `On Hold — ${stage}`;
  }
  if (status === 'submitted') {
    if (!stage) return 'Submitted';
    return /^submitted\b/i.test(stage) ? stage : `Submitted — ${stage}`;
  }
  if (status === 'awaiting_approval') {
    if (!stage) return 'Awaiting Approval';
    return /^awaiting\b/i.test(stage) ? stage : `Awaiting ${stage}`;
  }
  return stage || 'In Progress';
}

function CollapsibleSection({
  title,
  count,
  open,
  onToggle,
  children,
}: {
  title: string;
  count?: number;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="border-b border-[#DCE2E9] last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-6 py-4 text-left hover:bg-[#EDF1F5] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#344B68] "
      >
        <div className="flex items-center gap-2">
          <span className="text-[14px] font-medium text-[#202B3A]">
            {title}
          </span>
          {count !== undefined && (
            <span className="text-[13px] text-[#202B3A] tabular-nums">
              ({count})
            </span>
          )}
        </div>
        {open ? (
          <ChevronDown className="w-4 h-4 text-[#202B3A]" />
        ) : (
          <ChevronRight className="w-4 h-4 text-[#202B3A]" />
        )}
      </button>
      {open && (
        <div className="px-6 pb-5 pt-2 border-t border-[#DCE2E9]">
          {children}
        </div>
      )}
    </div>
  );
}

export function WorkflowCentrePage() {
  const { workflowId } = useParams();
  const navigate = useNavigate();
  const { profile, isDemoMode } = useAuth();
  const { notify } = useToast();

  // Backend data state
  const [allWorkflows, setAllWorkflows] = useState<ApiWorkflowSummary[]>([]);
  const [workflows, setWorkflows] = useState<ApiWorkflowSummary[]>([]);
  const [detail, setDetail] = useState<ApiWorkflowDetail | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  // Filters for request listing page
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterDepartment, setFilterDepartment] = useState('all');

  // Collapsed-by-default secondary sections on tracking page
  const [openSection, setOpenSection] = useState<SectionKey | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchQuery.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const queryParams = useMemo<ApiWorkflowListParams>(() => {
    const params: ApiWorkflowListParams = { sort: 'updated' };
    if (debouncedSearch) params.search = debouncedSearch;
    if (filterStatus !== 'all') params.status = filterStatus;
    if (filterDepartment !== 'all') params.department = filterDepartment;
    return params;
  }, [debouncedSearch, filterStatus, filterDepartment]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() || filterStatus !== 'all' || filterDepartment !== 'all'
  );

  const fetchDepartmentOptions = useCallback(async () => {
    try {
      const list = await listWorkflowsApi({ sort: 'updated' });
      setAllWorkflows(list);
    } catch {
      // Errors surface via the primary list load
    }
  }, []);

  const fetchFilteredList = useCallback(async (params: ApiWorkflowListParams) => {
    setLoadingList(true);
    setLoadError(null);
    try {
      const list = await listWorkflowsApi(params);
      setWorkflows(list);
    } catch (err) {
      setLoadError(getApiErrorMessage(err, 'Unable to load requests from the server.'));
    } finally {
      setLoadingList(false);
    }
  }, []);

  const fetchDetail = useCallback(async (id: string) => {
    setLoadingDetail(true);
    setLoadError(null);
    try {
      const data = await getWorkflowDetailApi(id);
      setDetail(data);
    } catch (err) {
      setLoadError(getApiErrorMessage(err, 'Could not load request tracking details.'));
      setDetail(null);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (workflowId) {
      setOpenSection(null);
      fetchDetail(workflowId);
    } else {
      setDetail(null);
      fetchDepartmentOptions();
      fetchFilteredList(queryParams);
    }
  }, [workflowId, queryParams, fetchDetail, fetchDepartmentOptions, fetchFilteredList]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      if (workflowId) {
        const updated = await getWorkflowDetailApi(workflowId);
        setDetail(updated);
      } else {
        await Promise.all([fetchDepartmentOptions(), fetchFilteredList(queryParams)]);
      }
      notify({
        title: 'Refreshed',
        description: 'Latest tracking updates loaded from server.',
        type: 'success',
      });
    } catch (err) {
      notify({ title: 'Refresh failed', description: getApiErrorMessage(err), type: 'error' });
    } finally {
      setRefreshing(false);
    }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setDebouncedSearch('');
    setFilterStatus('all');
    setFilterDepartment('all');
  };

  const handleApprove = async (
    taskId: string,
    decision: 'approved' | 'rejected' | 'clarification_requested',
    comment: string
  ) => {
    if (!detail) return;
    setBusyAction(true);
    try {
      const updated = await decideWorkflowApprovalApi(detail.workflow.id, taskId, {
        decision,
        comment: comment.trim(),
      });
      setDetail(updated);
      notify({
        title: `Decision recorded: ${decision.replace(/_/g, ' ')}`,
        description: 'Request tracking timeline updated.',
        type: decision === 'rejected' ? 'error' : 'success',
      });
    } catch (err) {
      notify({ title: 'Action failed', description: getApiErrorMessage(err), type: 'error' });
    } finally {
      setBusyAction(false);
    }
  };

  const handleExecute = async (taskId: string) => {
    if (!detail) return;
    setBusyAction(true);
    try {
      const updated = await executeWorkflowTaskApi(detail.workflow.id, taskId);
      setDetail(updated);
      notify({
        title: 'Stage completed',
        description: 'Request tracking timeline updated.',
        type: 'success',
      });
    } catch (err) {
      notify({ title: 'Action failed', description: getApiErrorMessage(err), type: 'error' });
    } finally {
      setBusyAction(false);
    }
  };

  const handleReassign = async (taskId: string, assigneeUid: string) => {
    if (!detail) return;
    const found = DIRECTORY_ASSIGNEES.find((a) => a.uid === assigneeUid);
    if (!found) return;
    setBusyAction(true);
    try {
      const updated = await assignWorkflowTaskApi(detail.workflow.id, taskId, {
        assigneeUid: found.uid,
        assigneeName: found.name.replace(/\s*\(.*\)$/, ''),
      });
      setDetail(updated);
      notify({
        title: 'Assignee updated',
        description: `Assigned to ${found.name}.`,
        type: 'success',
      });
    } catch (err) {
      notify({ title: 'Reassignment failed', description: getApiErrorMessage(err), type: 'error' });
    } finally {
      setBusyAction(false);
    }
  };

  const departments = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of allWorkflows) {
      map.set(w.departmentId, w.departmentName || w.departmentId);
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [allWorkflows]);

  const userRole = (profile?.role as UserRole | undefined) || null;

  // ═══════════════════════════════════════════════════════════════════════════
  // REQUEST TRACKING PAGE (/workflows/:workflowId) — Full-width Aligned Layout
  // ═══════════════════════════════════════════════════════════════════════════
  if (workflowId) {
    const wf = detail?.workflow || null;
    const req = detail?.request || null;
    const resp = detail?.responsibility || null;
    const statusTone = wf ? getWorkflowStatusTone(wf.status) : null;

    const responsibleLabel = resp?.responsiblePerson
      ? resp.responsibleRole
        ? `${resp.responsiblePerson} (${ROLE_LABELS[resp.responsibleRole as UserRole] || resp.responsibleRole.replace(/_/g, ' ')})`
        : resp.responsiblePerson
      : resp?.responsibleRole
        ? ROLE_LABELS[resp.responsibleRole as UserRole] || resp.responsibleRole.replace(/_/g, ' ')
        : null;

    const expectedDate = resp?.expectedCompletionAt || wf?.slaDeadline || null;
    const slaStatusText = resp?.isOverdue
      ? `Delayed by ${formatDuration(resp.overdueHours)}`
      : expectedDate && wf && wf.status !== 'completed' && wf.status !== 'cancelled'
        ? 'On track'
        : null;

    return (
      <div className="w-full space-y-6">
        {/* A. Top Navigation aligned flush with cards */}
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate('/workflows')}
            className="inline-flex items-center gap-1.5 h-9 text-[14px] font-medium text-[#202B3A] hover:text-[#17263C] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to requests
          </button>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing || loadingDetail}
            className={fpUi.btnSecondary}
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {loadingDetail && !detail ? (
          <div className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] p-6">
            <SkeletonRows rows={6} />
          </div>
        ) : loadError ? (
          <div className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] p-5 text-[14px] text-[#202B3A] flex items-center gap-3">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        ) : detail && wf && req && resp && statusTone ? (
          <>
            {isDemoMode && (
              <div className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-5 py-3 text-[13px] text-[#202B3A]">
                Viewing in read-only Demo Mode. Sign in with an authorised account to approve or complete stages.
              </div>
            )}

            {wf.inconsistencyWarning && (
              <div className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-5 py-3 text-[13px] text-[#202B3A]">
                {wf.inconsistencyWarning}
              </div>
            )}

            {/* B. Request Summary Card (Full container width) */}
            <header className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] p-5 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div className="min-w-0 space-y-1.5">
                  <p className="text-[14px] font-medium text-[#202B3A] tabular-nums font-mono">
                    {req.requestNumber} · {wf.workflowNumber}
                  </p>
                  <h1 className="text-[24px] sm:text-[28px] font-semibold tracking-[-0.02em] leading-[1.22] text-[#202B3A]">
                    {req.title}
                  </h1>
                </div>

                <span
                  className={`inline-flex items-center self-start text-[14px] font-semibold whitespace-nowrap shrink-0 pt-0.5 ${statusTone.text}`}
                >
                  {getWorkflowStatusLabel(wf.status)}
                </span>
              </div>

              <dl className="mt-5 pt-5 border-t border-[#DCE2E9] grid grid-cols-2 md:grid-cols-4 gap-x-8 gap-y-4">
                <div>
                  <dt className="text-[14px] font-medium text-[#202B3A]">
                    Requester
                  </dt>
                  <dd className="mt-1 text-[14px] font-medium text-[#202B3A]">
                    {req.requesterName}
                  </dd>
                </div>
                <div>
                  <dt className="text-[14px] font-medium text-[#202B3A]">
                    Department
                  </dt>
                  <dd className="mt-1 text-[14px] font-medium text-[#202B3A]">
                    {req.departmentName}
                  </dd>
                </div>
                <div>
                  <dt className="text-[14px] font-medium text-[#202B3A]">
                    Created date
                  </dt>
                  <dd className="mt-1 text-[14px] font-medium text-[#202B3A] tabular-nums">
                    {formatShortDate(req.createdAt)}
                  </dd>
                </div>
                {req.estimatedCost > 0 && (
                  <div>
                    <dt className="text-[14px] font-medium text-[#202B3A]">
                      Estimated amount
                    </dt>
                    <dd className="mt-1 text-[14px] font-semibold text-[#202B3A] tabular-nums">
                      {formatCurrency(req.estimatedCost, req.currency)}
                    </dd>
                  </div>
                )}
              </dl>
            </header>

            {/* C. Current Status Card (Same width, light latte status section) */}
            <section
              aria-label="Current request status"
              className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] overflow-hidden"
            >
              <div className="bg-[#FFFFFF] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <p className="text-[14px] font-medium text-[#202B3A]">
                    Current Status
                  </p>
                  <h2 className="text-[20px] sm:text-[22px] font-semibold tracking-[-0.015em] text-[#202B3A] leading-snug">
                    {buildCurrentHeadline(wf.status, wf.currentStage)}
                  </h2>
                  <p className="text-[14px] text-[#202B3A] leading-relaxed max-w-4xl">
                    {resp.statusSummary || resp.waitingReason}
                  </p>
                </div>
                {resp.isOverdue && (
                  <span className="text-[13px] font-medium text-[#202B3A] whitespace-nowrap shrink-0">
                    Overdue against SLA
                  </span>
                )}
              </div>

              <dl className="p-5 sm:p-6 border-t border-[#DCE2E9] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-4">
                <div>
                  <dt className="text-[14px] font-medium text-[#202B3A]">
                    Current stage
                  </dt>
                  <dd className="mt-1 text-[14px] font-medium text-[#202B3A]">
                    {wf.currentStage}
                  </dd>
                </div>

                {responsibleLabel && (
                  <div>
                    <dt className="text-[14px] font-medium text-[#202B3A]">
                      Responsible person
                    </dt>
                    <dd className="mt-1 text-[14px] font-medium text-[#202B3A]">
                      {responsibleLabel}
                    </dd>
                  </div>
                )}

                {resp.requiredAction && (
                  <div>
                    <dt className="text-[14px] font-medium text-[#202B3A]">
                      Pending action
                    </dt>
                    <dd className="mt-1 text-[14px] text-[#202B3A]">
                      {resp.requiredAction}
                    </dd>
                  </div>
                )}

                {expectedDate && wf.status !== 'completed' && wf.status !== 'cancelled' && (
                  <div>
                    <dt className="text-[14px] font-medium text-[#202B3A]">
                      Expected completion
                    </dt>
                    <dd className="mt-1 text-[14px] text-[#202B3A] tabular-nums">
                      {formatShortDateTime(expectedDate)}
                    </dd>
                  </div>
                )}

                <div>
                  <dt className="text-[14px] font-medium text-[#202B3A]">
                    Last update
                  </dt>
                  <dd className="mt-1 text-[14px] text-[#202B3A] tabular-nums">
                    {formatShortDateTime(wf.updatedAt)}
                  </dd>
                </div>

                {slaStatusText && (
                  <div>
                    <dt className="text-[14px] font-medium text-[#202B3A]">
                      SLA status
                    </dt>
                    <dd
                      className={`mt-1 text-[14px] font-medium ${
                        resp.isOverdue
                          ? 'text-[#202B3A]'
                          : 'text-[#202B3A]'
                      }`}
                    >
                      {slaStatusText}
                    </dd>
                  </div>
                )}
              </dl>
            </section>

            {/* D. Request Tracking Timeline (Full container width) */}
            <RequestLifecycleTracker
              detail={detail}
              userRole={userRole}
              isDemoMode={isDemoMode}
              busyAction={busyAction}
              onApprove={handleApprove}
              onExecute={handleExecute}
              onReassign={handleReassign}
            />

            {/* E. Additional Request Information (Clean collapsed-by-default accordion) */}
            <section
              aria-label="Additional request information"
              className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-[#DCE2E9]">
                <h2 className="text-[18px] font-semibold text-[#202B3A]">
                  Additional Request Information
                </h2>
              </div>

              <CollapsibleSection
                title="Request details"
                open={openSection === 'details'}
                onToggle={() => setOpenSection((s) => (s === 'details' ? null : 'details'))}
              >
                <RequestDetailsTab detail={detail} />
              </CollapsibleSection>

              <CollapsibleSection
                title="Approval history"
                count={detail.approvals.length}
                open={openSection === 'approvals'}
                onToggle={() => setOpenSection((s) => (s === 'approvals' ? null : 'approvals'))}
              >
                <ApprovalTrackingTab
                  detail={detail}
                  userRole={userRole}
                  isDemoMode={isDemoMode}
                  busyAction={busyAction}
                  onApprove={handleApprove}
                />
              </CollapsibleSection>

              <CollapsibleSection
                title="Policy checks"
                count={detail.policyEvaluations.length}
                open={openSection === 'policies'}
                onToggle={() => setOpenSection((s) => (s === 'policies' ? null : 'policies'))}
              >
                <PolicyChecksTab detail={detail} />
              </CollapsibleSection>

              <CollapsibleSection
                title="Vendor quotations"
                count={detail.quotations.length}
                open={openSection === 'quotations'}
                onToggle={() => setOpenSection((s) => (s === 'quotations' ? null : 'quotations'))}
              >
                <QuotationsTab detail={detail} />
              </CollapsibleSection>

              <CollapsibleSection
                title="Purchase order"
                count={detail.purchaseOrders.length}
                open={openSection === 'purchase_order'}
                onToggle={() =>
                  setOpenSection((s) => (s === 'purchase_order' ? null : 'purchase_order'))
                }
              >
                <PurchaseOrderTab detail={detail} />
              </CollapsibleSection>

              <CollapsibleSection
                title="Documents"
                count={detail.documents.length}
                open={openSection === 'documents'}
                onToggle={() => setOpenSection((s) => (s === 'documents' ? null : 'documents'))}
              >
                <DocumentsTab detail={detail} />
              </CollapsibleSection>

              <CollapsibleSection
                title="Activity history"
                count={detail.timeline.length}
                open={openSection === 'activity'}
                onToggle={() => setOpenSection((s) => (s === 'activity' ? null : 'activity'))}
              >
                <ActivityTimelineTab detail={detail} />
              </CollapsibleSection>
            </section>
          </>
        ) : null}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // MAIN WORKFLOW CENTRE PAGE (/workflows) — Full-width Order List
  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <div className="w-full space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-5 border-b border-[#DCE2E9]">
        <div className="min-w-0">
          <h1 className="text-[30px] sm:text-[32px] font-bold tracking-[-0.02em] leading-[1.2] text-[#202B3A]">
            Workflow Centre
          </h1>
          <p className="text-[14px] sm:text-[15px] text-[#202B3A] mt-1.5">
            Track every business request from submission to completion.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing || loadingList}
            className={fpUi.btnSecondary}
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => navigate('/requests')}
            className={fpUi.btnPrimary}
          >
            <Plus className="w-4 h-4" />
            New Request
          </button>
        </div>
      </header>

      {/* Search & Filters aligned flush with header & request list */}
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_200px_200px] gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#202B3A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by request title, ID, or requester..."
            aria-label="Search requests"
            className={`${fpUi.input} pl-10`}
          />
        </div>

        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          aria-label="Filter by status"
          className={fpUi.input}
        >
          <option value="all">All statuses</option>
          <option value="awaiting_approval">Awaiting Approval</option>
          <option value="active">In Progress</option>
          <option value="submitted">Submitted</option>
          <option value="on_hold">On Hold</option>
          <option value="draft">Draft</option>
          <option value="completed">Completed</option>
          <option value="rejected">Rejected / Failed</option>
          <option value="cancelled">Cancelled</option>
        </select>

        <select
          value={filterDepartment}
          onChange={(e) => setFilterDepartment(e.target.value)}
          aria-label="Filter by department"
          className={fpUi.input}
        >
          <option value="all">All departments</option>
          {departments.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </div>

      {/* Request List */}
      {loadError ? (
        <div className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] p-5 text-[14px] text-[#202B3A] flex items-center gap-3">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      ) : loadingList ? (
        <div className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] p-5">
          <SkeletonRows rows={6} />
        </div>
      ) : workflows.length === 0 ? (
        <EmptyState
          icon={<Search className="w-5 h-5" />}
          title={hasActiveFilters ? 'No matching requests' : 'No requests yet'}
          description={
            hasActiveFilters
              ? 'Try clearing your search or filter selections.'
              : 'Submit a new business request to begin tracking it here.'
          }
          action={
            hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className={fpUi.btnSecondary}
              >
                Clear filters
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/requests')}
                className={fpUi.btnPrimary}
              >
                <Plus className="w-4 h-4" />
                New Request
              </button>
            )
          }
        />
      ) : (
        <ul className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] divide-y divide-[#DCE2E9] overflow-hidden">
          {workflows.map((wf) => {
            const tone = getWorkflowStatusTone(wf.status);
            return (
              <li key={wf.id}>
                <button
                  type="button"
                  onClick={() => navigate(`/workflows/${wf.id}`)}
                  className="group w-full text-left px-5 sm:px-6 py-4 sm:py-5 hover:bg-[#EDF1F5] hover:border-[#C5CED9] transition-colors cursor-pointer focus-visible:outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#FFFFFF]"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-8">
                    {/* Left: Title + ID / Requester / Department */}
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-[15px] font-bold text-[#202B3A] group-hover:underline transition-colors leading-snug truncate">
                        {wf.name}
                      </p>
                      <p className="text-[13px] text-[#202B3A] truncate">
                        <span className="tabular-nums font-semibold font-mono text-[#202B3A]">
                          {wf.requestNumber}
                        </span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{wf.requesterName}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{wf.departmentName}</span>
                      </p>
                    </div>

                    {/* Right: Status + Progress + Last Updated + Chevron */}
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-8 gap-y-2 shrink-0">
                      <div className="min-w-[144px] text-[13px] font-semibold whitespace-nowrap">
                        <span className={tone.text}>{getWorkflowStatusLabel(wf.status)}</span>
                      </div>

                      <div className="min-w-[152px] space-y-1.5">
                        <div className="w-36 h-2.5 rounded-full bg-[#FFFFFF] border border-[#DCE2E9] overflow-hidden">
                          <div
                            className={`h-full ${tone.bar}`}
                            style={{ width: `${wf.progressPercent}%` }}
                          />
                        </div>
                        <p className="text-[14px] text-[#202B3A] tabular-nums whitespace-nowrap">
                          {wf.completedTasks}/{wf.totalTasks} stages ({wf.progressPercent}%)
                        </p>
                      </div>

                      <time
                        dateTime={wf.updatedAt}
                        className="text-[14px] text-[#202B3A] tabular-nums whitespace-nowrap md:w-[96px] md:text-right"
                      >
                        {formatShortDate(wf.updatedAt)}
                      </time>

                      <ChevronRight className="hidden sm:block w-4 h-4 text-[#202B3A] group-hover:underline transition-colors shrink-0" />
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
