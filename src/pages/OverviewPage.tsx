import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Cell,
} from 'recharts';
import { ArrowRight, Cpu, FilePlus2, RefreshCw } from 'lucide-react';
import { useWorkspace } from '../context/DataContext.tsx';
import {
  listRequestsApi,
  listWorkflowsApi,
  type ApiWorkflowSummary,
} from '../lib/apiClient.ts';
import { formatCurrency } from '../types/domain.ts';
import {
  EmptyState,
  PageHeader,
  PriorityText,
  SkeletonRows,
  StatusLabel,
} from '../components/ui/Primitives.tsx';

type ApiRequestRow = Awaited<ReturnType<typeof listRequestsApi>>[number];

export function OverviewPage() {
  const { data, refresh } = useWorkspace();
  const navigate = useNavigate();

  const [apiWorkflows, setApiWorkflows] = useState<ApiWorkflowSummary[]>([]);
  const [apiRequests, setApiRequests] = useState<ApiRequestRow[]>([]);
  const [loadingApi, setLoadingApi] = useState(true);

  const loadLiveRecords = useCallback(async () => {
    setLoadingApi(true);
    try {
      const [wfs, reqs] = await Promise.all([listWorkflowsApi(), listRequestsApi()]);
      setApiWorkflows(wfs);
      setApiRequests(reqs);
    } catch {
      // Fall back gracefully to workspace snapshot if unavailable
    } finally {
      setLoadingApi(false);
    }
  }, []);

  useEffect(() => {
    loadLiveRecords();
  }, [loadLiveRecords]);

  const handleRefreshAll = async () => {
    await Promise.all([refresh(), loadLiveRecords()]);
  };

  // Prefer live backend SQLite records for accuracy across all login methods
  const workflows = apiWorkflows.length > 0 ? apiWorkflows : [];
  const requests = apiRequests.length > 0 ? apiRequests : data.requests;

  const metrics = useMemo(() => {
    const totalRequests = requests.length;
    const activeWorkflows =
      workflows.length > 0
        ? workflows.filter((w) => ['active', 'awaiting_approval'].includes(w.status)).length
        : data.workflows.filter((w) => ['active', 'awaiting_approval', 'escalated'].includes(w.status)).length;
    const pendingApprovals =
      workflows.length > 0
        ? workflows.reduce((sum, w) => sum + w.awaitingApprovalTasks, 0)
        : data.approvals.filter((a) => a.status === 'pending').length;
    const completedWorkflows =
      workflows.length > 0
        ? workflows.filter((w) => w.status === 'completed').length
        : data.workflows.filter((w) => w.status === 'completed').length;
    const overdueTasks = data.workflowTasks.filter(
      (t) =>
        (typeof t.actualHours === 'number' && t.actualHours > t.expectedHours) ||
        t.status === 'escalated'
    ).length;
    const attentionRequired =
      workflows.length > 0
        ? workflows.filter((w) => w.status === 'rejected' || w.status === 'failed' || w.status === 'awaiting_approval').length
        : data.requests.filter((r) => ['rejected', 'blocked', 'escalated'].includes(r.status)).length;

    const totalValue = requests.reduce((sum, r) => sum + Number(r.estimatedCost || 0), 0);
    const completionRate =
      (workflows.length || data.workflows.length) > 0
        ? Math.round((completedWorkflows / (workflows.length || data.workflows.length)) * 100)
        : 0;

    return {
      totalRequests,
      activeWorkflows,
      pendingApprovals,
      completedWorkflows,
      overdueTasks,
      attentionRequired,
      totalValue,
      completionRate,
    };
  }, [requests, workflows, data]);

  const statusChartData = useMemo(() => {
    const source = workflows.length > 0 ? workflows : data.workflows;
    const counts = {
      Completed: 0,
      'In Progress': 0,
      'Awaiting Approval': 0,
      Rejected: 0,
    };
    for (const w of source) {
      if (w.status === 'completed') counts.Completed += 1;
      else if (w.status === 'active') counts['In Progress'] += 1;
      else if (w.status === 'awaiting_approval') counts['Awaiting Approval'] += 1;
      else if (w.status === 'rejected' || w.status === 'failed' || w.status === 'blocked' || w.status === 'escalated') {
        counts.Rejected += 1;
      }
    }
    return [
      { name: 'Completed', value: counts.Completed, color: '#1E6B45' },
      { name: 'In Progress', value: counts['In Progress'], color: '#344B68' },
      { name: 'Awaiting Gate', value: counts['Awaiting Approval'], color: '#946200' },
      { name: 'Blocked / Rejected', value: counts.Rejected, color: '#9B2C2C' },
    ];
  }, [workflows, data.workflows]);

  const deptChartData = useMemo(() => {
    const deptIds = new Map<string, string>();
    for (const d of data.departments) deptIds.set(d.id, d.code || d.id);
    for (const r of requests) if (!deptIds.has(r.departmentId)) deptIds.set(r.departmentId, r.departmentId);

    return [...deptIds.entries()].map(([id, code]) => {
      const deptReqs = requests.filter((r) => r.departmentId === id);
      const completed = deptReqs.filter((r) => r.status === 'completed').length;
      const open = deptReqs.filter((r) => r.status !== 'completed' && r.status !== 'rejected').length;
      return { dept: code, Completed: completed, Active: open };
    });
  }, [data.departments, requests]);

  const activeApprovalWorkflows = useMemo(() => {
    if (workflows.length > 0) {
      return workflows.filter((w) => w.status === 'awaiting_approval').slice(0, 5);
    }
    return [];
  }, [workflows]);

  const isEmpty = !loadingApi && requests.length === 0 && workflows.length === 0;

  return (
    <div>
      <PageHeader
        title="Overview"
        description="Operational summary derived from live persisted requests, multi-department workflows, approvals, and execution records."
        actions={
          <>
            <button
              type="button"
              onClick={handleRefreshAll}
              disabled={loadingApi}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE2E9] bg-[#FFFFFF] px-3.5 py-2 text-[15px] font-medium text-[#202B3A] hover:bg-[#EDF1F5] transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loadingApi ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => navigate('/requests')}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#344B68] border border-[#344B68] px-4 py-2 text-[15px] font-medium text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C] transition-colors cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              New Request
            </button>
          </>
        }
      />

      {isEmpty ? (
        <EmptyState
          icon={<FilePlus2 className="w-5 h-5" />}
          title="No operational records yet"
          description="Submit your first business request to generate a policy-checked multi-department workflow and populate executive analytics."
          action={
            <button
              type="button"
              onClick={() => navigate('/requests')}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#344B68] border border-[#344B68] px-4 py-2.5 text-[14px] font-semibold text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C] transition-colors cursor-pointer"
            >
              Submit a Request
            </button>
          }
        />
      ) : (
        <div className="space-y-6">
          {/* A. Summary Metrics — single clean 6-cell hairline strip */}
          <section
            aria-label="Operational summary metrics"
            className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 border border-[#DCE2E9] rounded-lg bg-[#FFFFFF] divide-x divide-y xl:divide-y-0 divide-[#DCE2E9] overflow-hidden"
          >
            {[
              { label: 'Total requests', value: metrics.totalRequests, sub: formatCurrency(metrics.totalValue, 'INR') },
              { label: 'Active workflows', value: metrics.activeWorkflows, sub: 'Running across teams' },
              { label: 'Pending approvals', value: metrics.pendingApprovals, sub: 'Awaiting sign-off' },
              { label: 'Completed', value: metrics.completedWorkflows, sub: `${metrics.completionRate}% completion rate` },
              { label: 'Overdue tasks', value: metrics.overdueTasks, sub: 'Exceeds SLA target' },
              { label: 'Needs attention', value: metrics.attentionRequired, sub: 'Gates or rejections' },
            ].map((item) => (
              <div key={item.label} className="p-5">
                <p className="text-[14px] font-medium text-[#202B3A]">
                  {item.label}
                </p>
                <p className="text-[28px] font-semibold tracking-[-0.02em] leading-none text-[#202B3A] mt-2.5 tabular-nums">
                  {item.value}
                </p>
                <p className="text-[14px] text-[#202B3A] mt-2 tabular-nums truncate">
                  {item.sub}
                </p>
              </div>
            ))}
          </section>

          {/* B. Operational Analytics Row */}
          <section className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] p-6">
              <div className="flex items-center justify-between gap-3 mb-5">
                <div>
                  <h2 className="text-[17px] font-semibold text-[#202B3A]">
                    Workflow Status Distribution
                  </h2>
                  <p className="text-[13px] text-[#202B3A] mt-0.5">
                    Current state across persisted workflows
                  </p>
                </div>
                <span className="text-[13px] font-mono tabular-nums text-[#202B3A]">
                  {workflows.length || data.workflows.length} total
                </span>
              </div>
              <div className="h-[248px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={statusChartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#DCE2E9" />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 12, fill: '#596779' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 12, fill: '#596779' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: '#EDF1F5' }}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #DCE2E9',
                        borderRadius: '8px',
                        color: '#202B3A',
                        fontSize: '13px',
                        boxShadow: '0 4px 12px rgba(17, 28, 45, 0.08)',
                      }}
                      itemStyle={{ color: '#202B3A' }}
                      labelStyle={{ color: '#17263C', fontWeight: 600 }}
                    />
                    <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={42}>
                      {statusChartData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] p-6">
              <div className="flex items-center justify-between gap-3 mb-5">
                <div>
                  <h2 className="text-[17px] font-semibold text-[#202B3A]">
                    Department Volume
                  </h2>
                  <p className="text-[13px] text-[#202B3A] mt-0.5">
                    Completed vs active requests by unit
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/departments')}
                  className="text-[13px] font-medium text-[#202B3A] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  Departments <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="h-[248px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={deptChartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#DCE2E9" />
                    <XAxis
                      dataKey="dept"
                      tick={{ fontSize: 12, fill: '#596779' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 12, fill: '#596779' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: '#EDF1F5' }}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #DCE2E9',
                        borderRadius: '8px',
                        color: '#202B3A',
                        fontSize: '13px',
                        boxShadow: '0 4px 12px rgba(17, 28, 45, 0.08)',
                      }}
                      itemStyle={{ color: '#202B3A' }}
                      labelStyle={{ color: '#17263C', fontWeight: 600 }}
                    />
                    <Bar dataKey="Completed" stackId="a" fill="#17263C" maxBarSize={38} />
                    <Bar dataKey="Active" stackId="a" fill="#526780" maxBarSize={38} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          {/* C. Pending Approvals + D. AI Operational Intelligence */}
          <section className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] overflow-hidden">
              <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCE2E9]">
                <h2 className="text-[17px] font-semibold text-[#202B3A]">
                  Workflows Awaiting Approval
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/workflows')}
                  className="text-[13px] font-medium text-[#202B3A] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  Open Workflow Centre <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {activeApprovalWorkflows.length === 0 ? (
                <p className="text-[14px] text-[#202B3A] px-6 py-10 text-center">
                  All approval gates are currently clear.
                </p>
              ) : (
                <div className="divide-y divide-[#DCE2E9]">
                  {activeApprovalWorkflows.map((wf) => (
                    <button
                      key={wf.id}
                      type="button"
                      onClick={() => navigate(`/workflows/${wf.id}`)}
                      className="w-full px-6 py-4 text-left hover:bg-[#EDF1F5] transition-colors flex items-center justify-between gap-4 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold text-[#202B3A] truncate">
                          {wf.name}
                        </p>
                        <p className="text-[14px] text-[#202B3A] mt-0.5">
                          <span className="font-mono">{wf.workflowNumber}</span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{wf.currentStage}</span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{wf.completedTasks}/{wf.totalTasks} stages</span>
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-[14px] font-mono tabular-nums font-semibold text-[#202B3A]">
                          {formatCurrency(wf.estimatedCost, wf.currency)}
                        </p>
                        <StatusLabel status={wf.status} />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] overflow-hidden flex flex-col">
              <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCE2E9]">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-[#202B3A]" />
                  <h2 className="text-[17px] font-semibold text-[#202B3A]">
                    AI Operational Intelligence
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/ai-intelligence')}
                  className="text-[13px] font-medium text-[#202B3A] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  Inspect <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {data.bottlenecks.length === 0 ? (
                <div className="p-6 text-[15px] text-[#202B3A] flex-1 flex flex-col justify-center">
                  <p>No active SLA bottlenecks detected across recorded history.</p>
                  <button
                    type="button"
                    onClick={() => navigate('/ai-intelligence')}
                    className="mt-3 text-left text-[13px] font-medium text-[#202B3A] hover:underline cursor-pointer"
                  >
                    Review 7-stage AI & policy audit pipeline →
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#DCE2E9] flex-1">
                  {data.bottlenecks.slice(0, 4).map((b) => (
                    <div key={b.id} className="px-6 py-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[14px] font-medium text-[#202B3A] truncate">
                          {b.taskTitle}
                        </p>
                        <span className="text-[13px] font-mono tabular-nums font-semibold text-[#202B3A] shrink-0">
                          +{b.delayHours}h
                        </span>
                      </div>
                      <p className="text-[14px] text-[#202B3A] mt-1">
                        {b.departmentId} · Expected {b.expectedHours}h, actual {b.actualHours}h
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Latest Business Requests Table */}
          <section className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCE2E9]">
              <h2 className="text-[17px] font-semibold text-[#202B3A]">
                Latest Business Requests
              </h2>
              <button
                type="button"
                onClick={() => navigate('/requests')}
                className="text-[13px] font-medium text-[#202B3A] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                All requests <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {loadingApi && requests.length === 0 ? (
              <SkeletonRows rows={5} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[700px]">
                  <thead>
                    <tr className="border-b border-[#DCE2E9] bg-[#FFFFFF] text-[14px] font-medium text-[#202B3A]">
                      <th className="py-3 px-6">Request ID</th>
                      <th className="py-3 px-4">Title</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Priority</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-6 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE2E9] text-[15px]">
                    {requests.slice(0, 8).map((r) => (
                      <tr
                        key={r.id}
                        onClick={() => navigate(r.workflowId ? `/workflows/${r.workflowId}` : '/requests')}
                        className="hover:bg-[#EDF1F5] transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-6 font-mono text-[13px] text-[#202B3A] whitespace-nowrap">
                          {r.requestNumber}
                        </td>
                        <td className="py-3.5 px-4 font-medium text-[#202B3A] max-w-[320px] truncate">
                          {r.title}
                        </td>
                        <td className="py-3.5 px-4 text-[#202B3A] whitespace-nowrap">
                          {r.departmentName || r.departmentId}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <PriorityText priority={r.priority} />
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusLabel status={r.status} />
                        </td>
                        <td className="py-3.5 px-6 text-right font-mono tabular-nums font-medium text-[#202B3A] whitespace-nowrap">
                          {formatCurrency(r.estimatedCost, r.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
