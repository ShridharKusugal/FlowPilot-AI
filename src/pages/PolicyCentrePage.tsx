import React, { useMemo, useState } from 'react';
import { doc, updateDoc, writeBatch } from 'firebase/firestore';
import { Plus, Search, ShieldCheck, Upload } from 'lucide-react';
import { db, makeSafeId } from '../lib/firebase.ts';
import { useWorkspace } from '../context/DataContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api } from '../lib/apiClient.ts';
import type { Policy, PolicyRuleType, UserRole } from '../types/domain.ts';
import { Modal, PageHeader, StatusLabel } from '../components/ui/Primitives.tsx';

export function PolicyCentrePage() {
  const { data, refresh } = useWorkspace();
  const { profile } = useAuth();
  const { notify } = useToast();

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Policy | null>(null);
  const [saving, setSaving] = useState(false);

  // RAG Search tester
  const [ragQuery, setRagQuery] = useState('');
  const [ragResults, setRagResults] = useState<Array<{ policy: Policy; score: number; excerpt: string }> | null>(null);
  const [searchingRag, setSearchingRag] = useState(false);

  // Form fields
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Procurement Thresholds');
  const [description, setDescription] = useState('');
  const [ruleType, setRuleType] = useState<PolicyRuleType>('custom');
  const [thresholdMin, setThresholdMin] = useState('0');
  const [thresholdMax, setThresholdMax] = useState('999999999');
  const [documentName, setDocumentName] = useState('');
  const [requiredRoles, setRequiredRoles] = useState<UserRole[]>(['department_manager']);

  const isAdmin = profile?.role === 'administrator';

  const categories = useMemo(
    () => Array.from(new Set(data.policies.map((p) => p.category))),
    [data.policies]
  );

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return data.policies.filter((p) => {
      if (catFilter !== 'all' && p.category !== catFilter) return false;
      if (q && !p.code.toLowerCase().includes(q) && !p.title.toLowerCase().includes(q) && !p.description.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data.policies, search, catFilter]);

  const openCreate = () => {
    setEditing(null);
    setCode(`POL-00${data.policies.length + 1}`);
    setTitle('');
    setCategory('Procurement Thresholds');
    setDescription('');
    setRuleType('custom');
    setThresholdMin('0');
    setThresholdMax('999999999');
    setDocumentName('');
    setRequiredRoles(['department_manager']);
    setModalOpen(true);
  };

  const openEdit = (p: Policy) => {
    setEditing(p);
    setCode(p.code);
    setTitle(p.title);
    setCategory(p.category);
    setDescription(p.description);
    setRuleType(p.ruleType);
    setThresholdMin(String(p.thresholdMin ?? 0));
    setThresholdMax(String(p.thresholdMax ?? 999999999));
    setDocumentName(p.documentName || '');
    setRequiredRoles(p.requiredRoles || ['department_manager']);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !isAdmin) return;
    setSaving(true);
    const now = new Date().toISOString();
    try {
      const id = editing?.id || makeSafeId('pol');
      const nextVersion = editing ? editing.version + 1 : 1;
      const batch = writeBatch(db);
      batch.set(doc(db, 'policies', id), {
        code: code.trim().toUpperCase(),
        title: title.trim(),
        category: category.trim(),
        description: description.trim(),
        excerpt: description.trim().slice(0, 220),
        ruleType,
        thresholdMin: Number(thresholdMin || 0),
        thresholdMax: Number(thresholdMax || 999999999),
        requiredRoles,
        version: nextVersion,
        active: editing ? editing.active : true,
        documentName: documentName || `${code.trim().toUpperCase()}_v${nextVersion}.pdf`,
        createdByUid: editing?.createdByUid || profile.uid,
        createdAt: editing?.createdAt || now,
        updatedAt: now,
      });
      batch.set(doc(db, 'policy_versions', makeSafeId('pver')), {
        policyId: id,
        code: code.trim().toUpperCase(),
        version: nextVersion,
        title: title.trim(),
        description: description.trim(),
        changedByUid: profile.uid,
        changedByName: profile.displayName,
        createdAt: now,
      });
      await batch.commit();
      notify({ title: editing ? 'Policy updated' : 'Policy created', description: `${code} v${nextVersion} saved.`, type: 'success' });
      setModalOpen(false);
      await refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Save failed.';
      notify({ title: 'Could not save policy', description: msg, type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (p: Policy) => {
    if (!isAdmin) return;
    try {
      await updateDoc(doc(db, 'policies', p.id), { active: !p.active, updatedAt: new Date().toISOString() });
      notify({ title: `${p.code} ${!p.active ? 'activated' : 'deactivated'}`, type: 'info' });
      await refresh();
    } catch (err) {
      notify({ title: 'Update failed', description: err instanceof Error ? err.message : '', type: 'error' });
    }
  };

  const handleRagSearch = async () => {
    if (!ragQuery.trim()) return;
    setSearchingRag(true);
    try {
      const { data: res } = await api.post('/policies/search', { query: ragQuery, policies: data.policies });
      setRagResults(res.results);
    } catch (err) {
      notify({ title: 'Search failed', description: err instanceof Error ? err.message : '', type: 'error' });
    } finally {
      setSearchingRag(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Policy Centre"
        description="Manage organisational governance rules evaluated by both the RAG retrieval layer and the deterministic rule engine."
        actions={
          isAdmin ? (
            <button
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#344B68] border border-[#344B68] px-4 py-2 text-[15px] font-medium text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C] transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Policy
            </button>
          ) : null
        }
      />

      <section className="mb-6 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] overflow-hidden grid md:grid-cols-12 items-stretch">
        <div className="md:col-span-7 p-6 flex flex-col justify-center">
          <p className="text-[14px] font-medium text-[#202B3A]">
            Governance library
          </p>
          <h2 className="text-[20px] font-semibold text-[#202B3A] mt-1">
            {data.policies.length} documented corporate policies
          </h2>
          <p className="text-[14px] text-[#202B3A] mt-1.5 leading-relaxed max-w-xl">
            Test any business scenario below to inspect which policies the RAG layer retrieves before deterministic compliance rules validate thresholds and approvals.
          </p>
        </div>
        <div className="hidden md:block md:col-span-5 relative bg-[#FFFFFF] min-h-[156px]">
          <img
            src="/src/assets/images/policy_governance_office_1797714186496.jpg"
            alt="Executive governance boardroom"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </section>

      {/* RAG Policy Retrieval Panel */}
      <div className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] p-5 mb-6">
        <p className="text-[14px] font-semibold text-[#202B3A] mb-2.5">Policy Retrieval Tester (RAG)</p>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            value={ragQuery}
            onChange={(e) => setRagQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleRagSearch()}
            placeholder="Test a scenario: e.g., Purchase 5 laptops worth ₹3,00,000 from an unverified vendor"
            className="flex-1 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3.5 py-2 text-[15px] focus:outline-none focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] "
          />
          <button
            onClick={handleRagSearch}
            disabled={searchingRag || !ragQuery.trim()}
            className="rounded-lg bg-[#344B68] border border-[#344B68] px-4 py-2 text-[14px] font-semibold text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C] whitespace-nowrap"
          >
            Retrieve Policies
          </button>
        </div>
        {ragResults && (
          <div className="mt-4 divide-y divide-[#DCE2E9] border-t border-[#DCE2E9]">
            {ragResults.map((r, i) => (
              <div key={i} className="py-2.5 flex items-start justify-between gap-4 text-[14px]">
                <div>
                  <span className="font-mono font-semibold text-[#202B3A] mr-2">{r.policy.code}</span>
                  <span className="font-medium text-[#202B3A]">{r.policy.title}</span>
                  <p className="text-[#202B3A] mt-0.5">{r.excerpt}</p>
                </div>
                <span className="font-mono tabular-nums text-[#202B3A] shrink-0">score {r.score}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="relative max-w-sm flex-1">
          <Search className="w-4 h-4 text-[#202B3A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter policies..."
            className="w-full pl-9 pr-3 py-1.5 text-[14px] rounded-lg border border-[#DCE2E9] bg-[#FFFFFF]"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          aria-label="Filter by category"
          className="text-[14px] rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-1.5"
        >
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      {/* Policies List */}
      <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] divide-y divide-[#DCE2E9] overflow-hidden mb-8">
        {filtered.map((p) => (
          <div key={p.id} className="p-5 flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-[14px] text-[#202B3A]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#202B3A]" />
                <span className="font-mono font-semibold text-[#202B3A]">{p.code}</span>
                <span aria-hidden="true">·</span>
                <span>{p.category}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">v{p.version}</span>
                <span aria-hidden="true">·</span>
                <span className={p.active ? 'text-[#202B3A] font-medium' : 'text-[#202B3A]'}>
                  {p.active ? 'Active' : 'Inactive'}
                </span>
              </div>
              <h3 className="text-[15px] font-semibold text-[#202B3A] mt-1">{p.title}</h3>
              <p className="text-[14px] text-[#202B3A] mt-1 leading-relaxed max-w-3xl">{p.description}</p>
              {p.documentName && (
                <p className="text-[13px] font-mono text-[#202B3A] mt-2">Document: {p.documentName}</p>
              )}
            </div>
            {isAdmin && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => openEdit(p)}
                  className="px-3 py-1.5 text-[14px] font-medium rounded-lg border border-[#DCE2E9] hover:bg-[#EDF1F5]"
                >
                  Edit
                </button>
                <button
                  onClick={() => toggleActive(p)}
                  className="px-3 py-1.5 text-[14px] font-medium rounded-lg border border-[#DCE2E9] hover:bg-[#EDF1F5]"
                >
                  {p.active ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Policy Evaluation History */}
      <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE2E9]">
          <h2 className="text-[15px] font-semibold">Recent Policy Evaluations</h2>
        </div>
        {data.policyEvaluations.length === 0 ? (
          <p className="text-[14px] text-[#202B3A] py-8 text-center">No evaluations recorded yet. Submit a request to populate traceable evaluation logs.</p>
        ) : (
          <div className="divide-y divide-[#DCE2E9]">
            {data.policyEvaluations.slice(0, 12).map((ev) => (
              <div key={ev.id} className="px-5 py-3 flex items-start justify-between gap-4 text-[14px]">
                <div>
                  <span className="font-mono font-semibold text-[#202B3A] mr-2">{ev.policyCode}</span>
                  <span className="text-[#202B3A]">{ev.reason}</span>
                  {ev.evidence && <p className="text-[13px] font-mono text-[#202B3A] mt-0.5">{ev.evidence}</p>}
                </div>
                <StatusLabel status={ev.result} />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.code}` : 'Create Governance Policy'}
        description="Saving creates an immutable policy version snapshot."
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Code</label>
              <input required value={code} onChange={(e) => setCode(e.target.value)} className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px] font-mono" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Category</label>
              <input required value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]" />
            </div>
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Title</label>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]" />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Policy Rule Description</label>
            <textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]" />
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Rule Type</label>
              <select value={ruleType} onChange={(e) => setRuleType(e.target.value as PolicyRuleType)} className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]">
                <option value="budget_threshold">Budget Threshold</option>
                <option value="vendor_verification">Vendor Verification</option>
                <option value="budget_check">Budget Availability</option>
                <option value="po_approval_gate">PO Approval Gate</option>
                <option value="sla_escalation">SLA Escalation</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Min Cost (INR)</label>
              <input type="number" value={thresholdMin} onChange={(e) => setThresholdMin(e.target.value)} className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px] font-mono" />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Max Cost (INR)</label>
              <input type="number" value={thresholdMax} onChange={(e) => setThresholdMax(e.target.value)} className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px] font-mono" />
            </div>
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Attach Policy PDF Document</label>
            <label className="flex items-center gap-2 rounded-lg border border-dashed border-[#DCE2E9] px-3 py-2.5 text-[14px] text-[#202B3A] cursor-pointer hover:bg-[#EDF1F5]">
              <Upload className="w-4 h-4" />
              <span>{documentName || 'Select a PDF policy document (metadata indexed)'}</span>
              <input
                type="file"
                accept=".pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) setDocumentName(file.name);
                }}
              />
            </label>
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-[14px] font-medium rounded-lg border border-[#DCE2E9]">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-[14px] font-medium rounded-lg bg-[#344B68] border border-[#344B68] text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C]">
              {saving ? 'Saving...' : 'Save Policy Version'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
