import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_ROLES,
  getAuthDb,
  hashPassword,
  logAudit,
  type AuthUserRecord,
  type UserRole,
} from './authDb.ts';
import { ensureWorkflowDb, getDeptNameMap } from './workflowDb.ts';

const DATASET_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/flowpilot_technova_demo_dataset_b6462ac3.json'
);

interface RawDataset {
  dataset_name: string;
  version: string;
  timezone: string;
  currency: string;
  demo_only: boolean;
  departments: Array<{ id: string; name: string; budget: number; spent: number }>;
  users: Array<{ id: string; name: string; email: string; role: string; department_id: string }>;
  policies: Array<{ id: string; name: string; version: number; rule: string; status: string }>;
  vendors: Array<{ id: string; name: string; status: string; categories: string[]; rating: number | null }>;
  workflow_templates: Array<{ id: string; name: string; stages: string[] }>;
  requests: Array<{
    id: string;
    workflow_id: string;
    title: string;
    description: string;
    department_id: string;
    requester_id: string;
    estimated_amount: number;
    currency: string;
    priority: string;
    status: string;
    template_id: string;
    created_at: string;
    updated_at: string;
    is_demo: boolean;
  }>;
  workflows: Array<{
    id: string;
    request_id: string;
    template_id: string;
    status: string;
    current_stage_order: number | null;
    total_stages: number;
    completed_stages: number;
    is_demo: boolean;
  }>;
  tasks: Array<{
    id: string;
    workflow_id: string;
    stage_order: number;
    name: string;
    department_id: string;
    assigned_role: string;
    assignee_id: string;
    status: string;
    started_at: string | null;
    completed_at: string | null;
    due_at: string | null;
    sla_hours: number;
    is_demo: boolean;
  }>;
  approvals: Array<{
    id: string;
    workflow_id: string;
    stage: string;
    approver_id: string;
    status: string;
    assigned_at: string;
    decision_at: string | null;
    comment: string | null;
    is_demo: boolean;
  }>;
  policy_evaluations: Array<{
    id: string;
    workflow_id: string;
    policy_id: string;
    result: string;
    explanation: string;
    is_demo: boolean;
  }>;
  quotations: Array<{
    id: string;
    workflow_id: string;
    vendor_id: string;
    amount: number;
    currency: string;
    delivery_days: number;
    status: string;
    validity_days: number;
    is_demo: boolean;
  }>;
  purchase_orders: Array<{
    id: string;
    workflow_id: string;
    vendor_id: string;
    amount: number;
    status: string;
    is_demo: boolean;
  }>;
  execution_logs: Array<{
    id: string;
    workflow_id: string;
    event_type: string;
    description: string;
    actor_id: string;
    created_at: string;
    is_demo: boolean;
  }>;
  notifications: Array<{
    id: string;
    user_id: string;
    workflow_id: string;
    type: string;
    message: string;
    read: boolean;
    is_demo: boolean;
  }>;
}

export interface TableCountEntry {
  table: string;
  label: string;
  total: number;
  demo: number;
  production: number;
}

export interface ValidationReport {
  passed: boolean;
  foreignKeyErrors: Array<{ table: string; rowid: number; parent: string; fkid: number }>;
  consistencyWarnings: string[];
  checkedAt: string;
}

function loadDatasetFile(): RawDataset {
  if (!fs.existsSync(DATASET_PATH)) {
    throw new Error(`Demo dataset file not found at ${DATASET_PATH}`);
  }
  const raw = fs.readFileSync(DATASET_PATH, 'utf-8');
  return JSON.parse(raw) as RawDataset;
}

function slugifyTaskKey(name: string, order: number): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug || `stage_${order}`;
}

function mapPolicyMeta(id: string): {
  category: string;
  ruleType: string;
  thresholdMin: number | null;
  thresholdMax: number | null;
  requiredRoles: UserRole[];
} {
  switch (id) {
    case 'POL-001':
      return {
        category: 'Approval Threshold',
        ruleType: 'budget_threshold',
        thresholdMin: 0,
        thresholdMax: 24999,
        requiredRoles: ['department_manager'],
      };
    case 'POL-002':
      return {
        category: 'Approval Threshold',
        ruleType: 'budget_threshold',
        thresholdMin: 25000,
        thresholdMax: 100000,
        requiredRoles: ['department_manager', 'finance_manager'],
      };
    case 'POL-003':
      return {
        category: 'Approval Threshold',
        ruleType: 'budget_threshold',
        thresholdMin: 100001,
        thresholdMax: null,
        requiredRoles: ['department_manager', 'finance_manager', 'director'],
      };
    case 'POL-004':
      return {
        category: 'Vendor Governance',
        ruleType: 'vendor_verification',
        thresholdMin: null,
        thresholdMax: null,
        requiredRoles: ['procurement_officer'],
      };
    case 'POL-005':
      return {
        category: 'Budget Control',
        ruleType: 'budget_check',
        thresholdMin: null,
        thresholdMax: null,
        requiredRoles: ['finance_manager'],
      };
    case 'POL-006':
      return {
        category: 'Procurement Control',
        ruleType: 'po_approval_gate',
        thresholdMin: null,
        thresholdMax: null,
        requiredRoles: ['department_manager', 'finance_manager', 'director'],
      };
    case 'POL-007':
      return {
        category: 'SLA & Escalation',
        ruleType: 'sla_escalation',
        thresholdMin: null,
        thresholdMax: null,
        requiredRoles: ['administrator'],
      };
    default:
      return {
        category: 'Governance',
        ruleType: 'custom',
        thresholdMin: null,
        thresholdMax: null,
        requiredRoles: [],
      };
  }
}

function mapVendorVerification(status: string): 'verified' | 'pending' | 'rejected' {
  if (status === 'verified') return 'verified';
  if (status === 'rejected') return 'rejected';
  return 'pending';
}

function mapTaskStatus(status: string): 'pending' | 'active' | 'awaiting_approval' | 'completed' | 'rejected' {
  if (status === 'completed') return 'completed';
  if (status === 'in_progress' || status === 'active') return 'active';
  if (status === 'awaiting_approval') return 'awaiting_approval';
  if (status === 'rejected' || status === 'failed') return 'rejected';
  return 'pending';
}

function deriveTaskType(name: string): 'automated' | 'human_approval' | 'department_task' {
  const lower = name.toLowerCase();
  if (lower.includes('approval') || lower.includes('authorisation') || lower.includes('authorization')) {
    return 'human_approval';
  }
  if (
    lower.includes('submission') ||
    lower.includes('ai understanding') ||
    lower.includes('purchase order generation') ||
    lower === 'completion'
  ) {
    return 'automated';
  }
  return 'department_task';
}

function deriveTaskPolicyRefs(name: string, estimatedAmount: number): string[] {
  const lower = name.toLowerCase();
  if (lower.includes('submission')) return ['POL-001'];
  if (lower.includes('policy')) {
    return estimatedAmount > 100000 ? ['POL-003', 'POL-004', 'POL-005'] : ['POL-002', 'POL-004', 'POL-005'];
  }
  if (lower.includes('finance')) return ['POL-005', estimatedAmount > 100000 ? 'POL-003' : 'POL-002'];
  if (lower.includes('vendor') || lower.includes('quotation')) return ['POL-004'];
  if (lower.includes('director')) return ['POL-003'];
  if (lower.includes('purchase order')) return ['POL-006', 'POL-004'];
  if (lower.includes('completion') || lower.includes('execution')) return ['POL-007'];
  if (lower.includes('approval')) return estimatedAmount > 100000 ? ['POL-003'] : ['POL-002'];
  return [];
}

function mapTemplateRequestType(templateId: string): string {
  if (templateId === 'TPL-HR') return 'hiring';
  if (templateId === 'TPL-OPERATIONS') return 'facilities';
  return 'procurement';
}

function mapPolicyResult(result: string): 'pass' | 'fail' | 'warning' | 'info' {
  if (result === 'passed' || result === 'pass') return 'pass';
  if (result === 'failed' || result === 'fail') return 'fail';
  if (result === 'warning') return 'warning';
  return 'info';
}

function mapNotificationTitle(type: string): string {
  switch (type) {
    case 'approval_pending':
      return 'Approval Pending';
    case 'vendor_verification_failed':
      return 'Vendor Verification Flagged';
    default:
      return 'Workflow Notification';
  }
}

