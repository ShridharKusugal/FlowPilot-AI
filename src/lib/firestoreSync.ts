import { doc, writeBatch } from 'firebase/firestore';
import { auth, db } from './firebase.ts';
import type { WorkspaceData } from '../context/DataContext.tsx';
import type { UserRole } from '../types/domain.ts';

const MAX_BATCH_OPS = 400;
const VALID_ROLES = new Set<UserRole>([
  'employee',
  'department_manager',
  'finance_manager',
  'procurement_officer',
  'director',
  'administrator',
]);
const VALID_REQUEST_TYPES = new Set([
  'procurement',
  'it_access',
  'software_license',
  'travel',
  'hiring',
  'facilities',
  'vendor_onboarding',
  'other',
]);
const VALID_REQUEST_STATUSES = new Set([
  'draft',
  'submitted',
  'in_review',
  'awaiting_approval',
  'in_progress',
  'completed',
  'rejected',
  'blocked',
  'escalated',
  'clarification_needed',
]);
const VALID_WORKFLOW_STATUSES = new Set([
  'pending',
  'active',
  'awaiting_approval',
  'completed',
  'blocked',
  'rejected',
  'escalated',
]);
const VALID_TASK_STATUSES = new Set([
  'pending',
  'active',
  'awaiting_approval',
  'completed',
  'blocked',
  'rejected',
  'escalated',
  'skipped',
  'cancelled',
]);
const VALID_APPROVAL_STATUSES = new Set([
  'locked',
  'pending',
  'approved',
  'rejected',
  'clarification_requested',
]);
const VALID_POLICY_RULE_TYPES = new Set([
  'budget_threshold',
  'vendor_verification',
  'budget_check',
  'po_approval_gate',
  'sla_escalation',
  'custom',
]);
const VALID_NOTIF_TYPES = new Set(['info', 'approval', 'warning', 'success', 'error']);
const VALID_PO_STATUSES = new Set(['issued', 'fulfilled', 'cancelled']);
const VALID_QUOTE_STATUSES = new Set(['received', 'shortlisted', 'selected', 'rejected']);
const VALID_EVAL_RESULTS = new Set(['pass', 'fail', 'warning', 'info']);
const VALID_PRIORITIES = new Set(['low', 'medium', 'high', 'critical']);
const VALID_CURRENCIES = new Set(['INR', 'USD', 'EUR', 'GBP']);

function safeId(raw: string | undefined | null, fallbackPrefix: string, idx: number): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return cleaned.length >= 1 ? cleaned : `${fallbackPrefix}-${idx + 1}`;
}

function safeStr(val: unknown, fallback: string, minLen: number, maxLen: number): string {
  const s = String(val ?? '').trim();
  const base = s.length >= minLen ? s : fallback;
  return base.slice(0, maxLen);
}

function optStr(val: unknown, maxLen: number): string | undefined {
  if (val === undefined || val === null) return undefined;
  const s = String(val).trim();
  if (!s) return undefined;
  return s.slice(0, maxLen);
}

function safeNum(val: unknown, fallback = 0, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function safeIso(val: unknown, fallbackIso: string): string {
  const raw = String(val ?? '').trim();
  if (!raw) return fallbackIso;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return fallbackIso;
  return parsed.toISOString();
}

function safeStrList(val: unknown, maxItems: number): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => String(item ?? '').trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, maxItems);
}

