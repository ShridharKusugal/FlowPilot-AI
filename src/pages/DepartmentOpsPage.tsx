import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useWorkspace } from '../context/DataContext.tsx';
import { formatCurrency } from '../types/domain.ts';
import { PageHeader, StatusLabel } from '../components/ui/Primitives.tsx';

const DEPT_BANNER = '/src/assets/images/department_ops_workspace_1797714185058.jpg';

export function DepartmentOpsPage() {
  const { data } = useWorkspace();
  const navigate = useNavigate();
  const [selectedDeptId, setSelectedDeptId] = useState<string>('ALL');

  const dept = data.departments.find((d) => d.id === selectedDeptId);
  const scopedTasks = data.workflowTasks.filter(
    (t) => selectedDeptId === 'ALL' || t.departmentId === selectedDeptId
  );

  return (
    <div>
      <PageHeader
        title="Department Operations"
        description="Track departmental budgets, reserved commitments, task workloads, and SLA compliance across TechNova Solutions."
      />

      <section className="mb-6 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] overflow-hidden grid md:grid-cols-12 items-stretch">
        <div className="md:col-span-7 p-6 flex flex-col justify-center">
          <p className="text-[14px] font-medium text-[#202B3A]">
            Cross-department coordination
          </p>
          <h2 className="text-[20px] font-semibold text-[#202B3A] mt-1">
            {data.departments.length} active operating units
          </h2>
          <p className="text-[14px] text-[#202B3A] mt-1.5 leading-relaxed max-w-xl">
            Select any department ledger below to inspect reserved budget commitments, active workload queues, and overdue tasks against assigned SLA targets.
          </p>
        </div>
        <div className="hidden md:block md:col-span-5 relative bg-[#FFFFFF] min-h-[160px]">
          <img
            src={DEPT_BANNER}
            alt="Collaborative engineering and finance department floor"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </section>

      {/* Department Budget Ledger Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
        {data.departments.map((d) => {
          const available = Math.max(0, d.allocatedBudget - d.reservedBudget - d.spentBudget);
          const usedPct = d.allocatedBudget > 0 ? Math.min(100, Math.round(((d.spentBudget + d.reservedBudget) / d.allocatedBudget) * 100)) : 0;
          const deptTasks = data.workflowTasks.filter((t) => t.departmentId === d.id);
          const overdue = deptTasks.filter((t) => t.status === 'escalated' || (t.actualHours || 0) > t.expectedHours).length;
          const isSelected = selectedDeptId === d.id;

          return (
            <button
              key={d.id}
              onClick={() => setSelectedDeptId(isSelected ? 'ALL' : d.id)}
              className={`text-left rounded-xl border p-5 bg-[#FFFFFF] transition-colors ${
                isSelected ? 'border-[#DCE2E9] ring-2 ring-[#DCE2E9]' : 'border-[#DCE2E9] hover:border-[#C5CED9]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-[#202B3A]">{d.name}</h2>
                <span className="font-mono text-[13px] text-[#202B3A]">{d.code}</span>
              </div>
              <p className="text-[14px] text-[#202B3A] mt-0.5">{d.headName || 'Department Head'} · {d.slaHours}h SLA</p>

              <div className="mt-4">
                <div className="flex justify-between text-[13px] text-[#202B3A] mb-1">
                  <span>Budget utilization</span>
                  <span className="font-mono tabular-nums">{usedPct}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-[#FFFFFF] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${usedPct > 85 ? 'bg-[#FDF2F2] border border-[#DCE2E9]' : 'bg-[#FFFFFF]'}`}
                    style={{ width: `${usedPct}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-[#DCE2E9] text-[13px]">
                <div>
                  <p className="text-[#202B3A]">Available</p>
                  <p className="font-mono tabular-nums font-medium text-[#202B3A] mt-0.5">
                    {formatCurrency(available)}
                  </p>
                </div>
                <div>
                  <p className="text-[#202B3A]">Reserved</p>
                  <p className="font-mono tabular-nums font-medium text-[#202B3A] mt-0.5">
                    {formatCurrency(d.reservedBudget)}
                  </p>
                </div>
                <div>
                  <p className="text-[#202B3A]">Overdue</p>
                  <p className={`font-mono tabular-nums font-medium mt-0.5 ${overdue > 0 ? 'text-[#202B3A]' : 'text-[#202B3A]'}`}>
                    {overdue}
                  </p>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Department Task Queue */}
      <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE2E9] flex items-center justify-between gap-4">
          <h3 className="text-[15px] font-semibold">
            {dept ? `${dept.name} Task Queue` : 'All Department Tasks'} ({scopedTasks.length})
          </h3>
          {selectedDeptId !== 'ALL' && (
            <button onClick={() => setSelectedDeptId('ALL')} className="text-[14px] font-medium text-[#202B3A] hover:underline">
              Show all departments
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DCE2E9] text-[13px] font-medium text-[#202B3A]">
                <th className="py-2.5 px-5">Task</th>
                <th className="py-2.5 px-3">Department</th>
                <th className="py-2.5 px-3">Assignee</th>
                <th className="py-2.5 px-3">Target / Actual</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-5 text-right">Workflow</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE2E9] text-[14px]">
              {scopedTasks.slice(0, 40).map((t) => (
                <tr key={t.id} className="hover:bg-[#EDF1F5]">
                  <td className="py-3 px-5 font-medium text-[#202B3A]">{t.title}</td>
                  <td className="py-3 px-3 font-mono text-[#202B3A]">{t.departmentId}</td>
                  <td className="py-3 px-3 text-[#202B3A] capitalize">{t.assigneeName || t.assignedRole.replace(/_/g, ' ')}</td>
                  <td className="py-3 px-3 font-mono tabular-nums">
                    {t.expectedHours}h / {t.actualHours || 0}h
                  </td>
                  <td className="py-3 px-3">
                    <StatusLabel status={t.status} />
                  </td>
                  <td className="py-3 px-5 text-right">
                    <button
                      onClick={() => navigate(`/workflows/${t.workflowId}`)}
                      className="inline-flex items-center gap-1 font-medium text-[#202B3A] hover:underline"
                    >
                      Inspect <ArrowRight className="w-3 h-3" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
