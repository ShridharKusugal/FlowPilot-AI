import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { useWorkspace } from '../context/DataContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { formatCurrency } from '../types/domain.ts';
import { PageHeader } from '../components/ui/Primitives.tsx';

function exportCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ReportsAnalyticsPage() {
  const { data } = useWorkspace();
  const { notify } = useToast();
  const [deptFilter, setDeptFilter] = useState('all');

  const filteredRequests = useMemo(
    () => data.requests.filter((r) => deptFilter === 'all' || r.departmentId === deptFilter),
    [data.requests, deptFilter]
  );

  const totalSpendRequested = useMemo(
    () => filteredRequests.reduce((s, r) => s + (r.estimatedCost || 0), 0),
    [filteredRequests]
  );

  const poCommitted = useMemo(
    () =>
      data.purchaseOrders
        .filter((po) => deptFilter === 'all' || po.departmentId === deptFilter)
        .reduce((s, po) => s + (po.totalAmount || 0), 0),
    [data.purchaseOrders, deptFilter]
  );

  const trendData = useMemo(() => {
    const byWeek = new Map<string, { label: string; requests: number; completed: number }>();
    for (const r of filteredRequests) {
      const d = new Date(r.createdAt);
      const key = `${d.getMonth() + 1}/${Math.floor((d.getDate() - 1) / 7) * 7 + 1}`;
      const cur = byWeek.get(key) || { label: key, requests: 0, completed: 0 };
      cur.requests += 1;
      if (r.status === 'completed') cur.completed += 1;
      byWeek.set(key, cur);
    }
    return Array.from(byWeek.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [filteredRequests]);

  const downloadRequestsReport = () => {
    exportCsv(
      'flowpilot_requests_report.csv',
      ['Request Number', 'Title', 'Type', 'Department', 'Requester', 'Priority', 'Status', 'Estimated Cost', 'Currency', 'Created At'],
      filteredRequests.map((r) => [
        r.requestNumber,
        r.title,
        r.requestType,
        r.departmentName || r.departmentId,
        r.requesterName,
        r.priority,
        r.status,
        r.estimatedCost,
        r.currency,
        r.createdAt,
      ])
    );
    notify({ title: 'Report exported', description: `Exported ${filteredRequests.length} request records to CSV.`, type: 'success' });
  };

  const downloadBottleneckReport = () => {
    exportCsv(
      'flowpilot_bottlenecks_report.csv',
      ['Task Title', 'Department', 'Expected Hours', 'Actual Hours', 'Delay Hours', 'Severity', 'Status', 'Explanation'],
      data.bottlenecks.map((b) => [b.taskTitle, b.departmentId, b.expectedHours, b.actualHours, b.delayHours, b.severity, b.status, b.explanation])
    );
    notify({ title: 'Bottleneck report exported', description: `${data.bottlenecks.length} rows downloaded.`, type: 'success' });
  };

  return (
    <div>
      <PageHeader
        title="Reports & Analytics"
        description="Operational reporting derived from persisted database records with downloadable CSV exports."
        actions={
          <>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              aria-label="Filter report by department"
              className="text-[14px] rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2"
            >
              <option value="all">All departments</option>
              {data.departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <button
              onClick={downloadRequestsReport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#344B68] border border-[#344B68] px-3.5 py-2 text-[14px] font-medium text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C]"
            >
              <Download className="w-3.5 h-3.5" />
              Export Requests CSV
            </button>
          </>
        }
      />

      <div className="grid sm:grid-cols-3 border border-[#DCE2E9] rounded-xl bg-[#FFFFFF] divide-x divide-y sm:divide-y-0 divide-[#DCE2E9] mb-6">
        <div className="p-5">
          <p className="text-[14px] text-[#202B3A]">Total Request Volume</p>
          <p className="text-2xl font-semibold font-mono tabular-nums mt-1">{filteredRequests.length}</p>
        </div>
        <div className="p-5">
          <p className="text-[14px] text-[#202B3A]">Total Requested Spend</p>
          <p className="text-2xl font-semibold font-mono tabular-nums mt-1">{formatCurrency(totalSpendRequested)}</p>
        </div>
        <div className="p-5">
          <p className="text-[14px] text-[#202B3A]">Committed Purchase Orders</p>
          <p className="text-2xl font-semibold font-mono tabular-nums mt-1">{formatCurrency(poCommitted)}</p>
        </div>
      </div>

      <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] p-5 mb-6">
        <h2 className="text-[15px] font-semibold mb-4">Request Intake vs Completion Trend</h2>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trendData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#DCE2E9" />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#596779' }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#596779' }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ stroke: '#344B68', strokeWidth: 1 }}
                contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #DCE2E9', borderRadius: '8px', color: '#202B3A', fontSize: '13px', boxShadow: '0 4px 12px rgba(17, 28, 45, 0.08)' }}
                itemStyle={{ color: '#202B3A' }}
                labelStyle={{ color: '#17263C', fontWeight: 600 }}
              />
              <Area type="monotone" dataKey="requests" stroke="#344B68" fill="#E5EAF0" fillOpacity={0.7} strokeWidth={2} />
              <Area type="monotone" dataKey="completed" stroke="#17263C" fill="#B8C4D4" fillOpacity={0.45} strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[
          { title: 'Workflow Performance Report', desc: 'Request statuses, cycle counts, and financial totals.', action: downloadRequestsReport },
          { title: 'SLA & Bottleneck Analysis', desc: 'Expected vs actual hours and detected task delays.', action: downloadBottleneckReport },
          {
            title: 'Purchase Order Register',
            desc: 'All simulated POs with vendor verification metadata.',
            action: () => {
              exportCsv(
                'flowpilot_purchase_orders.csv',
                ['PO Number', 'Vendor', 'Department', 'Items', 'Amount', 'Currency', 'Status'],
                data.purchaseOrders.map((p) => [p.poNumber, p.vendorName, p.departmentId || '', p.itemsSummary || '', p.totalAmount, p.currency || 'INR', p.status])
              );
              notify({ title: 'PO register exported', type: 'success' });
            },
          },
        ].map((card) => (
          <div key={card.title} className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] p-5 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-[15px] font-semibold">{card.title}</h3>
              <p className="text-[14px] text-[#202B3A] mt-1">{card.desc}</p>
            </div>
            <button onClick={card.action} className="self-start inline-flex items-center gap-1.5 text-[14px] font-medium text-[#202B3A] hover:underline">
              <Download className="w-3.5 h-3.5" />
              Download CSV
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