export function validateDatabaseIntegrity(): ValidationReport {
  const db = ensureWorkflowDb();
  const checkedAt = new Date().toISOString();

  const fkRows = db.prepare('PRAGMA foreign_key_check;').all() as Array<{
    table: string;
    rowid: number;
    parent: string;
    fkid: number;
  }>;

  const consistencyWarnings: string[] = [];

  // Check workflow stage counts vs header status
  const wfRows = db
    .prepare(
      `SELECT
        w.id, w.workflow_number, w.status, w.is_demo,
        (SELECT COUNT(*) FROM wf_tasks t WHERE t.workflow_id = w.id) AS total_tasks,
        (SELECT COUNT(*) FROM wf_tasks t WHERE t.workflow_id = w.id AND t.status = 'completed') AS completed_tasks,
        (SELECT COUNT(*) FROM wf_tasks t WHERE t.workflow_id = w.id AND t.status = 'awaiting_approval') AS awaiting_tasks,
        (SELECT COUNT(*) FROM wf_tasks t WHERE t.workflow_id = w.id AND t.status = 'rejected') AS rejected_tasks
       FROM wf_workflows w`
    )
    .all() as Array<Record<string, unknown>>;

  for (const w of wfRows) {
    const total = Number(w.total_tasks || 0);
    const done = Number(w.completed_tasks || 0);
    const awaiting = Number(w.awaiting_tasks || 0);
    const rejected = Number(w.rejected_tasks || 0);
    const status = String(w.status);
    const wfNum = String(w.workflow_number);

    if (total === 0) {
      consistencyWarnings.push(`${wfNum}: has no linked workflow tasks.`);
    } else if (done > total) {
      consistencyWarnings.push(`${wfNum}: completed tasks (${done}) exceed total tasks (${total}).`);
    } else if (status === 'completed' && done < total) {
      consistencyWarnings.push(`${wfNum}: marked completed with only ${done}/${total} tasks completed.`);
    } else if (status === 'awaiting_approval' && awaiting === 0) {
      consistencyWarnings.push(`${wfNum}: marked awaiting_approval with 0 tasks in awaiting_approval status.`);
    } else if (status === 'rejected' && rejected === 0) {
      consistencyWarnings.push(`${wfNum}: marked rejected with 0 tasks in rejected status.`);
    }
  }

  // Check approval rows point to matching task workflow
  const aprMismatches = db
    .prepare(
      `SELECT a.id, a.workflow_id, a.stage_name, a.status, t.status AS task_status
       FROM wf_approvals a
       INNER JOIN wf_tasks t ON t.id = a.task_id
       WHERE a.is_demo = 1`
    )
    .all() as Array<Record<string, unknown>>;

  for (const a of aprMismatches) {
    const aprStatus = String(a.status);
    const taskStatus = String(a.task_status);
    if (aprStatus === 'pending' && taskStatus !== 'awaiting_approval') {
      consistencyWarnings.push(
        `Approval ${String(a.id)} (${String(a.workflow_id)} · ${String(a.stage_name)}) is "pending" while linked task is "${taskStatus}" (preserved faithfully from source dataset).`
      );
    } else if (aprStatus === 'rejected' && taskStatus !== 'rejected') {
      consistencyWarnings.push(
        `Approval ${String(a.id)} (${String(a.workflow_id)} · ${String(a.stage_name)}) is "rejected" while linked task is "${taskStatus}" (preserved faithfully from source dataset).`
      );
    }
  }

  // Check quotations referencing non-verified vendors
  const unverifiedQuotes = db
    .prepare(
      `SELECT id, request_id, vendor_name, vendor_verification_status
       FROM wf_quotations
       WHERE is_demo = 1 AND vendor_verification_status != 'verified'`
    )
    .all() as Array<Record<string, unknown>>;
  for (const q of unverifiedQuotes) {
    consistencyWarnings.push(
      `Quotation ${String(q.id)} (${String(q.request_id)}) references non-verified vendor "${String(q.vendor_name)}" (${String(q.vendor_verification_status)}) — flagged under POL-004.`
    );
  }

  return {
    passed: fkRows.length === 0,
    foreignKeyErrors: fkRows,
    consistencyWarnings,
    checkedAt,
  };
}

export function getDemoTableCounts(): TableCountEntry[] {
  const db = ensureWorkflowDb();
  const specs: Array<{ table: string; label: string; demoSql?: string }> = [
    { table: 'departments', label: 'Departments' },
    { table: 'users', label: 'Demo Dataset Users (USR-*)', demoSql: "is_demo = 1 AND id LIKE 'USR-%'" },
    { table: 'wf_policies', label: 'Policies' },
    { table: 'wf_vendors', label: 'Vendors' },
    { table: 'wf_workflow_templates', label: 'Workflow Templates' },
    { table: 'wf_requests', label: 'Requests' },
    { table: 'wf_workflows', label: 'Workflows' },
    { table: 'wf_tasks', label: 'Workflow Tasks' },
    { table: 'wf_approvals', label: 'Approvals' },
    { table: 'wf_approval_history', label: 'Approval History' },
    { table: 'wf_policy_evaluations', label: 'Policy Evaluations' },
    { table: 'wf_quotations', label: 'Vendor Quotations' },
    { table: 'wf_purchase_orders', label: 'Purchase Orders' },
    { table: 'wf_execution_logs', label: 'Execution Logs' },
    { table: 'wf_notifications', label: 'Notifications' },
  ];

  return specs.map((s) => {
    const totalRow = db.prepare(`SELECT COUNT(*) AS cnt FROM ${s.table}`).get() as { cnt: number };
    const demoWhere = s.demoSql || 'is_demo = 1';
    const demoRow = db.prepare(`SELECT COUNT(*) AS cnt FROM ${s.table} WHERE ${demoWhere}`).get() as { cnt: number };
    const total = Number(totalRow.cnt || 0);
    const demo = Number(demoRow.cnt || 0);
    return {
      table: s.table,
      label: s.label,
      total,
      demo,
      production: Math.max(0, total - demo),
    };
  });
}

export function getDemoDataStatus() {
  const db = ensureWorkflowDb();
  let datasetInfo: { name: string; version: string; currency: string; timezone: string; sourceCounts: Record<string, number> } | null = null;
  try {
    const ds = loadDatasetFile();
    datasetInfo = {
      name: ds.dataset_name,
      version: ds.version,
      currency: ds.currency,
      timezone: ds.timezone,
      sourceCounts: {
        departments: ds.departments.length,
        users: ds.users.length,
        policies: ds.policies.length,
        vendors: ds.vendors.length,
        workflow_templates: ds.workflow_templates.length,
        requests: ds.requests.length,
        workflows: ds.workflows.length,
        tasks: ds.tasks.length,
        approvals: ds.approvals.length,
        policy_evaluations: ds.policy_evaluations.length,
        quotations: ds.quotations.length,
        purchase_orders: ds.purchase_orders.length,
        execution_logs: ds.execution_logs.length,
        notifications: ds.notifications.length,
      },
    };
  } catch {
    datasetInfo = null;
  }

  const counts = getDemoTableCounts();
  const wfEntry = counts.find((c) => c.table === 'wf_workflows');
  const datasetLoaded = Boolean(wfEntry && wfEntry.demo > 0);

  const lastRunRow = db
    .prepare('SELECT id, dataset_name, version, action, actor_user_id, summary_json, created_at FROM wf_demo_seed_runs ORDER BY created_at DESC LIMIT 1')
    .get() as Record<string, unknown> | undefined;

  const lastRun = lastRunRow
    ? {
        id: String(lastRunRow.id),
        datasetName: String(lastRunRow.dataset_name),
        version: String(lastRunRow.version),
        action: String(lastRunRow.action),
        actorUserId: lastRunRow.actor_user_id ? String(lastRunRow.actor_user_id) : null,
        summary: JSON.parse(String(lastRunRow.summary_json || '{}')) as Record<string, unknown>,
        createdAt: String(lastRunRow.created_at),
      }
    : null;

  const validation = validateDatabaseIntegrity();

  return {
    datasetLoaded,
    datasetInfo,
    counts,
    lastRun,
    validation,
  };
}

