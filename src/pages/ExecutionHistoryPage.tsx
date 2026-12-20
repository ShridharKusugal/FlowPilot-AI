import React, { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import { useWorkspace } from '../context/DataContext.tsx';
import { EmptyState, PageHeader } from '../components/ui/Primitives.tsx';

export function ExecutionHistoryPage() {
  const { data } = useWorkspace();
  const [search, setSearch] = useState('');
  const [eventFilter, setEventFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');

  const eventTypes = useMemo(
    () => Array.from(new Set(data.executionLogs.map((l) => l.eventType))),
    [data.executionLogs]
  );

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return data.executionLogs.filter((l) => {
      if (eventFilter !== 'all' && l.eventType !== eventFilter) return false;
      if (deptFilter !== 'all' && l.departmentId !== deptFilter) return false;
      if (q && !l.description.toLowerCase().includes(q) && !l.actorName.toLowerCase().includes(q) && !l.eventType.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data.executionLogs, search, eventFilter, deptFilter]);

  return (
    <div>
      <PageHeader
        title="Execution History"
        description="Immutable chronological audit trail recording every request, policy evaluation, task activation, approval decision, and purchase order."
      />

      <div className="flex flex-col md:flex-row gap-3 mb-5">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#202B3A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search actor, action, or description..."
            className="w-full pl-9 pr-3 py-1.5 text-[14px] rounded-lg border border-[#DCE2E9] bg-[#FFFFFF]"
          />
        </div>
        <select
          value={eventFilter}
          onChange={(e) => setEventFilter(e.target.value)}
          aria-label="Filter by action type"
          className="text-[14px] rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-1.5"
        >
          <option value="all">All action types</option>
          {eventTypes.map((et) => (
            <option key={et} value={et}>{et.replace(/_/g, ' ')}</option>
          ))}
        </select>
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          aria-label="Filter by department"
          className="text-[14px] rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-1.5"
        >
          <option value="all">All departments</option>
          {data.departments.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<History className="w-5 h-5" />}
          title="No audit events match"
          description="Try clearing your search or department filter to inspect full execution history."
        />
      ) : (
        <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] divide-y divide-[#DCE2E9]">
          {filtered.map((l) => (
            <div key={l.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[14px]">
                  <span className="font-mono font-semibold text-[#202B3A]">{l.eventType.replace(/_/g, ' ')}</span>
                  <span className="text-[#202B3A]" aria-hidden="true">·</span>
                  <span className="text-[#202B3A]">{l.actorName}</span>
                  {l.departmentId && (
                    <>
                      <span className="text-[#202B3A]" aria-hidden="true">·</span>
                      <span className="font-mono text-[#202B3A]">{l.departmentId}</span>
                    </>
                  )}
                </div>
                <p className="text-[14px] text-[#202B3A] mt-1">{l.description}</p>
                <div className="flex flex-wrap items-center gap-3 text-[13px] font-mono text-[#202B3A] mt-1">
                  {l.previousState && l.newState && <span>{l.previousState} → {l.newState}</span>}
                  {l.policyRef && <span className="text-[#202B3A]">Policy: {l.policyRef}</span>}
                </div>
              </div>
              <span className="text-[13px] font-mono text-[#202B3A] whitespace-nowrap shrink-0">
                {new Date(l.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
