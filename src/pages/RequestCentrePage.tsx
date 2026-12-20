import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpDown,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Search,
  Send,
  ShieldCheck,
  Wand2,
} from 'lucide-react';
import { useWorkspace } from '../context/DataContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  createRequestApi,
  extractRequestWithAi,
  getApiErrorMessage,
  listRequestsApi,
  runPolicyRagAnalysis,
} from '../lib/apiClient.ts';
import {
  formatCurrency,
  type BusinessRequest,
  type ExtractedRequestDraft,
  type PriorityLevel,
  type RequestType,
} from '../types/domain.ts';
import { PageHeader, PriorityText, StatusLabel } from '../components/ui/Primitives.tsx';

const SAMPLE_PROMPT =
  'We need five laptops for the development department. Each laptop should have 16GB RAM and 512GB SSD. The estimated total cost is ₹3,00,000. We need delivery within ten days.';

export function RequestCentrePage() {
  const { data } = useWorkspace();
  const { profile, isDemoMode } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [apiRequests, setApiRequests] = useState<BusinessRequest[]>([]);

  const loadRequests = useCallback(async () => {
    try {
      const list = await listRequestsApi();
      setApiRequests(
        list.map((r) => ({
          id: r.id,
          requestNumber: r.requestNumber,
          title: r.title,
          description: r.description,
          requestType: r.requestType as RequestType,
          departmentId: r.departmentId,
          departmentName: r.departmentName,
          requesterUid: r.requesterUid,
          requesterName: r.requesterName,
          priority: r.priority as PriorityLevel,
          status: r.status as BusinessRequest['status'],
          estimatedCost: r.estimatedCost,
          currency: r.currency,
          quantity: r.quantity,
          itemSpecs: r.itemSpecs,
          requiredDate: r.requiredDate || undefined,
          workflowId: r.workflowId,
          slaDeadline: r.slaDeadline || undefined,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        }))
      );
    } catch {
      // keep existing state if transient network issue
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const [mode, setMode] = useState<'natural' | 'structured'>('natural');
  const [rawInput, setRawInput] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExtractedRequestDraft | null>(null);
  const [preferredVendorId, setPreferredVendorId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ragSummary, setRagSummary] = useState<{
    summary: string;
    applicablePolicies: Array<{ code: string; title: string; relevanceExplanation: string; complianceAction: string }>;
    riskNotes: string[];
  } | null>(null);
  const [loadingRag, setLoadingRag] = useState(false);

  // Structured form state
  const [sTitle, setSTitle] = useState('');
  const [sType, setSType] = useState<RequestType>('procurement');
  const [sDept, setSDept] = useState('DEV');
  const [sCost, setSCost] = useState('');
  const [sQty, setSQty] = useState('1');
  const [sSpecs, setSSpecs] = useState('');
  const [sDate, setSDate] = useState('');
  const [sPriority, setSPriority] = useState<PriorityLevel>('medium');
  const [sJustification, setSJustification] = useState('');

  // Table search/filter/sort
  const [tableSearch, setTableSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'createdAt' | 'estimatedCost' | 'title'>('createdAt');
  const [sortAsc, setSortAsc] = useState(false);

  const handleExtract = async () => {
    if (rawInput.trim().length < 10) {
      setExtractError('Please enter a detailed request description before extracting.');
      return;
    }
    setExtracting(true);
    setExtractError(null);
    setRagSummary(null);
    try {
      const result = await extractRequestWithAi(
        rawInput,
        data.departments.map((d) => ({ code: d.code, name: d.name }))
      );
      setDraft(result);
      notify({
        title: 'Request extracted for review',
        description: 'Verify details below before generating the workflow.',
        type: 'success',
      });

      // Automatically trigger Policy Intelligence RAG analysis in background
      if (data.policies.length > 0) {
        setLoadingRag(true);
        const deptName = data.departments.find((d) => d.code === result.departmentCode)?.name || result.departmentCode || 'Development';
        runPolicyRagAnalysis({
          requestSummary: `${result.title}. ${result.description}. ${result.specifications}`,
          estimatedCost: result.estimatedCost ?? 0,
          currency: result.currency || 'INR',
          departmentName: deptName,
          policies: data.policies,
        })
          .then((r) => setRagSummary(r.analysis))
          .catch(() => {})
          .finally(() => setLoadingRag(false));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Extraction failed.';
      setExtractError(msg);
      notify({ title: 'AI extraction failed', description: msg, type: 'error' });
    } finally {
      setExtracting(false);
    }
  };

  const handleConfirmAndGenerate = async (payload: {
    title: string;
    description: string;
    rawText: string;
    requestType: RequestType;
    departmentCode: string;
    priority: PriorityLevel;
    estimatedCost: number;
    currency: string;
    quantity: number;
    itemSpecs: string;
    requiredDate: string;
    justification: string;
    missingInfo: string[];
    aiExtracted: boolean;
  }) => {
    if (!profile) return;
    if (!payload.title.trim()) {
      notify({ title: 'Title required', description: 'Please enter a concise request title.', type: 'error' });
      return;
    }
    const dept = data.departments.find((d) => d.code === payload.departmentCode || d.id === payload.departmentCode) || data.departments[0];
    if (!dept) {
      notify({ title: 'No departments found', description: 'Initialize TechNova Demo Data from Overview first.', type: 'error' });
      return;
    }

    if (isDemoMode) {
      notify({
        title: 'Demo Mode is read-only',
        description: 'Sign in with your work email or Google account to submit real workflow requests.',
        type: 'error',
      });
      return;
    }

    const selectedVendor = preferredVendorId ? data.vendors.find((v) => v.id === preferredVendorId) : undefined;

    setSubmitting(true);
    try {
      const res = await createRequestApi({
        title: payload.title.trim(),
        description: payload.description,
        requestType: payload.requestType,
        departmentId: dept.id,
        departmentName: dept.name,
        priority: payload.priority,
        estimatedCost: Number(payload.estimatedCost || 0),
        currency: payload.currency || 'INR',
        quantity: payload.quantity || 1,
        itemSpecs: payload.itemSpecs,
        requiredDate: payload.requiredDate || undefined,
        justification: payload.justification,
        preferredVendorId: selectedVendor?.id || undefined,
        preferredVendorStatus: selectedVendor?.verificationStatus || undefined,
        preferredVendorName: selectedVendor?.name || undefined,
        aiExtracted: payload.aiExtracted,
      });

      notify({
        title: res.blocked ? 'Request blocked by policy engine' : 'Workflow generated',
        description: res.blocked
          ? res.blockingReasons[0]
          : `${res.requestNumber} created with 9 connected stages. Approval chain: ${res.requiredRoles.map((r) => r.replace(/_/g, ' ')).join(' → ')}.`,
        type: res.blocked ? 'error' : 'success',
      });

      setDraft(null);
      setRawInput('');
      setRagSummary(null);
      setPreferredVendorId('');
      setSTitle('');
      setSCost('');
      setSSpecs('');
      setSJustification('');
      await loadRequests();
      navigate(`/workflows/${res.workflowId}`);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Submission failed.');
      notify({ title: 'Could not submit request', description: msg, type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const filteredRequests = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const list = apiRequests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (deptFilter !== 'all' && r.departmentId !== deptFilter) return false;
      if (q && !r.requestNumber.toLowerCase().includes(q) && !r.title.toLowerCase().includes(q) && !(r.requesterName || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'estimatedCost') cmp = (a.estimatedCost || 0) - (b.estimatedCost || 0);
      else if (sortBy === 'title') cmp = a.title.localeCompare(b.title);
      else cmp = (a.createdAt || '').localeCompare(b.createdAt || '');
      return sortAsc ? cmp : -cmp;
    });
  }, [apiRequests, tableSearch, statusFilter, deptFilter, sortBy, sortAsc]);

  const toggleSort = (col: 'createdAt' | 'estimatedCost' | 'title') => {
    if (sortBy === col) setSortAsc((p) => !p);
    else {
      setSortBy(col);
      setSortAsc(col === 'title');
    }
  };

  return (
    <div>
      <PageHeader
        title="Request Centre"
        description="Submit business requests in natural language or via structured form. Extracted details are verified before policy evaluation and workflow generation."
      />

      {/* Demo Mode notice */}
      {isDemoMode && (
        <div className="mb-5 rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] px-4 py-3 text-[14px] text-[#202B3A] flex items-center gap-2">
          <FlaskConical className="w-4 h-4 shrink-0" />
          <span>Demo Mode is read-only for submissions. Sign in with your work email or Google account to create real requests.</span>
        </div>
      )}

      {/* Submission Panel */}
      <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] p-5 sm:p-6 mb-8">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#FFFFFF]">
            <button
              onClick={() => setMode('natural')}
              className={`px-3.5 py-1.5 text-[14px] font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'natural'
                  ? 'bg-[#FFFFFF] text-[#202B3A]'
                  : 'text-[#202B3A] hover:text-[#17263C]'
              }`}
            >
              Natural Language
            </button>
            <button
              onClick={() => setMode('structured')}
              className={`px-3.5 py-1.5 text-[14px] font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'structured'
                  ? 'bg-[#FFFFFF] text-[#202B3A]'
                  : 'text-[#202B3A] hover:text-[#17263C]'
              }`}
            >
              Structured Form
            </button>
          </div>

          {mode === 'natural' && (
            <button
              onClick={() => {
                setRawInput(SAMPLE_PROMPT);
                setExtractError(null);
              }}
              className="text-[14px] font-medium text-[#202B3A] hover:underline whitespace-nowrap"
            >
              Load laptop procurement scenario
            </button>
          )}
        </div>

        {mode === 'natural' ? (
          <div>
            <label htmlFor="nl-request" className="block text-[14px] font-medium text-[#202B3A] mb-2">
              Describe what your team needs, specifications, budget, and deadline
            </label>
            <textarea
              id="nl-request"
              rows={3}
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder='Example: "We need five laptops for the development department. Each laptop should have 16GB RAM and 512GB SSD. The estimated total cost is ₹3,00,000. We need delivery within ten days."'
              className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-4 py-3 text-[15px] text-[#202B3A] placeholder:text-[#748194] focus:outline-none focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] focus:border-[#344B68]"
            />

            {extractError && (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#202B3A]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{extractError}</span>
              </div>
            )}

            <div className="mt-4 flex items-center justify-between gap-4 flex-wrap">
              <p className="text-[14px] text-[#202B3A]">
                Missing financial figures or specifications are never invented — you review all fields before workflow execution.
              </p>
              <button
                onClick={handleExtract}
                disabled={extracting || !rawInput.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#344B68] border border-[#344B68] px-4 py-2 text-[15px] font-medium text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C] transition-colors whitespace-nowrap"
              >
                {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                {extracting ? 'Extracting details...' : 'Analyze Request'}
              </button>
            </div>

            {/* Extraction Review Screen */}
            {draft && (
              <div className="mt-6 pt-6 border-t border-[#DCE2E9] space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[15px] font-semibold text-[#202B3A]">
                      Review Extracted Details
                    </h3>
                    <p className="text-[14px] text-[#202B3A] mt-0.5">{draft.confidenceNote}</p>
                  </div>
                  <button
                    onClick={() => {
                      setDraft(null);
                      setRagSummary(null);
                    }}
                    className="text-[14px] text-[#202B3A] hover:text-[#17263C]"
                  >
                    Discard draft
                  </button>
                </div>

                {draft.missingInformation.length > 0 && (
                  <div className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] p-4 text-[14px] text-[#202B3A]">
                    <p className="font-semibold mb-1.5">Clarification needed before final submission</p>
                    <ul className="list-disc list-inside space-y-1">
                      {(draft.clarificationQuestions.length > 0 ? draft.clarificationQuestions : draft.missingInformation).map((q, i) => (
                        <li key={i}>{q}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Title</label>
                    <input
                      value={draft.title}
                      onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                      className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Request Type</label>
                    <select
                      value={draft.requestType}
                      onChange={(e) => setDraft({ ...draft, requestType: e.target.value as RequestType })}
                      className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
                    >
                      <option value="procurement">Procurement</option>
                      <option value="software_license">Software License</option>
                      <option value="it_access">IT Access</option>
                      <option value="travel">Travel</option>
                      <option value="hiring">Hiring</option>
                      <option value="facilities">Facilities</option>
                      <option value="vendor_onboarding">Vendor Onboarding</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Department</label>
                    <select
                      value={draft.departmentCode || data.departments[0]?.code || 'DEV'}
                      onChange={(e) => setDraft({ ...draft, departmentCode: e.target.value })}
                      className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
                    >
                      {data.departments.map((d) => (
                        <option key={d.id} value={d.code}>{d.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[14px] font-medium text-[#202B3A] mb-1">
                      Estimated Cost ({draft.currency || 'INR'})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={draft.estimatedCost ?? ''}
                      onChange={(e) => setDraft({ ...draft, estimatedCost: e.target.value === '' ? null : Number(e.target.value) })}
                      placeholder="Enter verified cost"
                      className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px] font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Quantity</label>
                    <input
                      type="number"
                      min="1"
                      value={draft.quantity ?? 1}
                      onChange={(e) => setDraft({ ...draft, quantity: Number(e.target.value) || 1 })}
                      className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px] font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Priority</label>
                    <select
                      value={draft.priority}
                      onChange={(e) => setDraft({ ...draft, priority: e.target.value as PriorityLevel })}
                      className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="critical">Critical</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Required By Date</label>
                    <input
                      type="date"
                      value={draft.requiredDate || ''}
                      onChange={(e) => setDraft({ ...draft, requiredDate: e.target.value })}
                      className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Preferred Vendor (optional)</label>
                    <select
                      value={preferredVendorId}
                      onChange={(e) => setPreferredVendorId(e.target.value)}
                      className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
                    >
                      <option value="">Auto-select verified vendors</option>
                      {data.vendors.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.verificationStatus})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Specifications</label>
                    <input
                      value={draft.specifications}
                      onChange={(e) => setDraft({ ...draft, specifications: e.target.value })}
                      className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Business Justification</label>
                    <input
                      value={draft.justification}
                      onChange={(e) => setDraft({ ...draft, justification: e.target.value })}
                      placeholder="State operational rationale if not included in original text"
                      className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
                    />
                  </div>
                </div>

                {/* Live RAG Policy Intelligence Preview */}
                {(loadingRag || ragSummary) && (
                  <div className="rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] p-4">
                    <div className="flex items-center gap-2 text-[14px] font-semibold text-[#202B3A] mb-2">
                      <ShieldCheck className="w-4 h-4 text-[#202B3A]" />
                      Policy Intelligence Assessment (RAG)
                    </div>
                    {loadingRag ? (
                      <p className="text-[14px] text-[#202B3A] flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Retrieving applicable policies...
                      </p>
                    ) : (
                      ragSummary && (
                        <div className="space-y-2.5">
                          <p className="text-[14px] text-[#202B3A] leading-relaxed">{ragSummary.summary}</p>
                          <div className="divide-y divide-[#DCE2E9]">
                            {ragSummary.applicablePolicies.map((p) => (
                              <div key={p.code} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[14px]">
                                <div>
                                  <span className="font-mono font-semibold text-[#202B3A] mr-2">{p.code}</span>
                                  <span className="font-medium text-[#202B3A]">{p.title}</span>
                                  <p className="text-[#202B3A] mt-0.5">{p.relevanceExplanation}</p>
                                </div>
                                <span className="text-[#202B3A] whitespace-nowrap shrink-0 text-[13px]">
                                  {p.complianceAction}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )
                    )}
                  </div>
                )}

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    onClick={() =>
                      handleConfirmAndGenerate({
                        title: draft.title,
                        description: draft.description,
                        rawText: rawInput,
                        requestType: draft.requestType,
                        departmentCode: draft.departmentCode || data.departments[0]?.code || 'DEV',
                        priority: draft.priority,
                        estimatedCost: draft.estimatedCost ?? 0,
                        currency: draft.currency || 'INR',
                        quantity: draft.quantity ?? 1,
                        itemSpecs: draft.specifications,
                        requiredDate: draft.requiredDate || '',
                        justification: draft.justification,
                        missingInfo: draft.missingInformation,
                        aiExtracted: true,
                      })
                    }
                    disabled={submitting || !draft.title.trim()}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#344B68] border border-[#344B68] px-5 py-2.5 text-[15px] font-semibold text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C] transition-colors"
                  >
                    {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    {submitting ? 'Validating & generating...' : 'Confirm & Generate Workflow'}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleConfirmAndGenerate({
                title: sTitle,
                description: `${sTitle}. ${sSpecs}`,
                rawText: sTitle,
                requestType: sType,
                departmentCode: sDept,
                priority: sPriority,
                estimatedCost: Number(sCost || 0),
                currency: 'INR',
                quantity: Number(sQty || 1),
                itemSpecs: sSpecs,
                requiredDate: sDate,
                justification: sJustification,
                missingInfo: [],
                aiExtracted: false,
              });
            }}
            className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            <div className="sm:col-span-2">
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Request Title</label>
              <input
                required
                value={sTitle}
                onChange={(e) => setSTitle(e.target.value)}
                placeholder="e.g., Five Developer Laptops"
                className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Request Type</label>
              <select
                value={sType}
                onChange={(e) => setSType(e.target.value as RequestType)}
                className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
              >
                <option value="procurement">Procurement</option>
                <option value="software_license">Software License</option>
                <option value="it_access">IT Access</option>
                <option value="travel">Travel</option>
                <option value="facilities">Facilities</option>
                <option value="hiring">Hiring</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Department</label>
              <select
                value={sDept}
                onChange={(e) => setSDept(e.target.value)}
                className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
              >
                {data.departments.map((d) => (
                  <option key={d.id} value={d.code}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Estimated Cost (INR)</label>
              <input
                type="number"
                min="0"
                required
                value={sCost}
                onChange={(e) => setSCost(e.target.value)}
                placeholder="300000"
                className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px] font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Quantity</label>
              <input
                type="number"
                min="1"
                value={sQty}
                onChange={(e) => setSQty(e.target.value)}
                className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px] font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Priority</label>
              <select
                value={sPriority}
                onChange={(e) => setSPriority(e.target.value as PriorityLevel)}
                className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Required Date</label>
              <input
                type="date"
                value={sDate}
                onChange={(e) => setSDate(e.target.value)}
                className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px] font-mono"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Preferred Vendor</label>
              <select
                value={preferredVendorId}
                onChange={(e) => setPreferredVendorId(e.target.value)}
                className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
              >
                <option value="">Auto-select verified vendors</option>
                {data.vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.verificationStatus})
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Item Specifications</label>
              <input
                value={sSpecs}
                onChange={(e) => setSSpecs(e.target.value)}
                placeholder="e.g., 16GB RAM, 512GB SSD, 14-inch display"
                className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Business Justification</label>
              <input
                value={sJustification}
                onChange={(e) => setSJustification(e.target.value)}
                placeholder="Why is this request required now?"
                className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3 flex justify-end pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-[#344B68] border border-[#344B68] px-5 py-2.5 text-[15px] font-semibold text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C] transition-colors"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Submitting...' : 'Submit & Generate Workflow'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* All Requests Table */}
      <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] overflow-hidden">
        <div className="p-4 sm:px-5 border-b border-[#DCE2E9] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#202B3A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder="Search by ID, title, or requester..."
              className="w-full pl-9 pr-3 py-1.5 text-[14px] rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] focus:outline-none focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] "
            />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="text-[14px] rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-2.5 py-1.5"
            >
              <option value="all">All statuses</option>
              <option value="awaiting_approval">Awaiting Approval</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
              <option value="escalated">Escalated</option>
              <option value="rejected">Rejected</option>
              <option value="blocked">Blocked</option>
            </select>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              aria-label="Filter by department"
              className="text-[14px] rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-2.5 py-1.5"
            >
              <option value="all">All departments</option>
              {data.departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DCE2E9] text-[13px] font-medium text-[#202B3A]">
                <th className="py-2.5 px-5">Request ID</th>
                <th className="py-2.5 px-3">
                  <button onClick={() => toggleSort('title')} className="inline-flex items-center gap-1 hover:text-[#17263C]">
                    Title <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3">Department</th>
                <th className="py-2.5 px-3">Requester</th>
                <th className="py-2.5 px-3">Priority</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">
                  <button onClick={() => toggleSort('estimatedCost')} className="inline-flex items-center gap-1 hover:text-[#17263C]">
                    Cost <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-5 text-right">Workflow</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE2E9] text-[15px]">
              {filteredRequests.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[14px] text-[#202B3A]">
                    No requests match the current filters.
                  </td>
                </tr>
              ) : (
                filteredRequests.map((r: BusinessRequest) => (
                  <tr
                    key={r.id}
                    className="hover:bg-[#EDF1F5] transition-colors"
                  >
                    <td className="py-3 px-5 font-mono text-[14px] text-[#202B3A] whitespace-nowrap">
                      {r.requestNumber}
                    </td>
                    <td className="py-3 px-3 font-medium text-[#202B3A] max-w-xs truncate">
                      {r.title}
                    </td>
                    <td className="py-3 px-3 text-[14px] text-[#202B3A] whitespace-nowrap">
                      {r.departmentName || r.departmentId}
                    </td>
                    <td className="py-3 px-3 text-[14px] text-[#202B3A] whitespace-nowrap">
                      {r.requesterName}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <PriorityText priority={r.priority} />
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusLabel status={r.status} />
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[14px] text-[#202B3A] whitespace-nowrap">
                      {formatCurrency(r.estimatedCost, r.currency)}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      {r.workflowId && (
                        <button
                          onClick={() => navigate(`/workflows/${r.workflowId}`)}
                          className="inline-flex items-center gap-1 text-[14px] font-medium text-[#202B3A] hover:underline"
                        >
                          Open <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