export function loadTechNovaDemoDataset(actor: AuthUserRecord, ipAddress?: string) {
  const ds = loadDatasetFile();
  const db = ensureWorkflowDb();
  const now = new Date().toISOString();

  const skippedNonDemo: string[] = [];
  const upserted: Record<string, number> = {
    departments: 0,
    users: 0,
    policies: 0,
    vendors: 0,
    workflow_templates: 0,
    requests: 0,
    workflows: 0,
    tasks: 0,
    approvals: 0,
    approval_history: 0,
    policy_evaluations: 0,
    quotations: 0,
    purchase_orders: 0,
    execution_logs: 0,
    notifications: 0,
  };

  // Helper: returns true if a non-demo row owns this PK/unique key (MUST SKIP to protect production data)
  const isProtectedNonDemo = (table: string, col: string, val: string): boolean => {
    const row = db.prepare(`SELECT is_demo FROM ${table} WHERE ${col} = ? LIMIT 1`).get(val) as
      | { is_demo: number }
      | undefined;
    return Boolean(row && Number(row.is_demo) === 0);
  };

  const validDeptIds = new Set<string>();
  const validUserMap = new Map<string, { id: string; name: string; role: UserRole; deptId: string }>();
  const validPolicyMap = new Map<string, { id: string; title: string }>();
  const validVendorMap = new Map<string, { id: string; name: string; status: 'verified' | 'pending' | 'rejected'; rating: number | null }>();
  const validRequestIds = new Set<string>();
  const validWorkflowMap = new Map<string, { id: string; requestId: string; estimatedAmount: number; currency: string; deptId: string }>();

  // Cache random scrypt password hash per newly inserted demo user (never plaintext!)
  const demoHash = hashPassword(crypto.randomBytes(24).toString('base64url'));

  db.exec('BEGIN');
  try {
    // 1. Departments
    const upsertDept = db.prepare(`
      INSERT INTO departments (id, code, name, sla_hours, active, budget, spent, is_demo, created_at, updated_at)
      VALUES (?, ?, ?, 48, 1, ?, ?, 1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        budget = excluded.budget,
        spent = excluded.spent,
        active = 1,
        updated_at = excluded.updated_at
      WHERE departments.is_demo = 1
    `);

    for (const d of ds.departments) {
      if (isProtectedNonDemo('departments', 'id', d.id) || isProtectedNonDemo('departments', 'code', d.id)) {
        skippedNonDemo.push(`departments:${d.id}`);
        continue;
      }
      upsertDept.run(d.id, d.id, d.name, d.budget, d.spent, now, now);
      validDeptIds.add(d.id);
      upserted.departments += 1;
    }

    // Also include existing active dept IDs for FK awareness
    const allDepts = db.prepare('SELECT id FROM departments').all() as Array<{ id: string }>;
    for (const r of allDepts) validDeptIds.add(String(r.id));

    // 2. Users + user_roles
    const upsertUser = db.prepare(`
      INSERT INTO users (
        id, email, password_hash, full_name, department_id, phone, title,
        auth_provider, is_active, is_demo, terms_accepted_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, NULL, ?, 'demo', 1, 1, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        full_name = excluded.full_name,
        department_id = excluded.department_id,
        title = excluded.title,
        is_active = 1,
        updated_at = excluded.updated_at
      WHERE users.is_demo = 1
    `);

    const upsertUserRole = db.prepare(`
      INSERT INTO user_roles (user_id, role_id, assigned_by, assigned_at)
      VALUES (?, ?, 'demo-seed-service', ?)
      ON CONFLICT(user_id, role_id) DO NOTHING
    `);

    for (const u of ds.users) {
      if (isProtectedNonDemo('users', 'id', u.id) || isProtectedNonDemo('users', 'email', u.email)) {
        skippedNonDemo.push(`users:${u.id} (${u.email})`);
        continue;
      }
      if (!validDeptIds.has(u.department_id)) {
        skippedNonDemo.push(`users:${u.id} (missing dept ${u.department_id})`);
        continue;
      }
      const role: UserRole = ALL_ROLES.includes(u.role as UserRole) ? (u.role as UserRole) : 'employee';
      const titleLabel = role.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      upsertUser.run(u.id, u.email, demoHash, u.name, u.department_id, titleLabel, now, now, now);
      db.prepare('DELETE FROM user_roles WHERE user_id = ? AND role_id != ?').run(u.id, role);
      upsertUserRole.run(u.id, role, now);
      validUserMap.set(u.id, { id: u.id, name: u.name, role, deptId: u.department_id });
      upserted.users += 1;
    }

    // 3. Policies
    const upsertPolicy = db.prepare(`
      INSERT INTO wf_policies (
        id, code, title, version, category, rule_type, description, excerpt,
        threshold_min, threshold_max, required_roles_json, status, active, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        version = excluded.version,
        category = excluded.category,
        rule_type = excluded.rule_type,
        description = excluded.description,
        excerpt = excluded.excerpt,
        threshold_min = excluded.threshold_min,
        threshold_max = excluded.threshold_max,
        required_roles_json = excluded.required_roles_json,
        status = excluded.status,
        active = excluded.active,
        updated_at = excluded.updated_at
      WHERE wf_policies.is_demo = 1
    `);

    for (const p of ds.policies) {
      if (isProtectedNonDemo('wf_policies', 'id', p.id) || isProtectedNonDemo('wf_policies', 'code', p.id)) {
        skippedNonDemo.push(`wf_policies:${p.id}`);
        continue;
      }
      const meta = mapPolicyMeta(p.id);
      upsertPolicy.run(
        p.id,
        p.id,
        p.name,
        p.version,
        meta.category,
        meta.ruleType,
        p.rule,
        p.rule,
        meta.thresholdMin,
        meta.thresholdMax,
        JSON.stringify(meta.requiredRoles),
        p.status,
        p.status === 'active' ? 1 : 0,
        now,
        now
      );
      validPolicyMap.set(p.id, { id: p.id, title: p.name });
      upserted.policies += 1;
    }

    // 4. Vendors
    const upsertVendor = db.prepare(`
      INSERT INTO wf_vendors (
        id, code, name, verification_status, registration_status, categories_json,
        category, rating, active, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        verification_status = excluded.verification_status,
        registration_status = excluded.registration_status,
        categories_json = excluded.categories_json,
        category = excluded.category,
        rating = excluded.rating,
        active = excluded.active,
        updated_at = excluded.updated_at
      WHERE wf_vendors.is_demo = 1
    `);

    for (const v of ds.vendors) {
      if (isProtectedNonDemo('wf_vendors', 'id', v.id) || isProtectedNonDemo('wf_vendors', 'code', v.id)) {
        skippedNonDemo.push(`wf_vendors:${v.id}`);
        continue;
      }
      const mappedStatus = mapVendorVerification(v.status);
      const regStatus = mappedStatus === 'rejected' ? 'unregistered' : 'registered';
      const primaryCat = v.categories[0] || 'General';
      upsertVendor.run(
        v.id,
        v.id,
        v.name,
        mappedStatus,
        regStatus,
        JSON.stringify(v.categories),
        primaryCat,
        v.rating,
        mappedStatus === 'rejected' ? 0 : 1,
        now,
        now
      );
      validVendorMap.set(v.id, { id: v.id, name: v.name, status: mappedStatus, rating: v.rating });
      upserted.vendors += 1;
    }

    // 5. Workflow Templates
    const upsertTemplate = db.prepare(`
      INSERT INTO wf_workflow_templates (
        id, name, request_type, description, stages_json, stages_count, sla_hours, active, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        request_type = excluded.request_type,
        description = excluded.description,
        stages_json = excluded.stages_json,
        stages_count = excluded.stages_count,
        sla_hours = excluded.sla_hours,
        updated_at = excluded.updated_at
      WHERE wf_workflow_templates.is_demo = 1
    `);

    for (const t of ds.workflow_templates) {
      if (isProtectedNonDemo('wf_workflow_templates', 'id', t.id)) {
        skippedNonDemo.push(`wf_workflow_templates:${t.id}`);
        continue;
      }
      const reqType = mapTemplateRequestType(t.id);
      const slaHours = t.stages.length * 6;
      upsertTemplate.run(
        t.id,
        t.name,
        reqType,
        `${t.stages.length}-stage template: ${t.stages.join(' → ')}`,
        JSON.stringify(t.stages),
        t.stages.length,
        slaHours,
        now,
        now
      );
      upserted.workflow_templates += 1;
    }

    // 6. Requests
    const deptNameMap = getDeptNameMap(db);
    const requestLookup = new Map<string, RawDataset['requests'][number]>();
    for (const r of ds.requests) requestLookup.set(r.id, r);

    const upsertReq = db.prepare(`
      INSERT INTO wf_requests (
        id, request_number, title, description, request_type, department_id, department_name,
        requester_uid, requester_name, priority, status, estimated_cost, currency, quantity,
        item_specs, required_date, sla_deadline, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, '', NULL, ?, 1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        description = excluded.description,
        request_type = excluded.request_type,
        department_id = excluded.department_id,
        department_name = excluded.department_name,
        requester_uid = excluded.requester_uid,
        requester_name = excluded.requester_name,
        priority = excluded.priority,
        status = excluded.status,
        estimated_cost = excluded.estimated_cost,
        currency = excluded.currency,
        sla_deadline = excluded.sla_deadline,
        updated_at = excluded.updated_at
      WHERE wf_requests.is_demo = 1
    `);

    for (const r of ds.requests) {
      if (isProtectedNonDemo('wf_requests', 'id', r.id) || isProtectedNonDemo('wf_requests', 'request_number', r.id)) {
        skippedNonDemo.push(`wf_requests:${r.id}`);
        continue;
      }
      const requester = validUserMap.get(r.requester_id);
      const deptName = deptNameMap[r.department_id] || r.department_id;
      const slaDeadline = new Date(new Date(r.created_at).getTime() + 96 * 3600 * 1000).toISOString();
      upsertReq.run(
        r.id,
        r.id,
        r.title,
        r.description,
        mapTemplateRequestType(r.template_id),
        r.department_id,
        deptName,
        requester?.id || r.requester_id,
        requester?.name || r.requester_id,
        r.priority,
        r.status,
        r.estimated_amount,
        r.currency || 'INR',
        slaDeadline,
        r.created_at,
        r.updated_at
      );
      validRequestIds.add(r.id);
      upserted.requests += 1;
    }

    // Group tasks by workflow so we can compute current_stage labels cleanly
    const tasksByWf = new Map<string, RawDataset['tasks']>();
    for (const t of ds.tasks) {
      const list = tasksByWf.get(t.workflow_id) || [];
      list.push(t);
      tasksByWf.set(t.workflow_id, list);
    }
    for (const list of tasksByWf.values()) {
      list.sort((a, b) => a.stage_order - b.stage_order);
    }

    // 7. Workflows
    const upsertWf = db.prepare(`
      INSERT INTO wf_workflows (
        id, workflow_number, request_id, request_number, name, department_id, owner_uid,
        status, current_stage, sla_deadline, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        department_id = excluded.department_id,
        owner_uid = excluded.owner_uid,
        status = excluded.status,
        current_stage = excluded.current_stage,
        sla_deadline = excluded.sla_deadline,
        updated_at = excluded.updated_at
      WHERE wf_workflows.is_demo = 1
    `);

    for (const w of ds.workflows) {
      if (isProtectedNonDemo('wf_workflows', 'id', w.id) || isProtectedNonDemo('wf_workflows', 'workflow_number', w.id)) {
        skippedNonDemo.push(`wf_workflows:${w.id}`);
        continue;
      }
      if (!validRequestIds.has(w.request_id)) {
        skippedNonDemo.push(`wf_workflows:${w.id} (parent request ${w.request_id} skipped)`);
        continue;
      }
      const reqItem = requestLookup.get(w.request_id)!;
      const wfTasks = tasksByWf.get(w.id) || [];
      const currentTask = w.current_stage_order
        ? wfTasks.find((t) => t.stage_order === w.current_stage_order)
        : undefined;
      const rejectedTask = wfTasks.find((t) => t.status === 'rejected');

      const currentStageLabel =
        w.status === 'completed'
          ? 'Completed'
          : w.status === 'draft'
            ? 'Draft — Not Submitted'
            : w.status === 'rejected'
              ? `Rejected — ${rejectedTask?.name || 'Review'}`
              : currentTask?.name || 'In Progress';

      const slaDeadline = new Date(new Date(reqItem.created_at).getTime() + wfTasks.length * 6 * 3600 * 1000).toISOString();

      upsertWf.run(
        w.id,
        w.id,
        w.request_id,
        w.request_id,
        reqItem.title,
        reqItem.department_id,
        reqItem.requester_id,
        w.status,
        currentStageLabel,
        slaDeadline,
        reqItem.created_at,
        reqItem.updated_at
      );
      validWorkflowMap.set(w.id, {
        id: w.id,
        requestId: w.request_id,
        estimatedAmount: reqItem.estimated_amount,
        currency: reqItem.currency || 'INR',
        deptId: reqItem.department_id,
      });
      upserted.workflows += 1;
    }

    // 8. Tasks
    const upsertTask = db.prepare(`
      INSERT INTO wf_tasks (
        id, workflow_id, request_id, task_key, title, description, task_type, department_id,
        assigned_role, assignee_uid, assignee_name, dependencies_json, status, expected_hours,
        actual_hours, started_at, expected_completion_at, actual_completion_at, sla_deadline,
        policy_refs_json, execution_result, stage_order, pos_x, pos_y, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        description = excluded.description,
        task_type = excluded.task_type,
        department_id = excluded.department_id,
        assigned_role = excluded.assigned_role,
        assignee_uid = excluded.assignee_uid,
        assignee_name = excluded.assignee_name,
        dependencies_json = excluded.dependencies_json,
        status = excluded.status,
        expected_hours = excluded.expected_hours,
        actual_hours = excluded.actual_hours,
        started_at = excluded.started_at,
        expected_completion_at = excluded.expected_completion_at,
        actual_completion_at = excluded.actual_completion_at,
        sla_deadline = excluded.sla_deadline,
        policy_refs_json = excluded.policy_refs_json,
        execution_result = excluded.execution_result,
        stage_order = excluded.stage_order,
        updated_at = excluded.updated_at
      WHERE wf_tasks.is_demo = 1
    `);

    const taskIndexByWfTitle = new Map<string, string>();
    const taskIndexByWfOrder = new Map<string, string>();

    for (const [wfId, wfTasks] of tasksByWf.entries()) {
      const wfMeta = validWorkflowMap.get(wfId);
      if (!wfMeta) continue;
      const reqItem = requestLookup.get(wfMeta.requestId)!;

      let prevKey: string | null = null;
      for (const t of wfTasks) {
        if (isProtectedNonDemo('wf_tasks', 'id', t.id)) {
          skippedNonDemo.push(`wf_tasks:${t.id}`);
          continue;
        }
        const taskKey = slugifyTaskKey(t.name, t.stage_order);
        const deps = prevKey ? [prevKey] : [];
        prevKey = taskKey;

        const mappedStatus = mapTaskStatus(t.status);
        const assignee = validUserMap.get(t.assignee_id);
        const actualHours =
          t.started_at && t.completed_at
            ? Number(Math.max(0.1, (new Date(t.completed_at).getTime() - new Date(t.started_at).getTime()) / 3600000).toFixed(1))
            : null;
        const policyRefs = deriveTaskPolicyRefs(t.name, wfMeta.estimatedAmount);
        const taskType = deriveTaskType(t.name);
        const execResult =
          mappedStatus === 'completed'
            ? `Completed by ${assignee?.name || t.assignee_id}.`
            : mappedStatus === 'rejected'
              ? `Rejected during ${t.name} by ${assignee?.name || t.assignee_id}.`
              : null;

        upsertTask.run(
          t.id,
          t.workflow_id,
          wfMeta.requestId,
          taskKey,
          t.name,
          `${t.name} stage for ${reqItem.title}. Assigned to ${deptNameMap[t.department_id] || t.department_id} (${t.assigned_role.replace(/_/g, ' ')}).`,
          taskType,
          t.department_id,
          ALL_ROLES.includes(t.assigned_role as UserRole) ? t.assigned_role : 'employee',
          assignee?.id || t.assignee_id,
          assignee?.name || t.assignee_id,
          JSON.stringify(deps),
          mappedStatus,
          t.sla_hours,
          actualHours,
          t.started_at,
          t.due_at,
          t.completed_at,
          t.due_at,
          JSON.stringify(policyRefs),
          execResult,
          t.stage_order,
          (t.stage_order - 1) * 260,
          160,
          t.started_at || reqItem.created_at,
          t.completed_at || t.started_at || reqItem.updated_at
        );

        taskIndexByWfTitle.set(`${wfId}::${t.name.toLowerCase()}`, t.id);
        taskIndexByWfOrder.set(`${wfId}::${t.stage_order}`, t.id);
        upserted.tasks += 1;
      }
    }

    // 9. Approvals + Approval History
    const upsertApproval = db.prepare(`
      INSERT INTO wf_approvals (
        id, workflow_id, task_id, request_id, required_role, stage_name, stage_order,
        status, approver_uid, approver_name, approver_role, decision_comment, decided_at,
        is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        task_id = excluded.task_id,
        stage_name = excluded.stage_name,
        status = excluded.status,
        approver_uid = excluded.approver_uid,
        approver_name = excluded.approver_name,
        approver_role = excluded.approver_role,
        decision_comment = excluded.decision_comment,
        decided_at = excluded.decided_at,
        updated_at = excluded.updated_at
      WHERE wf_approvals.is_demo = 1
    `);

    const upsertApprovalHistory = db.prepare(`
      INSERT INTO wf_approval_history (
        id, approval_id, task_id, workflow_id, actor_uid, actor_name, actor_role,
        action, comment, previous_status, new_status, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      ON CONFLICT(id) DO UPDATE SET
        comment = excluded.comment,
        new_status = excluded.new_status,
        created_at = excluded.created_at
      WHERE wf_approval_history.is_demo = 1
    `);

    for (const a of ds.approvals) {
      if (isProtectedNonDemo('wf_approvals', 'id', a.id)) {
        skippedNonDemo.push(`wf_approvals:${a.id}`);
        continue;
      }
      const wfMeta = validWorkflowMap.get(a.workflow_id);
      if (!wfMeta) continue;

      const matchedTaskId =
        taskIndexByWfTitle.get(`${a.workflow_id}::${a.stage.toLowerCase()}`) ||
        taskIndexByWfOrder.get(`${a.workflow_id}::3`);
      if (!matchedTaskId) {
        skippedNonDemo.push(`wf_approvals:${a.id} (no matching task)`);
        continue;
      }

      const taskRow = db.prepare('SELECT stage_order, assigned_role FROM wf_tasks WHERE id = ?').get(matchedTaskId) as {
        stage_order: number;
        assigned_role: string;
      };
      const approver = validUserMap.get(a.approver_id);
      const aprStatus = a.status === 'rejected' ? 'rejected' : a.status === 'approved' ? 'approved' : 'pending';

      upsertApproval.run(
        a.id,
        a.workflow_id,
        matchedTaskId,
        wfMeta.requestId,
        approver?.role || taskRow.assigned_role || 'department_manager',
        a.stage,
        Number(taskRow.stage_order),
        aprStatus,
        a.decision_at ? (approver?.id || a.approver_id) : null,
        a.decision_at ? (approver?.name || a.approver_id) : null,
        a.decision_at ? (approver?.role || 'department_manager') : null,
        a.comment,
        a.decision_at,
        a.assigned_at,
        a.decision_at || a.assigned_at
      );
      upserted.approvals += 1;

      const histId = `APRH-${a.id}`;
      if (!isProtectedNonDemo('wf_approval_history', 'id', histId)) {
        upsertApprovalHistory.run(
          histId,
          a.id,
          matchedTaskId,
          a.workflow_id,
          approver?.id || a.approver_id,
          approver?.name || a.approver_id,
          approver?.role || 'department_manager',
          aprStatus === 'pending' ? 'awaiting_decision' : aprStatus,
          a.comment || `Queued for ${approver?.name || a.approver_id} review.`,
          aprStatus === 'pending' ? 'locked' : 'pending',
          aprStatus,
          a.decision_at || a.assigned_at
        );
        upserted.approval_history += 1;
      }
    }

    // 10. Policy Evaluations
    const upsertPolicyEval = db.prepare(`
      INSERT INTO wf_policy_evaluations (
        id, request_id, policy_id, policy_code, policy_title, result, reason, evidence,
        evaluated_by, evaluated_by_uid, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'FlowPilot Policy Engine', 'USR-006', 1, ?)
      ON CONFLICT(id) DO UPDATE SET
        result = excluded.result,
        reason = excluded.reason,
        evidence = excluded.evidence,
        policy_title = excluded.policy_title
      WHERE wf_policy_evaluations.is_demo = 1
    `);

    for (const pe of ds.policy_evaluations) {
      if (isProtectedNonDemo('wf_policy_evaluations', 'id', pe.id)) {
        skippedNonDemo.push(`wf_policy_evaluations:${pe.id}`);
        continue;
      }
      const wfMeta = validWorkflowMap.get(pe.workflow_id);
      if (!wfMeta) continue;
      const reqItem = requestLookup.get(wfMeta.requestId)!;
      const pol = validPolicyMap.get(pe.policy_id);
      upsertPolicyEval.run(
        pe.id,
        wfMeta.requestId,
        pe.policy_id,
        pe.policy_id,
        pol?.title || pe.policy_id,
        mapPolicyResult(pe.result),
        pe.explanation,
        `Workflow ${pe.workflow_id} · Amount ${wfMeta.currency} ${wfMeta.estimatedAmount.toLocaleString('en-IN')}`,
        reqItem.created_at
      );
      upserted.policy_evaluations += 1;
    }

    // 11. Quotations
    const upsertQuote = db.prepare(`
      INSERT INTO wf_quotations (
        id, request_id, vendor_id, vendor_code, vendor_name, vendor_verification_status,
        vendor_rating, item_summary, amount, currency, delivery_days, warranty_months,
        selected, status, is_demo, submitted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 12, ?, ?, 1, ?)
      ON CONFLICT(id) DO UPDATE SET
        vendor_name = excluded.vendor_name,
        vendor_verification_status = excluded.vendor_verification_status,
        vendor_rating = excluded.vendor_rating,
        item_summary = excluded.item_summary,
        amount = excluded.amount,
        currency = excluded.currency,
        delivery_days = excluded.delivery_days,
        status = excluded.status
      WHERE wf_quotations.is_demo = 1
    `);

    for (const q of ds.quotations) {
      if (isProtectedNonDemo('wf_quotations', 'id', q.id)) {
        skippedNonDemo.push(`wf_quotations:${q.id}`);
        continue;
      }
      const wfMeta = validWorkflowMap.get(q.workflow_id);
      if (!wfMeta) continue;
      const reqItem = requestLookup.get(wfMeta.requestId)!;
      const vendor = validVendorMap.get(q.vendor_id);
      const isUnverifiedFlag = q.status === 'vendor_not_verified';
      const mappedStatus = isUnverifiedFlag ? 'rejected' : 'received';
      const summary = isUnverifiedFlag
        ? `${reqItem.title} — Flagged: vendor pending verification (${q.validity_days}-day quote validity)`
        : `${reqItem.title} (${q.validity_days}-day quote validity)`;

      upsertQuote.run(
        q.id,
        wfMeta.requestId,
        q.vendor_id,
        q.vendor_id,
        vendor?.name || q.vendor_id,
        vendor?.status || 'pending',
        vendor?.rating ?? 0,
        summary,
        q.amount,
        q.currency || 'INR',
        q.delivery_days,
        0,
        mappedStatus,
        reqItem.updated_at
      );
      upserted.quotations += 1;
    }

    // 12. Purchase Orders
    const upsertPo = db.prepare(`
      INSERT INTO wf_purchase_orders (
        id, po_number, request_id, workflow_id, vendor_id, vendor_name, total_amount,
        currency, items_summary, approved_by_summary, status, issued_by_uid, is_demo, issued_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Verified approval chain', ?, 'USR-004', 1, ?)
      ON CONFLICT(id) DO UPDATE SET
        vendor_name = excluded.vendor_name,
        total_amount = excluded.total_amount,
        status = excluded.status,
        items_summary = excluded.items_summary
      WHERE wf_purchase_orders.is_demo = 1
    `);

    for (const po of ds.purchase_orders) {
      if (isProtectedNonDemo('wf_purchase_orders', 'id', po.id) || isProtectedNonDemo('wf_purchase_orders', 'po_number', po.id)) {
        skippedNonDemo.push(`wf_purchase_orders:${po.id}`);
        continue;
      }
      const wfMeta = validWorkflowMap.get(po.workflow_id);
      if (!wfMeta) continue;
      const reqItem = requestLookup.get(wfMeta.requestId)!;
      const vendor = validVendorMap.get(po.vendor_id);
      const poStatus = po.status === 'completed' ? 'fulfilled' : po.status === 'cancelled' ? 'cancelled' : 'issued';

      upsertPo.run(
        po.id,
        po.id,
        wfMeta.requestId,
        po.workflow_id,
        po.vendor_id,
        vendor?.name || po.vendor_id,
        po.amount,
        wfMeta.currency || 'INR',
        reqItem.title,
        poStatus,
        reqItem.updated_at
      );
      upserted.purchase_orders += 1;
    }

    // 13. Execution Logs
    const upsertLog = db.prepare(`
      INSERT INTO wf_execution_logs (
        id, request_id, workflow_id, task_id, event_type, actor_uid, actor_name, actor_role,
        department_id, description, previous_state, new_state, policy_ref, is_demo, created_at
      ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 1, ?)
      ON CONFLICT(id) DO UPDATE SET
        event_type = excluded.event_type,
        description = excluded.description,
        actor_name = excluded.actor_name,
        actor_role = excluded.actor_role,
        created_at = excluded.created_at
      WHERE wf_execution_logs.is_demo = 1
    `);

    for (const l of ds.execution_logs) {
      if (isProtectedNonDemo('wf_execution_logs', 'id', l.id)) {
        skippedNonDemo.push(`wf_execution_logs:${l.id}`);
        continue;
      }
      const wfMeta = validWorkflowMap.get(l.workflow_id);
      if (!wfMeta) continue;
      const userObj = validUserMap.get(l.actor_id);
      upsertLog.run(
        l.id,
        wfMeta.requestId,
        l.workflow_id,
        l.event_type.toUpperCase(),
        userObj?.id || l.actor_id,
        userObj?.name || l.actor_id,
        userObj?.role || 'employee',
        wfMeta.deptId,
        l.description,
        l.created_at
      );
      upserted.execution_logs += 1;
    }

    // 14. Notifications
    const upsertNotif = db.prepare(`
      INSERT INTO wf_notifications (
        id, user_id, workflow_id, request_id, type, title, message, read, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      ON CONFLICT(id) DO UPDATE SET
        user_id = excluded.user_id,
        type = excluded.type,
        title = excluded.title,
        message = excluded.message,
        read = excluded.read
      WHERE wf_notifications.is_demo = 1
    `);

    for (const n of ds.notifications) {
      if (isProtectedNonDemo('wf_notifications', 'id', n.id)) {
        skippedNonDemo.push(`wf_notifications:${n.id}`);
        continue;
      }
      const wfMeta = validWorkflowMap.get(n.workflow_id);
      if (!wfMeta) continue;
      const reqItem = requestLookup.get(wfMeta.requestId)!;
      upsertNotif.run(
        n.id,
        n.user_id,
        n.workflow_id,
        wfMeta.requestId,
        n.type,
        mapNotificationTitle(n.type),
        n.message,
        n.read ? 1 : 0,
        reqItem.updated_at
      );
      upserted.notifications += 1;
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const validation = validateDatabaseIntegrity();
  const counts = getDemoTableCounts();

  const summary = {
    upserted,
    skippedNonDemo,
    validationPassed: validation.passed,
    foreignKeyErrorCount: validation.foreignKeyErrors.length,
    consistencyWarningCount: validation.consistencyWarnings.length,
  };

  db.prepare(`
    INSERT INTO wf_demo_seed_runs (id, dataset_name, version, action, actor_user_id, summary_json, created_at)
    VALUES (?, ?, ?, 'load', ?, ?, ?)
  `).run(crypto.randomUUID(), ds.dataset_name, ds.version, actor.id, JSON.stringify(summary), now);

  logAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'DEMO_DATA_LOADED',
    details: { dataset: ds.dataset_name, version: ds.version, upserted, skippedNonDemoCount: skippedNonDemo.length },
    ipAddress,
  });

  return {
    ok: true,
    datasetName: ds.dataset_name,
    version: ds.version,
    upserted,
    skippedNonDemo,
    counts,
    validation,
  };
}