function stripUndefined(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function normalizeNotificationType(raw: unknown): string {
  const s = String(raw || '').toLowerCase();
  if (VALID_NOTIF_TYPES.has(s)) return s;
  if (s.includes('approv')) return 'approval';
  if (s.includes('warn') || s.includes('escalat') || s.includes('sla')) return 'warning';
  if (s.includes('err') || s.includes('reject') || s.includes('fail')) return 'error';
  if (s.includes('success') || s.includes('complet')) return 'success';
  return 'info';
}

function normalizeRole(raw: unknown): UserRole {
  const s = String(raw || 'employee') as UserRole;
  return VALID_ROLES.has(s) ? s : 'employee';
}

export interface FirestoreSyncResult {
  totalWritten: number;
  batchCount: number;
  collections: Record<string, number>;
  syncedAt: string;
}

interface PendingOp {
  collection: string;
  id: string;
  data: Record<string, unknown>;
}

/**
 * Copies the live SQLite workspace snapshot into Firebase Firestore using
 * chunked atomic writeBatch calls so all collections appear in the Database tab.
 * Requires an active verified Firebase Auth session for the administrator.
 */
export async function syncWorkspaceToFirestore(
  data: WorkspaceData,
  fallbackActor: { uid: string; email: string; displayName: string; role: string }
): Promise<FirestoreSyncResult> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) {
    throw new Error(
      'Please sign in with Google (Administrator account) before syncing records to Firebase Firestore.'
    );
  }

  const now = new Date().toISOString();
  const actorUid = safeId(fbUser.uid, 'admin', 0);
  const ops: PendingOp[] = [];
  const counts: Record<string, number> = {};

  const enqueue = (collectionName: string, id: string, rawDoc: Record<string, unknown>) => {
    ops.push({ collection: collectionName, id, data: stripUndefined(rawDoc) });
    counts[collectionName] = (counts[collectionName] || 0) + 1;
  };

  // Build quick lookup maps so child docs receive denormalized ownerUid/requesterUid
  const requestOwnerMap = new Map<string, string>();
  const workflowOwnerMap = new Map<string, string>();

  // 1. Organisation Settings
  const s = data.settings;
  const currency = s && VALID_CURRENCIES.has(s.currency) ? s.currency : 'INR';
  enqueue('org_settings', 'default', {
    orgName: safeStr(s?.orgName, 'TechNova Solutions', 1, 120),
    tagline: optStr(s?.tagline || 'From Business Intent to Intelligent Execution.', 200),
    currency,
    slaDefaultHours: safeNum(s?.slaDefaultHours, 48, 1, 720),
    demoSeeded: Boolean(s?.demoSeeded ?? true),
    autoEscalate: Boolean(s?.autoEscalate ?? true),
    requireVendorVerification: Boolean(s?.requireVendorVerification ?? true),
    updatedAt: safeIso(s?.updatedAt, now),
  });

  // 2. Departments
  data.departments.forEach((d, idx) => {
    const id = safeId(d.id || d.code, 'dept', idx);
    enqueue('departments', id, {
      name: safeStr(d.name, id, 1, 100),
      code: safeStr(d.code || id, 'DEP', 2, 20),
      headName: optStr(d.headName, 120),
      headUid: optStr(d.headUid ? safeId(d.headUid, 'usr', idx) : undefined, 128),
      allocatedBudget: safeNum(d.allocatedBudget, 0, 0),
      reservedBudget: safeNum(d.reservedBudget, 0, 0),
      spentBudget: safeNum(d.spentBudget, 0, 0),
      slaHours: safeNum(d.slaHours, 48, 1, 720),
      active: d.active !== false,
      createdAt: safeIso(d.createdAt, now),
      updatedAt: safeIso(d.updatedAt, now),
    });
  });

  // 3. Users (private admin profile + SQLite users)
  enqueue('users', actorUid, {
    uid: actorUid,
    email: safeStr(fbUser.email || fallbackActor.email, 'admin@example.com', 3, 200),
    displayName: safeStr(fbUser.displayName || fallbackActor.displayName, 'Administrator', 1, 120),
    role: 'administrator',
    departmentId: 'ADM',
    title: 'Platform Administrator',
    active: true,
    createdAt: now,
    updatedAt: now,
  });

  const seenDirUids = new Set<string>();
  data.directory.forEach((m, idx) => {
    const uid = safeId(m.uid, 'usr', idx);
    if (seenDirUids.has(uid)) return;
    seenDirUids.add(uid);
    enqueue('user_directory', uid, {
      uid,
      displayName: safeStr(m.displayName, 'Team Member', 1, 120),
      role: normalizeRole(m.role),
      departmentId: safeId(m.departmentId, 'ADM', idx),
      title: optStr(m.title, 120),
      active: m.active !== false,
      isDemo: Boolean(m.isDemo),
      updatedAt: safeIso(m.updatedAt, now),
    });
  });

  if (!seenDirUids.has(actorUid)) {
    enqueue('user_directory', actorUid, {
      uid: actorUid,
      displayName: safeStr(fbUser.displayName || fallbackActor.displayName, 'Administrator', 1, 120),
      role: 'administrator',
      departmentId: 'ADM',
      title: 'Platform Administrator',
      active: true,
      isDemo: false,
      updatedAt: now,
    });
  }

  // 4. Policies & Policy Versions
  const policyIdMap = new Map<string, string>();
  data.policies.forEach((p, idx) => {
    const id = safeId(p.id || p.code, 'pol', idx);
    policyIdMap.set(p.id, id);
    const ruleType = VALID_POLICY_RULE_TYPES.has(p.ruleType) ? p.ruleType : 'custom';
    enqueue('policies', id, {
      code: safeStr(p.code, `POL-${String(idx + 1).padStart(3, '0')}`, 3, 30),
      title: safeStr(p.title, 'Governance Policy', 3, 180),
      category: safeStr(p.category, 'Governance', 2, 80),
      description: safeStr(p.description, 'Corporate governance policy rule.', 5, 4000),
      excerpt: optStr(p.excerpt || p.description, 600),
      ruleType,
      thresholdMin: p.thresholdMin != null ? safeNum(p.thresholdMin, 0, 0) : undefined,
      thresholdMax: p.thresholdMax != null ? safeNum(p.thresholdMax, 999999999, 0) : undefined,
      requiredRoles: safeStrList(p.requiredRoles, 6),
      version: safeNum(p.version, 1, 1),
      active: p.active !== false,
      documentName: optStr(p.documentName, 200),
      createdByUid: safeStr(p.createdByUid || actorUid, actorUid, 1, 128),
      createdAt: safeIso(p.createdAt, now),
      updatedAt: safeIso(p.updatedAt, now),
    });
  });

  data.policyVersions.forEach((pv, idx) => {
    const id = safeId(pv.id, 'pver', idx);
    enqueue('policy_versions', id, {
      policyId: policyIdMap.get(pv.policyId) || safeId(pv.policyId, 'pol', idx),
      code: safeStr(pv.code, 'POL-001', 3, 30),
      version: safeNum(pv.version, 1, 1),
      title: safeStr(pv.title, 'Policy Version', 3, 180),
      description: safeStr(pv.description, 'Snapshot', 1, 4000),
      changedByUid: safeStr(pv.changedByUid || actorUid, actorUid, 1, 128),
      changedByName: optStr(pv.changedByName, 120),
      createdAt: safeIso(pv.createdAt, now),
    });
  });

  // 5. Vendors
  data.vendors.forEach((v, idx) => {
    const id = safeId(v.id || v.code, 'vnd', idx);
    const verificationStatus = ['verified', 'pending', 'rejected'].includes(v.verificationStatus)
      ? v.verificationStatus
      : 'pending';
    const registrationStatus = ['registered', 'unregistered'].includes(v.registrationStatus)
      ? v.registrationStatus
      : 'registered';
    enqueue('vendors', id, {
      code: safeStr(v.code || id, 'VND', 2, 40),
      name: safeStr(v.name, 'Registered Vendor', 2, 150),
      category: safeStr(v.category, 'General', 2, 80),
      contactName: optStr(v.contactName, 120),
      contactEmail: optStr(v.contactEmail, 180),
      phone: optStr(v.phone, 40),
      verificationStatus,
      registrationStatus,
      active: v.active !== false,
      rating: safeNum(v.rating, 4, 0, 5),
      totalOrders: v.totalOrders != null ? safeNum(v.totalOrders, 0, 0) : undefined,
      notes: optStr(v.notes, 1000),
      createdAt: safeIso(v.createdAt, now),
      updatedAt: safeIso(v.updatedAt, now),
    });
  });

  // 6. Workflow Templates
  data.templates.forEach((t, idx) => {
    const id = safeId(t.id, 'tpl', idx);
    enqueue('workflow_templates', id, {
      name: safeStr(t.name, 'Standard Workflow', 2, 160),
      requestType: safeStr(t.requestType, 'procurement', 2, 60),
      departmentId: optStr(t.departmentId, 128),
      description: optStr(t.description, 600),
      stagesCount: safeNum(t.stagesCount, 1, 1, 20),
      slaHours: safeNum(t.slaHours, 48, 1, 720),
      active: t.active !== false,
      createdAt: safeIso(t.createdAt, now),
      updatedAt: safeIso(t.updatedAt, now),
    });
  });

  // 7. Requests
  data.requests.forEach((r, idx) => {
    const id = safeId(r.id || r.requestNumber, 'req', idx);
    const requesterUid = safeStr(r.requesterUid || actorUid, actorUid, 1, 128);
    requestOwnerMap.set(r.id, requesterUid);
    requestOwnerMap.set(id, requesterUid);
    enqueue('requests', id, {
      requestNumber: safeStr(r.requestNumber, `REQ-${idx + 1}`, 3, 40),
      title: safeStr(r.title, 'Business Request', 3, 200),
      description: optStr(r.description, 3000),
      rawText: optStr(r.rawText, 4000),
      requestType: VALID_REQUEST_TYPES.has(r.requestType) ? r.requestType : 'other',
      departmentId: safeId(r.departmentId, 'ADM', idx),
      departmentName: optStr(r.departmentName, 100),
      requesterUid,
      requesterName: safeStr(r.requesterName, 'Employee', 1, 120),
      priority: VALID_PRIORITIES.has(r.priority) ? r.priority : 'medium',
      status: VALID_REQUEST_STATUSES.has(r.status) ? r.status : 'submitted',
      estimatedCost: safeNum(r.estimatedCost, 0, 0),
      currency: safeStr(r.currency || 'INR', 'INR', 3, 10),
      quantity: r.quantity != null ? safeNum(r.quantity, 1, 0) : undefined,
      itemSpecs: optStr(r.itemSpecs, 1000),
      requiredDate: optStr(r.requiredDate, 40),
      justification: optStr(r.justification, 1500),
      preferredVendorId: optStr(r.preferredVendorId, 128),
      missingInfo: safeStrList(r.missingInfo, 10),
      aiExtracted: Boolean(r.aiExtracted),
      workflowId: optStr(r.workflowId ? safeId(r.workflowId, 'wf', idx) : undefined, 128),
      slaDeadline: optStr(r.slaDeadline, 50),
      isDemo: Boolean(r.isDemo),
      createdAt: safeIso(r.createdAt, now),
      updatedAt: safeIso(r.updatedAt, now),
    });
  });

  // 8. Workflows
  data.workflows.forEach((w, idx) => {
    const id = safeId(w.id || w.workflowNumber, 'wf', idx);
    const reqId = safeId(w.requestId, 'req', idx);
    const ownerUid = safeStr(w.ownerUid || requestOwnerMap.get(w.requestId) || actorUid, actorUid, 1, 128);
    workflowOwnerMap.set(w.id, ownerUid);
    workflowOwnerMap.set(id, ownerUid);
    enqueue('workflows', id, {
      workflowNumber: safeStr(w.workflowNumber, `WF-${idx + 1}`, 3, 40),
      requestId: reqId,
      requestNumber: optStr(w.requestNumber, 40),
      name: safeStr(w.name, 'Business Workflow', 2, 200),
      departmentId: safeId(w.departmentId, 'ADM', idx),
      ownerUid,
      status: VALID_WORKFLOW_STATUSES.has(w.status) ? w.status : 'active',
      currentStage: optStr(w.currentStage, 120),
      totalTasks: safeNum(w.totalTasks, 0, 0),
      completedTasks: safeNum(w.completedTasks, 0, 0),
      slaDeadline: optStr(w.slaDeadline, 50),
      isDemo: Boolean(w.isDemo),
      createdAt: safeIso(w.createdAt, now),
      updatedAt: safeIso(w.updatedAt, now),
    });
  });

  // 9. Workflow Tasks
  data.workflowTasks.forEach((t, idx) => {
    const id = safeId(t.id, 'task', idx);
    const wfId = safeId(t.workflowId, 'wf', idx);
    const reqId = safeId(t.requestId, 'req', idx);
    const ownerUid = workflowOwnerMap.get(t.workflowId) || requestOwnerMap.get(t.requestId) || actorUid;
    const taskType = ['automated', 'human_approval', 'department_task'].includes(t.taskType)
      ? t.taskType
      : 'department_task';
    const status = VALID_TASK_STATUSES.has(t.status) ? t.status : 'pending';
    enqueue('workflow_tasks', id, {
      workflowId: wfId,
      requestId: reqId,
      ownerUid,
      key: safeStr(t.key, `stage_${idx + 1}`, 1, 60),
      title: safeStr(t.title, 'Workflow Task', 2, 160),
      description: optStr(t.description, 1000),
      taskType,
      departmentId: safeId(t.departmentId, 'ADM', idx),
      assignedRole: safeStr(t.assignedRole, 'employee', 2, 60),
      assigneeUid: optStr(t.assigneeUid ? safeId(t.assigneeUid, 'usr', idx) : undefined, 128),
      assigneeName: optStr(t.assigneeName, 120),
      dependencies: safeStrList(t.dependencies, 8),
      status,
      expectedHours: safeNum(t.expectedHours, 1, 0),
      actualHours: t.actualHours != null ? safeNum(t.actualHours, 0, 0) : undefined,
      slaDeadline: optStr(t.slaDeadline, 50),
      policyRefs: safeStrList(t.policyRefs, 6),
      executionResult: optStr(t.executionResult, 1500),
      order: safeNum(t.order, idx + 1, 0),
      posX: t.posX != null ? safeNum(t.posX, 0, -5000, 10000) : undefined,
      posY: t.posY != null ? safeNum(t.posY, 0, -5000, 10000) : undefined,
      createdAt: safeIso(t.createdAt, now),
      updatedAt: safeIso(t.updatedAt, now),
    });
  });

  // 10. Approvals
  data.approvals.forEach((a, idx) => {
    const id = safeId(a.id, 'apr', idx);
    const reqId = safeId(a.requestId, 'req', idx);
    const requesterUid = optStr(a.requesterUid || requestOwnerMap.get(a.requestId) || actorUid, 128);
    enqueue('approvals', id, {
      workflowId: safeId(a.workflowId, 'wf', idx),
      taskId: safeId(a.taskId, 'task', idx),
      requestId: reqId,
      requestNumber: optStr(a.requestNumber, 40),
      requestTitle: optStr(a.requestTitle, 200),
      departmentId: optStr(a.departmentId, 128),
      requesterUid,
      estimatedCost: a.estimatedCost != null ? safeNum(a.estimatedCost, 0, 0) : undefined,
      currency: optStr(a.currency, 10),
      requiredRole: safeStr(a.requiredRole, 'department_manager', 2, 60),
      stageName: safeStr(a.stageName, 'Approval Stage', 2, 120),
      stageOrder: a.stageOrder != null ? safeNum(a.stageOrder, idx + 1, 0) : undefined,
      status: VALID_APPROVAL_STATUSES.has(a.status) ? a.status : 'pending',
      policyRefs: safeStrList(a.policyRefs, 6),
      approverUid: optStr(a.approverUid, 128),
      approverName: optStr(a.approverName, 120),
      decisionComment: optStr(a.decisionComment, 1000),
      previousState: optStr(a.previousState, 60),
      newState: optStr(a.newState, 60),
      createdAt: safeIso(a.createdAt, now),
      updatedAt: safeIso(a.updatedAt, now),
    });
  });

  // 11. Policy Evaluations
  data.policyEvaluations.forEach((ev, idx) => {
    const id = safeId(ev.id, 'peval', idx);
    const reqId = safeId(ev.requestId, 'req', idx);
    enqueue('policy_evaluations', id, {
      requestId: reqId,
      ownerUid: requestOwnerMap.get(ev.requestId) || actorUid,
      policyId: optStr(ev.policyId ? safeId(ev.policyId, 'pol', idx) : undefined, 128),
      policyCode: safeStr(ev.policyCode, 'POL-001', 3, 30),
      policyTitle: optStr(ev.policyTitle, 180),
      result: VALID_EVAL_RESULTS.has(ev.result) ? ev.result : 'info',
      reason: safeStr(ev.reason, 'Evaluated against policy rule.', 1, 1000),
      evidence: optStr(ev.evidence, 1000),
      evaluatedBy: safeStr(ev.evaluatedBy, 'FlowPilot Policy Engine', 1, 120),
      evaluatedByUid: safeStr(ev.evaluatedByUid || actorUid, actorUid, 1, 128),
      createdAt: safeIso(ev.createdAt, now),
    });
  });

  // 12. Vendor Quotations
  data.quotations.forEach((q, idx) => {
    const id = safeId(q.id, 'qt', idx);
    const reqId = safeId(q.requestId, 'req', idx);
    enqueue('vendor_quotations', id, {
      vendorId: safeId(q.vendorId, 'vnd', idx),
      vendorName: safeStr(q.vendorName, 'Vendor', 1, 150),
      requestId: reqId,
      ownerUid: requestOwnerMap.get(q.requestId) || actorUid,
      itemSummary: optStr(q.itemSummary, 500),
      amount: safeNum(q.amount, 0, 0),
      currency: optStr(q.currency || 'INR', 10),
      deliveryDays: safeNum(q.deliveryDays, 7, 0),
      selected: Boolean(q.selected),
      status: VALID_QUOTE_STATUSES.has(q.status) ? q.status : 'received',
      createdAt: safeIso(q.createdAt, now),
    });
  });

  // 13. Purchase Orders
  data.purchaseOrders.forEach((po, idx) => {
    const id = safeId(po.id || po.poNumber, 'po', idx);
    const reqId = safeId(po.requestId, 'req', idx);
    const wfId = safeId(po.workflowId, 'wf', idx);
    enqueue('purchase_orders', id, {
      poNumber: safeStr(po.poNumber, `PO-${idx + 1}`, 3, 40),
      requestId: reqId,
      workflowId: wfId,
      ownerUid: workflowOwnerMap.get(po.workflowId) || requestOwnerMap.get(po.requestId) || actorUid,
      vendorId: safeId(po.vendorId, 'vnd', idx),
      vendorName: safeStr(po.vendorName, 'Vendor', 1, 150),
      departmentId: optStr(po.departmentId, 128),
      totalAmount: safeNum(po.totalAmount, 0, 0),
      currency: optStr(po.currency || 'INR', 10),
      itemsSummary: optStr(po.itemsSummary, 1000),
      approvedBySummary: optStr(po.approvedBySummary, 500),
      idempotencyKey: safeStr(po.idempotencyKey || `po-${wfId}-${reqId}`, `po-${id}`, 3, 128),
      status: VALID_PO_STATUSES.has(po.status) ? po.status : 'issued',
      issuedByUid: safeStr(po.issuedByUid || actorUid, actorUid, 1, 128),
      createdAt: safeIso(po.createdAt, now),
    });
  });

  // 14. Execution Logs
  data.executionLogs.forEach((log, idx) => {
    const id = safeId(log.id, 'log', idx);
    const ownerUid =
      (log.workflowId && workflowOwnerMap.get(log.workflowId)) ||
      (log.requestId && requestOwnerMap.get(log.requestId)) ||
      actorUid;
    enqueue('execution_logs', id, {
      requestId: optStr(log.requestId ? safeId(log.requestId, 'req', idx) : undefined, 128),
      workflowId: optStr(log.workflowId ? safeId(log.workflowId, 'wf', idx) : undefined, 128),
      taskId: optStr(log.taskId ? safeId(log.taskId, 'task', idx) : undefined, 128),
      ownerUid,
      eventType: safeStr(log.eventType, 'EVENT', 2, 80),
      actorUid: safeStr(log.actorUid || actorUid, actorUid, 1, 128),
      actorName: safeStr(log.actorName, 'System', 1, 120),
      actorRole: optStr(log.actorRole, 60),
      departmentId: optStr(log.departmentId, 128),
      description: safeStr(log.description, 'Execution event recorded.', 1, 1200),
      previousState: optStr(log.previousState, 80),
      newState: optStr(log.newState, 80),
      policyRef: optStr(log.policyRef, 120),
      createdAt: safeIso(log.createdAt, now),
    });
  });

  // 15. Bottlenecks
  data.bottlenecks.forEach((b, idx) => {
    const id = safeId(b.id, 'bn', idx);
    const severity = ['low', 'medium', 'high', 'critical'].includes(b.severity) ? b.severity : 'medium';
    const status = ['open', 'investigating', 'resolved'].includes(b.status) ? b.status : 'open';
    enqueue('bottlenecks', id, {
      workflowId: optStr(b.workflowId ? safeId(b.workflowId, 'wf', idx) : undefined, 128),
      requestId: optStr(b.requestId ? safeId(b.requestId, 'req', idx) : undefined, 128),
      taskId: optStr(b.taskId ? safeId(b.taskId, 'task', idx) : undefined, 128),
      taskTitle: safeStr(b.taskTitle, 'Delayed Stage', 2, 160),
      departmentId: safeStr(b.departmentId, 'ADM', 1, 128),
      expectedHours: safeNum(b.expectedHours, 1, 0),
      actualHours: safeNum(b.actualHours, 1, 0),
      delayHours: safeNum(b.delayHours, 0, -1000, 10000),
      severity,
      explanation: safeStr(b.explanation, 'Observed SLA delay.', 1, 1200),
      status,
      createdAt: safeIso(b.createdAt, now),
    });
  });

  // 16. Recommendations
  data.recommendations.forEach((r, idx) => {
    const id = safeId(r.id, 'rec', idx);
    const source = r.source === 'ai_analysis' ? 'ai_analysis' : 'rule_engine';
    const status = ['open', 'acknowledged', 'implemented'].includes(r.status) ? r.status : 'open';
    enqueue('recommendations', id, {
      bottleneckId: optStr(r.bottleneckId ? safeId(r.bottleneckId, 'bn', idx) : undefined, 128),
      departmentId: optStr(r.departmentId, 128),
      title: safeStr(r.title, 'Process Improvement', 2, 200),
      evidence: safeStr(r.evidence, 'Recorded workflow execution evidence.', 1, 1200),
      recommendation: safeStr(r.recommendation, 'Streamline approval routing.', 1, 1500),
      impactEstimate: optStr(r.impactEstimate, 200),
      source,
      status,
      createdAt: safeIso(r.createdAt, now),
    });
  });

  // 17. Notifications
  data.notifications.forEach((n, idx) => {
    const id = safeId(n.id, 'notif', idx);
    enqueue('notifications', id, {
      recipientUid: safeStr(n.recipientUid === 'all' ? actorUid : n.recipientUid || actorUid, actorUid, 1, 128),
      recipientRole: optStr(n.recipientRole, 60),
      title: safeStr(n.title, 'Workflow Notification', 1, 160),
      message: safeStr(n.message, 'Status updated.', 1, 600),
      type: normalizeNotificationType(n.type),
      requestId: optStr(n.requestId, 128),
      workflowId: optStr(n.workflowId, 128),
      read: Boolean(n.read),
      createdAt: safeIso(n.createdAt, now),
    });
  });

  // Commit in chunked batches (<= 400 ops each)
  let batchCount = 0;
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const chunk = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const op of chunk) {
      batch.set(doc(db, op.collection, op.id), op.data);
    }
    await batch.commit();
    batchCount += 1;
  }

  return {
    totalWritten: ops.length,
    batchCount,
    collections: counts,
    syncedAt: now,
  };
}
