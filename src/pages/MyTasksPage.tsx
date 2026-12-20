import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CheckSquare, Loader2, Play } from 'lucide-react';
import { useWorkspace } from '../context/DataContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { executeWorkflowTask } from '../lib/dataService.ts';
import { ROLE_LABELS, type WorkflowTask } from '../types/domain.ts';
import { EmptyState, PageHeader, StatusLabel } from '../components/ui/Primitives.tsx';

export function MyTasksPage() {
  const { data, refresh } = useWorkspace();
  const { profile, activeRole } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [filter, setFilter] = useState<'actionable' | 'all' | 'completed'>('actionable');
  const [busyId, setBusyId] = useState<string | null>(null);

  const visibleTasks = useMemo(() => {
    return data.workflowTasks.filter((t) => {
      if (activeRole !== 'administrator' && t.assignedRole !== activeRole && t.assigneeUid !== profile?.uid) {
        return false;
      }
      if (filter === 'actionable') return ['active', 'awaiting_approval', 'escalated', 'blocked'].includes(t.status);
      if (filter === 'completed') return t.status === 'completed';
      return true;
    });
  }, [data.workflowTasks, activeRole, profile?.uid, filter]);

  const runTask = async (task: WorkflowTask) => {
    if (!profile) return;
    const req = data.requests.find((r) => r.id === task.requestId);
    if (!req) return;
    setBusyId(task.id);
    try {
      const res = await executeWorkflowTask({
        task,
        request: req,
        department: data.departments.find((d) => d.id === req.departmentId),
        vendors: data.vendors,
        quotations: data.quotations,
        approvals: data.approvals,
        purchaseOrders: data.purchaseOrders,
        actor: profile,
      });
      notify({ title: res.createdPoNumber ? `PO ${res.createdPoNumber} issued` : 'Task completed', description: res.summary, type: 'success' });
      await refresh();
    } catch (err) {
      notify({ title: 'Could not execute task', description: err instanceof Error ? err.message : '', type: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="My Tasks"
        description={`Operational queue scoped to ${ROLE_LABELS[activeRole]}. Execute unlocked department tasks or jump straight into the workflow graph.`}
        actions={
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#FFFFFF]">
            {([['actionable', 'Actionable'], ['completed', 'Completed'], ['all', 'All']] as const).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                className={`px-3 py-1.5 text-[14px] font-medium rounded-md transition-colors ${
                  filter === k ? 'bg-[#FFFFFF] text-[#202B3A]' : 'text-[#202B3A]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      {visibleTasks.length === 0 ? (
        <EmptyState
          icon={<CheckSquare className="w-5 h-5" />}
          title="No tasks in this view"
          description="When upstream approvals or dependencies complete, assigned tasks will appear automatically."
        />
      ) : (
        <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DCE2E9] text-[13px] font-medium text-[#202B3A]">
                <th className="py-2.5 px-5">Task</th>
                <th className="py-2.5 px-3">Department</th>
                <th className="py-2.5 px-3">Role</th>
                <th className="py-2.5 px-3">SLA</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE2E9] text-[14px]">
              {visibleTasks.map((t) => (
                <tr key={t.id} className="hover:bg-[#EDF1F5]">
                  <td className="py-3 px-5">
                    <p className="font-medium text-[#202B3A]">{t.title}</p>
                    <p className="text-[13px] text-[#202B3A] line-clamp-1">{t.description}</p>
                  </td>
                  <td className="py-3 px-3 font-mono text-[#202B3A]">{t.departmentId}</td>
                  <td className="py-3 px-3 text-[#202B3A] whitespace-nowrap">{ROLE_LABELS[t.assignedRole] || t.assignedRole}</td>
                  <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                    {t.expectedHours}h{t.actualHours ? ` / ${t.actualHours}h` : ''}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <StatusLabel status={t.status} />
                  </td>
                  <td className="py-3 px-5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      {t.taskType !== 'human_approval' && t.status === 'active' && (
                        <button
                          onClick={() => runTask(t)}
                          disabled={busyId === t.id}
                          className="inline-flex items-center gap-1 rounded-md bg-[#344B68] border border-[#344B68] px-2.5 py-1 text-[13px] font-semibold text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C]"
                        >
                          {busyId === t.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                          Execute
                        </button>
                      )}
                      <button
                        onClick={() => navigate(`/workflows/${t.workflowId}`)}
                        className="inline-flex items-center gap-1 text-[#202B3A] font-medium hover:underline"
                      >
                        Open <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