export function resetTechNovaDemoData(actor: AuthUserRecord, ipAddress?: string) {
  const db = ensureWorkflowDb();
  const now = new Date().toISOString();
  const deleted: Record<string, number> = {};

  const del = (table: string, sql: string) => {
    const info = db.prepare(sql).run() as { changes: number | bigint };
    deleted[table] = Number(info.changes || 0);
  };

  db.exec('BEGIN');
  try {
    // Strictly reverse dependency order; strictly WHERE is_demo = 1!
    // Built-in Demo Mode login users (demo-emp-01, etc.) are preserved so Demo Mode continues working.
    del('wf_notifications', 'DELETE FROM wf_notifications WHERE is_demo = 1');
    del('wf_execution_logs', 'DELETE FROM wf_execution_logs WHERE is_demo = 1');
    del('wf_purchase_orders', 'DELETE FROM wf_purchase_orders WHERE is_demo = 1');
    del('wf_quotations', 'DELETE FROM wf_quotations WHERE is_demo = 1');
    del('wf_policy_evaluations', 'DELETE FROM wf_policy_evaluations WHERE is_demo = 1');
    del('wf_approval_history', 'DELETE FROM wf_approval_history WHERE is_demo = 1');
    del('wf_approvals', 'DELETE FROM wf_approvals WHERE is_demo = 1');
    del('wf_tasks', 'DELETE FROM wf_tasks WHERE is_demo = 1');
    del('wf_workflows', 'DELETE FROM wf_workflows WHERE is_demo = 1');
    del('wf_requests', 'DELETE FROM wf_requests WHERE is_demo = 1');
    del('wf_workflow_templates', 'DELETE FROM wf_workflow_templates WHERE is_demo = 1');
    del('wf_vendors', 'DELETE FROM wf_vendors WHERE is_demo = 1');
    del('wf_policies', 'DELETE FROM wf_policies WHERE is_demo = 1');
    del(
      'user_roles',
      "DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE is_demo = 1 AND id LIKE 'USR-%')"
    );
    del('users', "DELETE FROM users WHERE is_demo = 1 AND id LIKE 'USR-%'");
    // Only delete demo departments with zero remaining referencing rows (safety against real users referencing demo dept)
    del(
      'departments',
      'DELETE FROM departments WHERE is_demo = 1 AND NOT EXISTS (SELECT 1 FROM users u WHERE u.department_id = departments.id) AND NOT EXISTS (SELECT 1 FROM wf_requests r WHERE r.department_id = departments.id)'
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const validation = validateDatabaseIntegrity();
  const counts = getDemoTableCounts();

  db.prepare(`
    INSERT INTO wf_demo_seed_runs (id, dataset_name, version, action, actor_user_id, summary_json, created_at)
    VALUES (?, 'FlowPilot AI - TechNova Solutions Demo Dataset', '1.0', 'reset', ?, ?, ?)
  `).run(crypto.randomUUID(), actor.id, JSON.stringify({ deleted, validationPassed: validation.passed }), now);

  logAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'DEMO_DATA_RESET',
    details: { deleted, validationPassed: validation.passed },
    ipAddress,
  });

  return {
    ok: true,
    deleted,
    counts,
    validation,
  };
}

