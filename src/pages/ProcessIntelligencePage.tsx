import React, { useMemo, useState } from 'react';
import { doc, updateDoc, writeBatch } from 'firebase/firestore';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';
import { Activity, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { db, makeSafeId } from '../lib/firebase.ts';
import { useWorkspace } from '../context/DataContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { runDeterministicBottleneckScan } from '../lib/dataService.ts';
import { analyzeBottlenecksWithAi } from '../lib/apiClient.ts';
import { EmptyState, PageHeader } from '../components/ui/Primitives.tsx';

export function ProcessIntelligencePage() {
  const { data, refresh } = useWorkspace();
  const { isPrivileged } = useAuth();
  const { notify } = useToast();
  const [scanning, setScanning] = useState(false);
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [aiSummary, setAiSummary] = useState<string | null>(null);

  const stats = useMemo(() => {
    const timed = data.workflowTasks.filter((t) => typeof t.actualHours === 'number' && t.actualHours > 0);
    const avgTaskHours = timed.length > 0 ? (timed.reduce((s, t) => s + (t.actualHours || 0), 0) / timed.length).toFixed(1) : '0.0';
    const approvals = timed.filter((t) => t.taskType === 'human_approval');
    const avgApprovalHours = approvals.length > 0 ? (approvals.reduce((s, t) => s + (t.actualHours || 0), 0) / approvals.length).toFixed(1) : '0.0';
    const violations = timed.filter((t) => (t.actualHours || 0) > t.expectedHours).length;
    const violationRate = timed.length > 0 ? Math.round((violations / timed.length) * 100) : 0;
    const completedWf = data.workflows.filter((w) => w.status === 'completed').length;
    const completionRate = data.workflows.length > 0 ? Math.round((completedWf / data.workflows.length) * 100) : 0;
    return { avgTaskHours, avgApprovalHours, violations, violationRate, completionRate };
  }, [data]);

  const deptComparison = useMemo(() => {
    return data.departments.map((d) => {
      const tasks = data.workflowTasks.filter((t) => t.departmentId === d.id && typeof t.actualHours === 'number' && t.actualHours > 0);
      const avgExpected = tasks.length > 0 ? Number((tasks.reduce((s, t) => s + t.expectedHours, 0) / tasks.length).toFixed(1)) : 0;
      const avgActual = tasks.length > 0 ? Number((tasks.reduce((s, t) => s + (t.actualHours || 0), 0) / tasks.length).toFixed(1)) : 0;
      const overdue = tasks.filter((t) => (t.actualHours || 0) > t.expectedHours).length;
      return { dept: d.code, Expected: avgExpected, Actual: avgActual, overdueCount: overdue, completedCount: tasks.length };
    });
  }, [data.departments, data.workflowTasks]);

  const handleRuleScan = async () => {
    setScanning(true);
    try {
      const res = await runDeterministicBottleneckScan(data.workflowTasks, data.bottlenecks);
      notify({
        title: 'Bottleneck scan complete',
        description:
          res.addedBottlenecks > 0
            ? `Detected ${res.addedBottlenecks} new delay(s) and generated ${res.addedRecommendations} recommendation(s).`
            : 'All delayed tasks are already tracked in the bottleneck register.',
        type: 'success',
      });
      await refresh();
    } catch (err) {
      notify({ title: 'Scan failed', description: err instanceof Error ? err.message : '', type: 'error' });
    } finally {
      setScanning(false);
    }
  };

  const handleAiAnalysis = async () => {
    if (data.bottlenecks.length === 0) {
      notify({ title: 'No bottlenecks to analyze', description: 'Run the rule-based scan first.', type: 'info' });
      return;
    }
    setAnalyzingAi(true);
    try {
      const { result } = await analyzeBottlenecksWithAi({
        bottlenecks: data.bottlenecks.map((b) => ({
          taskTitle: b.taskTitle,
          departmentId: b.departmentId,
          expectedHours: b.expectedHours,
          actualHours: b.actualHours,
          delayHours: b.delayHours,
          explanation: b.explanation,
        })),
        departmentStats: deptComparison.map((d) => ({
          department: d.dept,
          avgHours: d.Actual,
          overdueCount: d.overdueCount,
          completedCount: d.completedCount,
        })),
      });
      setAiSummary(result.executiveSummary);
      const now = new Date().toISOString();
      const recsToSave = result.recommendations.slice(0, 3);
      if (recsToSave.length > 0) {
        const batch = writeBatch(db);
        for (const r of recsToSave) {
          batch.set(doc(db, 'recommendations', makeSafeId('rec')), {
            departmentId: r.departmentId,
            title: r.title.slice(0, 200),
            evidence: r.evidence.slice(0, 1200),
            recommendation: r.recommendation.slice(0, 1500),
            impactEstimate: r.impactEstimate.slice(0, 200),
            source: 'ai_analysis',
            status: 'open',
            createdAt: now,
          });
        }
        await batch.commit();
      }
      notify({
        title: 'AI recommendations generated',
        description: `Added ${Math.min(3, result.recommendations.length)} evidence-based recommendation(s).`,
        type: 'success',
      });
      await refresh();
    } catch (err) {
      notify({ title: 'AI analysis failed', description: err instanceof Error ? err.message : '', type: 'error' });
    } finally {
      setAnalyzingAi(false);
    }
  };

  const updateRecStatus = async (id: string, status: 'acknowledged' | 'implemented') => {
    try {
      await updateDoc(doc(db, 'recommendations', id), { status });
      notify({ title: `Recommendation marked ${status}`, type: 'success' });
      await refresh();
    } catch (err) {
      notify({ title: 'Update failed', description: err instanceof Error ? err.message : '', type: 'error' });
    }
  };

  return (
    <div>
      <PageHeader
        title="Process Intelligence"
        description="Deterministic SLA bottleneck detection paired with evidence-based recommendations grounded in recorded workflow execution data."
        actions={
          isPrivileged ? (
            <>
              <button
                onClick={handleRuleScan}
                disabled={scanning}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3.5 py-2 text-[14px] font-medium hover:bg-[#EDF1F5]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
                Run Bottleneck Scan
              </button>
              <button
                onClick={handleAiAnalysis}
                disabled={analyzingAi}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#344B68] border border-[#344B68] px-3.5 py-2 text-[14px] font-medium text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C]"
              >
                {analyzingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Generate AI Recommendations
              </button>
            </>
          ) : null
        }
      />

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#DCE2E9] rounded-xl bg-[#FFFFFF] divide-x divide-y lg:divide-y-0 divide-[#DCE2E9] mb-6">
        {[
          { label: 'Avg Task Time', value: `${stats.avgTaskHours}h` },
          { label: 'Avg Approval Time', value: `${stats.avgApprovalHours}h` },
          { label: 'SLA Violation Rate', value: `${stats.violationRate}%` },
          { label: 'Workflow Completion', value: `${stats.completionRate}%` },
        ].map((k) => (
          <div key={k.label} className="p-4 sm:p-5">
            <p className="text-[14px] text-[#202B3A]">{k.label}</p>
            <p className="text-2xl font-semibold font-mono tabular-nums mt-1">{k.value}</p>
          </div>
        ))}
      </div>

      {aiSummary && (
        <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] p-4 mb-6 text-[14px] text-[#202B3A] leading-relaxed">
          <span className="font-semibold text-[#202B3A]">Monitoring Agent Summary: </span>
          {aiSummary}
        </div>
      )}

      {/* Expected vs Actual SLA Chart */}
      <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] p-5 mb-6">
        <h2 className="text-[15px] font-semibold mb-4">Expected vs Actual Processing Time by Department (Hours)</h2>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={deptComparison} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#DCE2E9" />
              <XAxis dataKey="dept" tick={{ fontSize: 12, fill: '#596779' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: '#596779' }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: '#EDF1F5' }}
                contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #DCE2E9', borderRadius: '8px', color: '#202B3A', fontSize: '13px', boxShadow: '0 4px 12px rgba(17, 28, 45, 0.08)' }}
                itemStyle={{ color: '#202B3A' }}
                labelStyle={{ color: '#17263C', fontWeight: 600 }}
              />
              <Legend wrapperStyle={{ fontSize: '13px', color: '#596779' }} />
              <Bar dataKey="Expected" fill="#B8C4D4" radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="Actual" fill="#344B68" radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Bottlenecks Table */}
      <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] overflow-hidden mb-6">
        <div className="px-5 py-4 border-b border-[#DCE2E9]">
          <h2 className="text-[15px] font-semibold">Detected Bottlenecks ({data.bottlenecks.length})</h2>
        </div>
        {data.bottlenecks.length === 0 ? (
          <div className="p-8">
            <EmptyState
              icon={<Activity className="w-5 h-5" />}
              title="No bottlenecks detected yet"
              description="Run the bottleneck scan to identify workflow tasks exceeding their expected SLA processing times."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DCE2E9] text-[13px] font-medium text-[#202B3A]">
                  <th className="py-2.5 px-5">Task</th>
                  <th className="py-2.5 px-3">Department</th>
                  <th className="py-2.5 px-3 text-right">Expected</th>
                  <th className="py-2.5 px-3 text-right">Actual</th>
                  <th className="py-2.5 px-3 text-right">Delay</th>
                  <th className="py-2.5 px-5">Explanation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE2E9] text-[14px]">
                {data.bottlenecks.map((b) => (
                  <tr key={b.id}>
                    <td className="py-3 px-5 font-medium text-[#202B3A]">{b.taskTitle}</td>
                    <td className="py-3 px-3 font-mono text-[#202B3A]">{b.departmentId}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{b.expectedHours}h</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{b.actualHours}h</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#202B3A] font-semibold">+{b.delayHours}h</td>
                    <td className="py-3 px-5 text-[#202B3A] max-w-md">{b.explanation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recommendations */}
      <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] divide-y divide-[#DCE2E9]">
        <div className="px-5 py-4">
          <h2 className="text-[15px] font-semibold">Evidence-Based Recommendations ({data.recommendations.length})</h2>
        </div>
        {data.recommendations.length === 0 ? (
          <p className="text-[14px] text-[#202B3A] py-8 text-center">No recommendations generated yet.</p>
        ) : (
          data.recommendations.map((rec) => (
            <div key={rec.id} className="p-5 flex flex-col md:flex-row md:items-start justify-between gap-4">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#202B3A]">
                  <span className="font-mono">{rec.departmentId || 'ORG'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{rec.source === 'ai_analysis' ? 'AI Monitoring Agent' : 'Deterministic Rule Engine'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize font-medium text-[#202B3A]">{rec.status}</span>
                </div>
                <h3 className="text-[15px] font-semibold text-[#202B3A]">{rec.title}</h3>
                <p className="text-[14px] text-[#202B3A]"><span className="font-medium text-[#202B3A]">Evidence:</span> {rec.evidence}</p>
                <p className="text-[14px] text-[#202B3A]"><span className="font-medium">Recommendation:</span> {rec.recommendation}</p>
                {rec.impactEstimate && <p className="text-[13px] text-[#202B3A]">{rec.impactEstimate}</p>}
              </div>
              {isPrivileged && rec.status === 'open' && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => updateRecStatus(rec.id, 'acknowledged')}
                    className="px-3 py-1.5 text-[14px] font-medium rounded-lg border border-[#DCE2E9] hover:bg-[#EDF1F5]"
                  >
                    Acknowledge
                  </button>
                  <button
                    onClick={() => updateRecStatus(rec.id, 'implemented')}
                    className="px-3 py-1.5 text-[14px] font-medium rounded-lg bg-[#344B68] border border-[#344B68] text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C]"
                  >
                    Mark Implemented
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