export function buildWorkspaceSnapshotForUser(user: AuthUserRecord) {
  const db = ensureWorkflowDb();
  const deptNameMap = getDeptNameMap(db);
  const isGlobal = ['administrator', 'director', 'finance_manager', 'procurement_officer'].includes(user.role);

  const deptRows = db.prepare('SELECT * FROM departments ORDER BY is_demo DESC, name ASC').all() as Array<Record<string, unknown>>;
  const reqAllRows = (
    isGlobal
      ? db.prepare('SELECT r.*, w.id AS workflow_id FROM wf_requests r LEFT JOIN wf_workflows w ON w.request_id = r.id ORDER BY r.created_at DESC').all()
      : db.prepare('SELECT r.*, w.id AS workflow_id FROM wf_requests r LEFT JOIN wf_workflows w ON w.request_id = r.id WHERE r.department_id = ? OR r.requester_uid = ? ORDER BY r.created_at DESC').all(user.departmentId, user.id)
  ) as Array<Record<string, unknown>>;

  const visibleReqIds = new Set(reqAllRows.map((r) => String(r.id)));
  const visibleWfIds = new Set(reqAllRows.filter((r) => r.workflow_id).map((r) => String(r.workflow_id)));

  // Live reserved budget per department computed strictly from active/awaiting/submitted requests
  const reservedByDept = new Map<string, number>();
  for (const r of reqAllRows) {
    const st = String(r.status);
    if (['submitted', 'in_review', 'awaiting_approval', 'in_progress', 'on_hold'].includes(st)) {
      const d = String(r.department_id);
      reservedByDept.set(d, (reservedByDept.get(d) || 0) + Number(r.estimated_cost || 0));
    }
  }

  const departments = deptRows.map((d) => {
    const id = String(d.id);
    const isDemo = Number(d.is_demo) === 1;
    return {
      id,
      name: String(d.name),
      code: String(d.code),
      allocatedBudget: Number(d.budget || 0),
      reservedBudget: reservedByDept.get(id) || 0,
      spentBudget: Number(d.spent || 0),
      slaHours: Number(d.sla_hours || 48),
      active: Number(d.active) === 1,
      isDemo,
      createdAt: String(d.created_at),
      updatedAt: String(d.updated_at),
    };
  });

  const policyRows = db.prepare('SELECT * FROM wf_policies ORDER BY code ASC').all() as Array<Record<string, unknown>>;
  const policies = policyRows.map((p) => ({
    id: String(p.id),
    code: String(p.code),
    title: String(p.title),
    category: String(p.category || 'Governance'),
    description: String(p.description),
    excerpt: String(p.excerpt || p.description),
    ruleType: String(p.rule_type || 'custom'),
    thresholdMin: p.threshold_min !== null && p.threshold_min !== undefined ? Number(p.threshold_min) : null,
    thresholdMax: p.threshold_max !== null && p.threshold_max !== undefined ? Number(p.threshold_max) : null,
    requiredRoles: JSON.parse(String(p.required_roles_json || '[]')) as UserRole[],
    version: Number(p.version || 1),
    active: Number(p.active) === 1,
    createdByUid: 'system',
    createdAt: String(p.created_at),
    updatedAt: String(p.updated_at),
  }));

  const vendorRows = db.prepare('SELECT * FROM wf_vendors ORDER BY code ASC').all() as Array<Record<string, unknown>>;
  const poCountByVendor = new Map<string, number>();
  const poAllRows = db.prepare('SELECT vendor_id, COUNT(*) AS cnt FROM wf_purchase_orders GROUP BY vendor_id').all() as Array<{ vendor_id: string; cnt: number }>;
  for (const row of poAllRows) poCountByVendor.set(String(row.vendor_id), Number(row.cnt || 0));

  const vendors = vendorRows.map((v) => {
    const id = String(v.id);
    const categories = JSON.parse(String(v.categories_json || '[]')) as string[];
    return {
      id,
      code: String(v.code),
      name: String(v.name),
      category: categories.join(', ') || String(v.category || 'General'),
      verificationStatus: String(v.verification_status) as 'verified' | 'pending' | 'rejected',
      registrationStatus: String(v.registration_status || 'registered') as 'registered' | 'unregistered',
      active: Number(v.active) === 1,
      rating: v.rating !== null && v.rating !== undefined ? Number(v.rating) : 0,
      totalOrders: poCountByVendor.get(id) || 0,
      createdAt: String(v.created_at),
      updatedAt: String(v.updated_at),
    };
  });

  const templateRows = db.prepare('SELECT * FROM wf_workflow_templates ORDER BY name ASC').all() as Array<Record<string, unknown>>;
  const templates = templateRows.map((t) => ({
    id: String(t.id),
    name: String(t.name),
    requestType: String(t.request_type || 'procurement'),
    description: String(t.description || ''),
    stagesCount: Number(t.stages_count || 0),
    slaHours: Number(t.sla_hours || 48),
    active: Number(t.active) === 1,
    createdAt: String(t.created_at),
    updatedAt: String(t.updated_at),
  }));

  const requests = reqAllRows.map((r) => ({
    id: String(r.id),
    requestNumber: String(r.request_number),
    title: String(r.title),
    description: String(r.description),
    requestType: String(r.request_type),
    departmentId: String(r.department_id),
    departmentName: String(r.department_name || deptNameMap[String(r.department_id)] || r.department_id),
    requesterUid: String(r.requester_uid),
    requesterName: String(r.requester_name),
    priority: String(r.priority),
    status: String(r.status),
    estimatedCost: Number(r.estimated_cost || 0),
    currency: String(r.currency || 'INR'),
    quantity: Number(r.quantity || 1),
    itemSpecs: String(r.item_specs || ''),
    requiredDate: r.required_date ? String(r.required_date) : undefined,
    workflowId: r.workflow_id ? String(r.workflow_id) : undefined,
    slaDeadline: r.sla_deadline ? String(r.sla_deadline) : undefined,
    isDemo: Number(r.is_demo) === 1,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const wfAllRows = db
    .prepare(
      `SELECT
        w.*,
        (SELECT COUNT(*) FROM wf_tasks t WHERE t.workflow_id = w.id) AS total_tasks,
        (SELECT COUNT(*) FROM wf_tasks t WHERE t.workflow_id = w.id AND t.status = 'completed') AS completed_tasks
       FROM wf_workflows w
       ORDER BY w.updated_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const workflows = wfAllRows
    .filter((w) => isGlobal || visibleWfIds.has(String(w.id)))
    .map((w) => ({
      id: String(w.id),
      workflowNumber: String(w.workflow_number),
      requestId: String(w.request_id),
      requestNumber: String(w.request_number),
      name: String(w.name),
      departmentId: String(w.department_id),
      ownerUid: String(w.owner_uid),
      status: String(w.status),
      currentStage: String(w.current_stage),
      totalTasks: Number(w.total_tasks || 0),
      completedTasks: Number(w.completed_tasks || 0),
      slaDeadline: w.sla_deadline ? String(w.sla_deadline) : undefined,
      isDemo: Number(w.is_demo) === 1,
      createdAt: String(w.created_at),
      updatedAt: String(w.updated_at),
    }));

  const taskAllRows = db.prepare('SELECT * FROM wf_tasks ORDER BY stage_order ASC').all() as Array<Record<string, unknown>>;
  const workflowTasks = taskAllRows
    .filter((t) => isGlobal || visibleWfIds.has(String(t.workflow_id)))
    .map((t) => ({
      id: String(t.id),
      workflowId: String(t.workflow_id),
      requestId: String(t.request_id),
      key: String(t.task_key),
      title: String(t.title),
      description: String(t.description),
      taskType: String(t.task_type),
      departmentId: String(t.department_id),
      assignedRole: String(t.assigned_role) as UserRole,
      assigneeUid: t.assignee_uid ? String(t.assignee_uid) : undefined,
      assigneeName: String(t.assignee_name),
      dependencies: JSON.parse(String(t.dependencies_json || '[]')) as string[],
      status: String(t.status),
      expectedHours: Number(t.expected_hours || 0),
      actualHours: t.actual_hours !== null && t.actual_hours !== undefined ? Number(t.actual_hours) : undefined,
      slaDeadline: t.sla_deadline ? String(t.sla_deadline) : undefined,
      policyRefs: JSON.parse(String(t.policy_refs_json || '[]')) as string[],
      executionResult: t.execution_result ? String(t.execution_result) : undefined,
      order: Number(t.stage_order),
      posX: Number(t.pos_x || 0),
      posY: Number(t.pos_y || 0),
      createdAt: String(t.created_at),
      updatedAt: String(t.updated_at),
    }));

  const reqById = new Map(requests.map((r) => [r.id, r]));
  const aprAllRows = db.prepare('SELECT * FROM wf_approvals ORDER BY updated_at DESC').all() as Array<Record<string, unknown>>;
  const approvals = aprAllRows
    .filter((a) => isGlobal || visibleWfIds.has(String(a.workflow_id)))
    .map((a) => {
      const req = reqById.get(String(a.request_id));
      return {
        id: String(a.id),
        workflowId: String(a.workflow_id),
        taskId: String(a.task_id),
        requestId: String(a.request_id),
        requestNumber: req?.requestNumber,
        requestTitle: req?.title,
        departmentId: req?.departmentId,
        requesterUid: req?.requesterUid,
        estimatedCost: req?.estimatedCost,
        currency: req?.currency,
        requiredRole: String(a.required_role) as UserRole,
        stageName: String(a.stage_name),
        stageOrder: Number(a.stage_order),
        status: String(a.status),
        approverUid: a.approver_uid ? String(a.approver_uid) : undefined,
        approverName: a.approver_name ? String(a.approver_name) : undefined,
        decisionComment: a.decision_comment ? String(a.decision_comment) : undefined,
        createdAt: String(a.created_at),
        updatedAt: String(a.updated_at),
      };
    });

  const peAllRows = db.prepare('SELECT * FROM wf_policy_evaluations ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
  const policyEvaluations = peAllRows
    .filter((pe) => isGlobal || visibleReqIds.has(String(pe.request_id)))
    .map((pe) => ({
      id: String(pe.id),
      requestId: String(pe.request_id),
      policyId: String(pe.policy_id),
      policyCode: String(pe.policy_code),
      policyTitle: String(pe.policy_title),
      result: String(pe.result),
      reason: String(pe.reason),
      evidence: String(pe.evidence),
      evaluatedBy: String(pe.evaluated_by),
      evaluatedByUid: String(pe.evaluated_by_uid),
      createdAt: String(pe.created_at),
    }));

  const qAllRows = db.prepare('SELECT * FROM wf_quotations ORDER BY submitted_at DESC').all() as Array<Record<string, unknown>>;
  const quotations = qAllRows
    .filter((q) => isGlobal || visibleReqIds.has(String(q.request_id)))
    .map((q) => ({
      id: String(q.id),
      vendorId: String(q.vendor_id),
      vendorName: String(q.vendor_name),
      requestId: String(q.request_id),
      itemSummary: String(q.item_summary),
      amount: Number(q.amount || 0),
      currency: String(q.currency || 'INR'),
      deliveryDays: Number(q.delivery_days || 0),
      selected: Number(q.selected) === 1,
      status: String(q.status),
      createdAt: String(q.submitted_at),
    }));

  const poAllRowsFull = db.prepare('SELECT * FROM wf_purchase_orders ORDER BY issued_at DESC').all() as Array<Record<string, unknown>>;
  const purchaseOrders = poAllRowsFull
    .filter((po) => isGlobal || visibleReqIds.has(String(po.request_id)))
    .map((po) => ({
      id: String(po.id),
      poNumber: String(po.po_number),
      requestId: String(po.request_id),
      workflowId: String(po.workflow_id),
      vendorId: String(po.vendor_id),
      vendorName: String(po.vendor_name),
      departmentId: reqById.get(String(po.request_id))?.departmentId,
      totalAmount: Number(po.total_amount || 0),
      currency: String(po.currency || 'INR'),
      itemsSummary: String(po.items_summary),
      approvedBySummary: String(po.approved_by_summary),
      idempotencyKey: `po-${String(po.workflow_id)}`,
      status: String(po.status),
      issuedByUid: String(po.issued_by_uid),
      createdAt: String(po.issued_at),
    }));

  const logAllRows = db.prepare('SELECT * FROM wf_execution_logs ORDER BY created_at DESC LIMIT 300').all() as Array<Record<string, unknown>>;
  const executionLogs = logAllRows
    .filter((l) => isGlobal || visibleWfIds.has(String(l.workflow_id)))
    .map((l) => ({
      id: String(l.id),
      requestId: String(l.request_id),
      workflowId: String(l.workflow_id),
      taskId: l.task_id ? String(l.task_id) : undefined,
      eventType: String(l.event_type),
      actorUid: String(l.actor_uid),
      actorName: String(l.actor_name),
      actorRole: String(l.actor_role),
      departmentId: l.department_id ? String(l.department_id) : undefined,
      description: String(l.description),
      previousState: l.previous_state ? String(l.previous_state) : undefined,
      newState: l.new_state ? String(l.new_state) : undefined,
      policyRef: l.policy_ref ? String(l.policy_ref) : undefined,
      createdAt: String(l.created_at),
    }));

  const notifRows = db.prepare('SELECT * FROM wf_notifications ORDER BY created_at DESC LIMIT 50').all() as Array<Record<string, unknown>>;
  const notifications = notifRows
    .filter((n) => isGlobal || String(n.user_id) === user.id || visibleWfIds.has(String(n.workflow_id || '')))
    .map((n) => ({
      id: String(n.id),
      recipientUid: String(n.user_id),
      title: String(n.title),
      message: String(n.message),
      type: n.type === 'approval_pending' ? 'approval' : n.type === 'vendor_verification_failed' ? 'error' : 'info',
      requestId: n.request_id ? String(n.request_id) : undefined,
      workflowId: n.workflow_id ? String(n.workflow_id) : undefined,
      read: Number(n.read) === 1,
      createdAt: String(n.created_at),
    }));

  // Compute live bottlenecks strictly from overdue active/awaiting tasks in SQLite
  const nowMs = Date.now();
  const bottlenecks = workflowTasks
    .filter((t) => (t.status === 'active' || t.status === 'awaiting_approval') && t.slaDeadline && new Date(t.slaDeadline).getTime() < nowMs)
    .map((t) => {
      const delayHours = Number(((nowMs - new Date(t.slaDeadline!).getTime()) / 3600000).toFixed(1));
      const actualHours = Number((t.expectedHours + delayHours).toFixed(1));
      const severity = delayHours >= 24 ? 'critical' : delayHours >= 12 ? 'high' : delayHours >= 4 ? 'medium' : 'low';
      return {
        id: `bn-${t.id}`,
        workflowId: t.workflowId,
        requestId: t.requestId,
        taskId: t.id,
        taskTitle: t.title,
        departmentId: t.departmentId,
        expectedHours: t.expectedHours,
        actualHours,
        delayHours,
        severity,
        explanation: `${t.title} exceeded its ${t.expectedHours}h SLA deadline by ${delayHours}h (status: ${t.status.replace(/_/g, ' ')}).`,
        status: 'open',
        createdAt: t.updatedAt,
      };
    })
    .slice(0, 20);

  const authDb = getAuthDb();
  const userDirRows = authDb
    .prepare(
      `SELECT u.id, u.full_name, u.department_id, u.title, u.is_active, u.is_demo, u.updated_at, COALESCE(ur.role_id, 'employee') AS role_code
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       ORDER BY u.is_demo ASC, u.full_name ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const directory = userDirRows.map((u) => ({
    uid: String(u.id),
    displayName: String(u.full_name),
    role: String(u.role_code || 'employee') as UserRole,
    departmentId: String(u.department_id),
    title: u.title ? String(u.title) : undefined,
    active: Number(u.is_active) === 1,
    isDemo: Number(u.is_demo) === 1,
    updatedAt: String(u.updated_at),
  }));

  const demoWfCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM wf_workflows WHERE is_demo = 1').get() as { cnt: number };
  const demoSeeded = Number(demoWfCountRow.cnt || 0) > 0;

  return {
    settings: {
      orgName: 'TechNova Solutions',
      tagline: 'From Business Intent to Intelligent Execution.',
      currency: 'INR' as const,
      slaDefaultHours: 48,
      demoSeeded,
      autoEscalate: true,
      requireVendorVerification: true,
      updatedAt: new Date().toISOString(),
    },
    departments,
    policies,
    policyVersions: [],
    policyEvaluations,
    vendors,
    quotations,
    requests,
    workflows,
    workflowTasks,
    approvals,
    purchaseOrders,
    notifications,
    executionLogs,
    bottlenecks,
    recommendations: [],
    templates,
    directory,
    usersPrivate: [],
  };
}
