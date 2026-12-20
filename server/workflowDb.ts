import crypto from 'node:crypto';
import { ensureTableColumn, getAuthDb, type UserRole } from './authDb.ts';

export interface WfRequestRow {
  id: string;
  requestNumber: string;
  title: string;
  description: string;
  requestType: string;
  departmentId: string;
  departmentName: string;
  requesterUid: string;
  requesterName: string;
  priority: string;
  status: string;
  estimatedCost: number;
  currency: string;
  quantity: number;
  itemSpecs: string;
  requiredDate: string | null;
  slaDeadline: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WfWorkflowRow {
  id: string;
  workflowNumber: string;
  requestId: string;
  requestNumber: string;
  name: string;
  departmentId: string;
  departmentName: string;
  ownerUid: string;
  status: string;
  currentStage: string;
  requestStatus: string;
  requesterUid: string;
  requesterName: string;
  priority: string;
  currentDepartmentId: string | null;
  currentDepartmentName: string | null;
  currentOwnerName: string | null;
  currentOwnerRole: string | null;
  estimatedCost: number;
  currency: string;
  totalTasks: number;
  completedTasks: number;
  awaitingApprovalTasks: number;
  inProgressTasks: number;
  pendingTasks: number;
  failedTasks: number;
  overdueTasks: number;
  progressPercent: number;
  inconsistencyWarning: string | null;
  slaDeadline: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowListFilters {
  search?: string;
  department?: string;
  status?: string;
  priority?: string;
  from?: string;
  to?: string;
  sort?: string;
}

export interface WorkflowProgressSummary {
  totalStages: number;
  completedStages: number;
  awaitingApprovalStages: number;
  inProgressStages: number;
  pendingStages: number;
  failedStages: number;
  skippedStages: number;
  overdueStages: number;
  progressPercent: number;
}

export interface WorkflowResponsibilitySummary {
  locationLabel: string;
  statusSummary: string;
  responsibleDepartmentId: string | null;
  responsibleDepartmentName: string | null;
  responsiblePerson: string | null;
  responsibleRole: string | null;
  requiredAction: string;
  waitingReason: string;
  expectedCompletionAt: string | null;
  slaDeadline: string | null;
  isOverdue: boolean;
  overdueHours: number;
  nextStageTitle: string | null;
  nextStageDepartment: string | null;
  nextStageRole: string | null;
  parallelStages: Array<{
    id: string;
    title: string;
    status: string;
    departmentName: string;
    assigneeName: string;
    assignedRole: string;
  }>;
}

export interface WorkflowDocumentItem {
  id: string;
  documentType: 'purchase_order' | 'policy_reference' | 'attachment';
  code: string;
  title: string;
  subtitle: string;
  status: string;
  issuedAt: string | null;
  source: string;
}

export interface WfTaskRow {
  id: string;
  workflowId: string;
  requestId: string;
  key: string;
  title: string;
  description: string;
  taskType: 'automated' | 'human_approval' | 'department_task';
  departmentId: string;
  departmentName: string;
  assignedRole: UserRole;
  assigneeUid: string | null;
  assigneeName: string;
  dependencies: string[];
  status: 'pending' | 'active' | 'awaiting_approval' | 'completed' | 'rejected' | 'failed';
  expectedHours: number;
  actualHours: number | null;
  startedAt: string | null;
  expectedCompletionAt: string | null;
  actualCompletionAt: string | null;
  slaDeadline: string | null;
  policyRefs: string[];
  executionResult: string | null;
  order: number;
  posX: number;
  posY: number;
  createdAt: string;
  updatedAt: string;
}

export interface WfApprovalRow {
  id: string;
  workflowId: string;
  taskId: string;
  requestId: string;
  requiredRole: UserRole;
  stageName: string;
  stageOrder: number;
  status: 'locked' | 'pending' | 'approved' | 'rejected' | 'clarification_requested';
  approverUid: string | null;
  approverName: string | null;
  approverRole: string | null;
  decisionComment: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WfApprovalHistoryRow {
  id: string;
  approvalId: string;
  taskId: string;
  workflowId: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  action: string;
  comment: string | null;
  previousStatus: string | null;
  newStatus: string;
  createdAt: string;
}

export interface WfPolicyEvalRow {
  id: string;
  requestId: string;
  policyId: string;
  policyCode: string;
  policyTitle: string;
  result: 'pass' | 'fail' | 'warning' | 'info';
  reason: string;
  evidence: string;
  evaluatedBy: string;
  evaluatedByUid: string;
  createdAt: string;
}

export interface WfQuotationRow {
  id: string;
  requestId: string;
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  vendorVerificationStatus: 'verified' | 'pending' | 'rejected';
  vendorRating: number;
  itemSummary: string;
  amount: number;
  currency: string;
  deliveryDays: number;
  warrantyMonths: number;
  selected: boolean;
  status: 'received' | 'shortlisted' | 'selected' | 'rejected';
  submittedAt: string;
}

export interface WfPurchaseOrderRow {
  id: string;
  poNumber: string;
  requestId: string;
  workflowId: string;
  vendorId: string;
  vendorName: string;
  totalAmount: number;
  currency: string;
  itemsSummary: string;
  approvedBySummary: string;
  status: 'issued' | 'fulfilled' | 'cancelled';
  issuedByUid: string;
  issuedAt: string;
}

export interface WfTimelineLogRow {
  id: string;
  requestId: string;
  workflowId: string;
  taskId: string | null;
  eventType: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  departmentId: string | null;
  description: string;
  previousState: string | null;
  newState: string | null;
  policyRef: string | null;
  createdAt: string;
}

const DEPT_NAMES: Record<string, string> = {
  DEV: 'Development',
  FIN: 'Finance',
  PROC: 'Procurement',
  HR: 'HR',
  IT: 'IT',
  ADM: 'Administration',
  'DEPT-IT': 'IT',
  'DEPT-FIN': 'Finance',
  'DEPT-PROC': 'Procurement',
  'DEPT-HR': 'Human Resources',
  'DEPT-OPS': 'Operations',
  'DEPT-ADMIN': 'Administration',
};

export function getDeptNameMap(db = getAuthDb()): Record<string, string> {
  const map: Record<string, string> = { ...DEPT_NAMES };
  try {
    const rows = db.prepare('SELECT id, name FROM departments').all() as Array<{ id: string; name: string }>;
    for (const r of rows) {
      map[String(r.id)] = String(r.name);
    }
  } catch {
    // Fallback to static map if table unavailable during bootstrap
  }
  return map;
}

function hoursAgo(h: number): string {
  return new Date(Date.now() - h * 3600 * 1000).toISOString();
}

function hoursAfter(iso: string, h: number): string {
  return new Date(new Date(iso).getTime() + h * 3600 * 1000).toISOString();
}

let initialized = false;

export function ensureWorkflowDb() {
  if (initialized) return getAuthDb();
  const db = getAuthDb();

  db.exec(`
    CREATE TABLE IF NOT EXISTS wf_requests (
      id TEXT PRIMARY KEY,
      request_number TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      request_type TEXT NOT NULL,
      department_id TEXT NOT NULL,
      department_name TEXT NOT NULL,
      requester_uid TEXT NOT NULL,
      requester_name TEXT NOT NULL,
      priority TEXT NOT NULL,
      status TEXT NOT NULL,
      estimated_cost REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'INR',
      quantity INTEGER NOT NULL DEFAULT 1,
      item_specs TEXT NOT NULL DEFAULT '',
      required_date TEXT,
      sla_deadline TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wf_workflows (
      id TEXT PRIMARY KEY,
      workflow_number TEXT NOT NULL UNIQUE,
      request_id TEXT NOT NULL,
      request_number TEXT NOT NULL,
      name TEXT NOT NULL,
      department_id TEXT NOT NULL,
      owner_uid TEXT NOT NULL,
      status TEXT NOT NULL,
      current_stage TEXT NOT NULL,
      sla_deadline TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (request_id) REFERENCES wf_requests(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wf_tasks (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL,
      request_id TEXT NOT NULL,
      task_key TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      task_type TEXT NOT NULL,
      department_id TEXT NOT NULL,
      assigned_role TEXT NOT NULL,
      assignee_uid TEXT,
      assignee_name TEXT NOT NULL,
      dependencies_json TEXT NOT NULL,
      status TEXT NOT NULL,
      expected_hours REAL NOT NULL DEFAULT 4,
      actual_hours REAL,
      started_at TEXT,
      expected_completion_at TEXT,
      actual_completion_at TEXT,
      sla_deadline TEXT,
      policy_refs_json TEXT NOT NULL DEFAULT '[]',
      execution_result TEXT,
      stage_order INTEGER NOT NULL,
      pos_x REAL NOT NULL,
      pos_y REAL NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(workflow_id, task_key),
      FOREIGN KEY (workflow_id) REFERENCES wf_workflows(id) ON DELETE CASCADE,
      FOREIGN KEY (request_id) REFERENCES wf_requests(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wf_approvals (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      request_id TEXT NOT NULL,
      required_role TEXT NOT NULL,
      stage_name TEXT NOT NULL,
      stage_order INTEGER NOT NULL,
      status TEXT NOT NULL,
      approver_uid TEXT,
      approver_name TEXT,
      approver_role TEXT,
      decision_comment TEXT,
      decided_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (workflow_id) REFERENCES wf_workflows(id) ON DELETE CASCADE,
      FOREIGN KEY (task_id) REFERENCES wf_tasks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wf_approval_history (
      id TEXT PRIMARY KEY,
      approval_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      workflow_id TEXT NOT NULL,
      actor_uid TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      comment TEXT,
      previous_status TEXT,
      new_status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (approval_id) REFERENCES wf_approvals(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wf_policy_evaluations (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL,
      policy_id TEXT NOT NULL,
      policy_code TEXT NOT NULL,
      policy_title TEXT NOT NULL,
      result TEXT NOT NULL,
      reason TEXT NOT NULL,
      evidence TEXT NOT NULL,
      evaluated_by TEXT NOT NULL,
      evaluated_by_uid TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (request_id) REFERENCES wf_requests(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wf_quotations (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL,
      vendor_id TEXT NOT NULL,
      vendor_code TEXT NOT NULL,
      vendor_name TEXT NOT NULL,
      vendor_verification_status TEXT NOT NULL,
      vendor_rating REAL NOT NULL DEFAULT 4.5,
      item_summary TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      delivery_days INTEGER NOT NULL DEFAULT 7,
      warranty_months INTEGER NOT NULL DEFAULT 12,
      selected INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      submitted_at TEXT NOT NULL,
      FOREIGN KEY (request_id) REFERENCES wf_requests(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wf_purchase_orders (
      id TEXT PRIMARY KEY,
      po_number TEXT NOT NULL UNIQUE,
      request_id TEXT NOT NULL,
      workflow_id TEXT NOT NULL,
      vendor_id TEXT NOT NULL,
      vendor_name TEXT NOT NULL,
      total_amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      items_summary TEXT NOT NULL,
      approved_by_summary TEXT NOT NULL,
      status TEXT NOT NULL,
      issued_by_uid TEXT NOT NULL,
      issued_at TEXT NOT NULL,
      FOREIGN KEY (request_id) REFERENCES wf_requests(id) ON DELETE CASCADE,
      FOREIGN KEY (workflow_id) REFERENCES wf_workflows(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wf_execution_logs (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL,
      workflow_id TEXT NOT NULL,
      task_id TEXT,
      event_type TEXT NOT NULL,
      actor_uid TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      department_id TEXT,
      description TEXT NOT NULL,
      previous_state TEXT,
      new_state TEXT,
      policy_ref TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (workflow_id) REFERENCES wf_workflows(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wf_policies (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      category TEXT NOT NULL DEFAULT 'Governance',
      rule_type TEXT NOT NULL DEFAULT 'custom',
      description TEXT NOT NULL,
      excerpt TEXT NOT NULL DEFAULT '',
      threshold_min REAL,
      threshold_max REAL,
      required_roles_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active',
      active INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wf_vendors (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'pending',
      registration_status TEXT NOT NULL DEFAULT 'registered',
      categories_json TEXT NOT NULL DEFAULT '[]',
      category TEXT NOT NULL DEFAULT 'General',
      rating REAL,
      active INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wf_workflow_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      request_type TEXT NOT NULL DEFAULT 'procurement',
      description TEXT NOT NULL DEFAULT '',
      stages_json TEXT NOT NULL DEFAULT '[]',
      stages_count INTEGER NOT NULL DEFAULT 0,
      sla_hours INTEGER NOT NULL DEFAULT 48,
      active INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wf_notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      workflow_id TEXT,
      request_id TEXT,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (workflow_id) REFERENCES wf_workflows(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wf_demo_seed_runs (
      id TEXT PRIMARY KEY,
      dataset_name TEXT NOT NULL,
      version TEXT NOT NULL,
      action TEXT NOT NULL,
      actor_user_id TEXT,
      summary_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_wf_tasks_workflow ON wf_tasks(workflow_id, stage_order);
    CREATE INDEX IF NOT EXISTS idx_wf_approvals_task ON wf_approvals(task_id);
    CREATE INDEX IF NOT EXISTS idx_wf_policy_req ON wf_policy_evaluations(request_id);
    CREATE INDEX IF NOT EXISTS idx_wf_quotes_req ON wf_quotations(request_id);
    CREATE INDEX IF NOT EXISTS idx_wf_logs_wf ON wf_execution_logs(workflow_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_wf_notifications_user ON wf_notifications(user_id, created_at DESC);
  `);

  // Safe idempotent migrations to add is_demo column to pre-existing workflow tables
  const workflowTables = [
    'wf_requests',
    'wf_workflows',
    'wf_tasks',
    'wf_approvals',
    'wf_approval_history',
    'wf_policy_evaluations',
    'wf_quotations',
    'wf_purchase_orders',
    'wf_execution_logs',
  ];
  for (const tbl of workflowTables) {
    ensureTableColumn(db, tbl, 'is_demo', 'INTEGER NOT NULL DEFAULT 0');
  }

  // Also ensure workflow tables have helpful indexes on is_demo for fast counts/resets
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_wf_requests_demo ON wf_requests(is_demo);
    CREATE INDEX IF NOT EXISTS idx_wf_workflows_demo ON wf_workflows(is_demo);
    CREATE INDEX IF NOT EXISTS idx_wf_tasks_demo ON wf_tasks(is_demo);
  `);

  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM wf_workflows').get() as { cnt: number };
  if (Number(countRow.cnt) === 0) {
    seedWorkflows(db);
  }

  initialized = true;
  return db;
}

interface SeedWorkflowSpec {
  id: string;
  reqNum: string;
  wfNum: string;
  title: string;
  description: string;
  type: string;
  dept: string;
  requesterUid: string;
  requesterName: string;
  mgrUid: string;
  mgrName: string;
  priority: string;
  cost: number;
  qty: number;
  specs: string;
  createdHoursAgo: number;
  // Status of each of the 9 canonical stages
  stagePreset: 'vpn_active' | 'completed' | 'awaiting_mgr' | 'rejected_vendor' | 'in_exec' | 'awaiting_dir';
  poNumber?: string;
  poVendorId?: string;
  poVendorName?: string;
  quotes?: Array<{
    vendorId: string;
    vendorCode: string;
    vendorName: string;
    verification: 'verified' | 'pending' | 'rejected';
    rating: number;
    amount: number;
    deliveryDays: number;
    warrantyMonths: number;
    selected: boolean;
    status: 'received' | 'shortlisted' | 'selected' | 'rejected';
  }>;
  policyResultOverrides?: {
    budgetPass?: boolean;
    vendorFailReason?: string;
  };
}

function seedWorkflows(db: ReturnType<typeof getAuthDb>) {
  const specs: SeedWorkflowSpec[] = [
    {
      id: 'req-d05',
      reqNum: 'REQ-2026-0005',
      wfNum: 'WF-2026-0005',
      title: 'VPN Gateway Redundancy Nodes',
      description: 'Procure two dual-WAN high-availability firewall and VPN gateway redundancy appliances for the Bengaluru primary data centre.',
      type: 'procurement',
      dept: 'IT',
      requesterUid: 'demo-it-01',
      requesterName: 'Karthik Iyer',
      mgrUid: 'demo-mgr-dev',
      mgrName: 'Rohan Kulkarni',
      priority: 'high',
      cost: 165000,
      qty: 2,
      specs: 'Dual-WAN HA Firewall Appliances, 10Gbps IPSec throughput, redundant PSU',
      createdHoursAgo: 44,
      stagePreset: 'vpn_active',
      quotes: [
        {
          vendorId: 'vnd-apex',
          vendorCode: 'VND-001',
          vendorName: 'Apex Enterprise Hardware Pvt Ltd',
          verification: 'verified',
          rating: 4.8,
          amount: 158500,
          deliveryDays: 5,
          warrantyMonths: 36,
          selected: true,
          status: 'shortlisted',
        },
        {
          vendorId: 'vnd-nexus',
          vendorCode: 'VND-002',
          vendorName: 'Nexus IT Systems India',
          verification: 'verified',
          rating: 4.6,
          amount: 164200,
          deliveryDays: 7,
          warrantyMonths: 24,
          selected: false,
          status: 'received',
        },
        {
          vendorId: 'vnd-meridian',
          vendorCode: 'VND-005',
          vendorName: 'Meridian QuickTech Supplies',
          verification: 'pending',
          rating: 3.9,
          amount: 149000,
          deliveryDays: 12,
          warrantyMonths: 12,
          selected: false,
          status: 'rejected',
        },
      ],
    },
    {
      id: 'req-d01',
      reqNum: 'REQ-2026-0001',
      wfNum: 'WF-2026-0001',
      title: 'Developer Workstations Q1 Batch',
      description: 'Seven enterprise engineering laptops for newly onboarded backend and platform engineers.',
      type: 'procurement',
      dept: 'DEV',
      requesterUid: 'demo-emp-01',
      requesterName: 'Arjun Sharma',
      mgrUid: 'demo-mgr-dev',
      mgrName: 'Rohan Kulkarni',
      priority: 'high',
      cost: 420000,
      qty: 7,
      specs: '16GB RAM, 512GB NVMe SSD, 14-inch matte display, 3-yr onsite support',
      createdHoursAgo: 180,
      stagePreset: 'completed',
      poNumber: 'PO-2026-1901',
      poVendorId: 'vnd-apex',
      poVendorName: 'Apex Enterprise Hardware Pvt Ltd',
      quotes: [
        {
          vendorId: 'vnd-apex',
          vendorCode: 'VND-001',
          vendorName: 'Apex Enterprise Hardware Pvt Ltd',
          verification: 'verified',
          rating: 4.8,
          amount: 412000,
          deliveryDays: 5,
          warrantyMonths: 36,
          selected: true,
          status: 'selected',
        },
        {
          vendorId: 'vnd-nexus',
          vendorCode: 'VND-002',
          vendorName: 'Nexus IT Systems India',
          verification: 'verified',
          rating: 4.6,
          amount: 428500,
          deliveryDays: 8,
          warrantyMonths: 24,
          selected: false,
          status: 'received',
        },
      ],
    },
    {
      id: 'req-d02',
      reqNum: 'REQ-2026-0002',
      wfNum: 'WF-2026-0002',
      title: 'Cloud Observability Annual Renewal',
      description: 'Annual enterprise APM and distributed tracing subscription covering 150 production hosts.',
      type: 'software_license',
      dept: 'IT',
      requesterUid: 'demo-it-01',
      requesterName: 'Karthik Iyer',
      mgrUid: 'demo-mgr-dev',
      mgrName: 'Rohan Kulkarni',
      priority: 'high',
      cost: 285000,
      qty: 1,
      specs: 'Enterprise APM 150 hosts + 30-day log retention',
      createdHoursAgo: 140,
      stagePreset: 'in_exec',
      poNumber: 'PO-2026-1902',
      poVendorId: 'vnd-cloudstack',
      poVendorName: 'CloudScale SaaS Solutions',
      quotes: [
        {
          vendorId: 'vnd-cloudstack',
          vendorCode: 'VND-003',
          vendorName: 'CloudScale SaaS Solutions',
          verification: 'verified',
          rating: 4.9,
          amount: 282000,
          deliveryDays: 2,
          warrantyMonths: 12,
          selected: true,
          status: 'selected',
        },
      ],
    },
    {
      id: 'req-d06',
      reqNum: 'REQ-2026-0006',
      wfNum: 'WF-2026-0006',
      title: 'Recruitment Platform Credits',
      description: 'Purchase 500 sourcing and assessment credits for Q2 technical hiring drives.',
      type: 'software_license',
      dept: 'HR',
      requesterUid: 'demo-emp-01',
      requesterName: 'Ananya Verma',
      mgrUid: 'demo-mgr-dev',
      mgrName: 'Rohan Kulkarni',
      priority: 'medium',
      cost: 54000,
      qty: 1,
      specs: '500 sourcing credits valid for 12 months',
      createdHoursAgo: 28,
      stagePreset: 'awaiting_mgr',
      quotes: [],
    },
    {
      id: 'req-d07',
      reqNum: 'REQ-2026-0007',
      wfNum: 'WF-2026-0007',
      title: 'Finance External Tax Audit Advisory',
      description: 'Statutory FY26 corporate tax filing and compliance audit engagement.',
      type: 'procurement',
      dept: 'FIN',
      requesterUid: 'demo-fin-01',
      requesterName: 'Meera Nair',
      mgrUid: 'demo-dir-01',
      mgrName: 'Priya Menon',
      priority: 'high',
      cost: 130000,
      qty: 1,
      specs: 'FY26 statutory filing & transfer pricing review',
      createdHoursAgo: 72,
      stagePreset: 'awaiting_dir',
      quotes: [
        {
          vendorId: 'vnd-cloudstack',
          vendorCode: 'VND-003',
          vendorName: 'CloudScale SaaS Solutions',
          verification: 'verified',
          rating: 4.9,
          amount: 128000,
          deliveryDays: 10,
          warrantyMonths: 12,
          selected: true,
          status: 'shortlisted',
        },
      ],
    },
    {
      id: 'req-d13',
      reqNum: 'REQ-2026-0013',
      wfNum: 'WF-2026-0013',
      title: 'Unverified Supplier Cable Bulk Order',
      description: 'Bulk Cat6 patch cable procurement proposed through Orbit Traders.',
      type: 'procurement',
      dept: 'IT',
      requesterUid: 'demo-it-01',
      requesterName: 'Karthik Iyer',
      mgrUid: 'demo-mgr-dev',
      mgrName: 'Rohan Kulkarni',
      priority: 'low',
      cost: 48000,
      qty: 200,
      specs: 'Cat6 patch cables via Orbit Traders (unverified supplier)',
      createdHoursAgo: 96,
      stagePreset: 'rejected_vendor',
      quotes: [
        {
          vendorId: 'vnd-orbit',
          vendorCode: 'VND-006',
          vendorName: 'Orbit Traders (Unverified)',
          verification: 'rejected',
          rating: 2.1,
          amount: 46500,
          deliveryDays: 14,
          warrantyMonths: 0,
          selected: false,
          status: 'rejected',
        },
      ],
      policyResultOverrides: {
        vendorFailReason: 'Supplier Orbit Traders failed mandatory GST/ISO verification under POL-004.',
      },
    },
  ];

  const insertReq = db.prepare(`
    INSERT INTO wf_requests (
      id, request_number, title, description, request_type, department_id, department_name,
      requester_uid, requester_name, priority, status, estimated_cost, currency, quantity,
      item_specs, required_date, sla_deadline, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?, ?, ?, ?)
  `);

  const insertWf = db.prepare(`
    INSERT INTO wf_workflows (
      id, workflow_number, request_id, request_number, name, department_id, owner_uid,
      status, current_stage, sla_deadline, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertTask = db.prepare(`
    INSERT INTO wf_tasks (
      id, workflow_id, request_id, task_key, title, description, task_type, department_id,
      assigned_role, assignee_uid, assignee_name, dependencies_json, status, expected_hours,
      actual_hours, started_at, expected_completion_at, actual_completion_at, sla_deadline,
      policy_refs_json, execution_result, stage_order, pos_x, pos_y, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertApproval = db.prepare(`
    INSERT INTO wf_approvals (
      id, workflow_id, task_id, request_id, required_role, stage_name, stage_order,
      status, approver_uid, approver_name, approver_role, decision_comment, decided_at,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertApprovalHist = db.prepare(`
    INSERT INTO wf_approval_history (
      id, approval_id, task_id, workflow_id, actor_uid, actor_name, actor_role,
      action, comment, previous_status, new_status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertPolicy = db.prepare(`
    INSERT INTO wf_policy_evaluations (
      id, request_id, policy_id, policy_code, policy_title, result, reason, evidence,
      evaluated_by, evaluated_by_uid, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertQuote = db.prepare(`
    INSERT INTO wf_quotations (
      id, request_id, vendor_id, vendor_code, vendor_name, vendor_verification_status,
      vendor_rating, item_summary, amount, currency, delivery_days, warranty_months,
      selected, status, submitted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?, ?, ?)
  `);

  const insertPo = db.prepare(`
    INSERT INTO wf_purchase_orders (
      id, po_number, request_id, workflow_id, vendor_id, vendor_name, total_amount,
      currency, items_summary, approved_by_summary, status, issued_by_uid, issued_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'INR', ?, ?, 'issued', 'demo-proc-01', ?)
  `);

  const insertLog = db.prepare(`
    INSERT INTO wf_execution_logs (
      id, request_id, workflow_id, task_id, event_type, actor_uid, actor_name, actor_role,
      department_id, description, previous_state, new_state, policy_ref, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const s of specs) {
      const createdAt = hoursAgo(s.createdHoursAgo);
      const slaDeadline = hoursAfter(createdAt, 96);
      const wfId = `wf-${s.id}`;
      const deptName = DEPT_NAMES[s.dept] || s.dept;

      const wfStatus =
        s.stagePreset === 'completed'
          ? 'completed'
          : s.stagePreset === 'rejected_vendor'
            ? 'rejected'
            : s.stagePreset === 'in_exec'
              ? 'active'
              : 'awaiting_approval';

      const currentStageLabel =
        s.stagePreset === 'vpn_active'
          ? 'Finance Authorisation & Vendor Quotation Collection'
          : s.stagePreset === 'completed'
            ? 'Workflow Completion'
            : s.stagePreset === 'awaiting_mgr'
              ? 'Department Manager Approval'
              : s.stagePreset === 'awaiting_dir'
                ? 'Director Approval'
                : s.stagePreset === 'in_exec'
                  ? 'Purchase Execution'
                  : 'Rejected — Vendor Verification';

      insertReq.run(
        s.id,
        s.reqNum,
        s.title,
        s.description,
        s.type,
        s.dept,
        deptName,
        s.requesterUid,
        s.requesterName,
        s.priority,
        wfStatus === 'active' ? 'in_progress' : wfStatus,
        s.cost,
        s.qty,
        s.specs,
        hoursAfter(createdAt, 240).slice(0, 10),
        slaDeadline,
        createdAt,
        hoursAfter(createdAt, 12)
      );

      insertWf.run(
        wfId,
        s.wfNum,
        s.id,
        s.reqNum,
        s.title,
        s.dept,
        s.requesterUid,
        wfStatus,
        currentStageLabel,
        slaDeadline,
        createdAt,
        hoursAfter(createdAt, 12)
      );

      // Canonical 9-stage connected DAG with parallel fork after Dept Manager Approval
      // Columns spaced cleanly (x: 20, 290, 560, 830 [top/bottom], 1100, 1370, 1640, 1910)
      type StageStatus = WfTaskRow['status'];
      const st: Record<string, StageStatus> =
        s.stagePreset === 'vpn_active'
          ? {
              request_submission: 'completed',
              ai_policy_validation: 'completed',
              mgr_approval: 'completed',
              finance_approval: 'awaiting_approval',
              vendor_verification_quotes: 'active',
              director_approval: 'pending',
              generate_po: 'pending',
              purchase_execution: 'pending',
              workflow_completion: 'pending',
            }
          : s.stagePreset === 'completed'
            ? {
                request_submission: 'completed',
                ai_policy_validation: 'completed',
                mgr_approval: 'completed',
                finance_approval: 'completed',
                vendor_verification_quotes: 'completed',
                director_approval: 'completed',
                generate_po: 'completed',
                purchase_execution: 'completed',
                workflow_completion: 'completed',
              }
            : s.stagePreset === 'in_exec'
              ? {
                  request_submission: 'completed',
                  ai_policy_validation: 'completed',
                  mgr_approval: 'completed',
                  finance_approval: 'completed',
                  vendor_verification_quotes: 'completed',
                  director_approval: 'completed',
                  generate_po: 'completed',
                  purchase_execution: 'active',
                  workflow_completion: 'pending',
                }
              : s.stagePreset === 'awaiting_dir'
                ? {
                    request_submission: 'completed',
                    ai_policy_validation: 'completed',
                    mgr_approval: 'completed',
                    finance_approval: 'completed',
                    vendor_verification_quotes: 'completed',
                    director_approval: 'awaiting_approval',
                    generate_po: 'pending',
                    purchase_execution: 'pending',
                    workflow_completion: 'pending',
                  }
                : s.stagePreset === 'awaiting_mgr'
                  ? {
                      request_submission: 'completed',
                      ai_policy_validation: 'completed',
                      mgr_approval: 'awaiting_approval',
                      finance_approval: 'pending',
                      vendor_verification_quotes: 'pending',
                      director_approval: 'pending',
                      generate_po: 'pending',
                      purchase_execution: 'pending',
                      workflow_completion: 'pending',
                    }
                  : {
                      request_submission: 'completed',
                      ai_policy_validation: 'completed',
                      mgr_approval: 'completed',
                      finance_approval: 'completed',
                      vendor_verification_quotes: 'rejected',
                      director_approval: 'pending',
                      generate_po: 'pending',
                      purchase_execution: 'pending',
                      workflow_completion: 'pending',
                    };

      const nineStages: Array<{
        key: string;
        title: string;
        description: string;
        taskType: WfTaskRow['taskType'];
        dept: string;
        role: UserRole;
        assigneeUid: string;
        assigneeName: string;
        deps: string[];
        expectedHours: number;
        offsetHours: number;
        actualHoursDone: number;
        policyRefs: string[];
        order: number;
        posX: number;
        posY: number;
        resultDone: string;
      }> = [
        {
          key: 'request_submission',
          title: 'Request Submission',
          description: 'Structured business request captured with quantity, item specifications, priority, and department attribution.',
          taskType: 'automated',
          dept: s.dept,
          role: 'employee',
          assigneeUid: s.requesterUid,
          assigneeName: s.requesterName,
          deps: [],
          expectedHours: 1,
          offsetHours: 0,
          actualHoursDone: 0.2,
          policyRefs: ['POL-001'],
          order: 1,
          posX: 20,
          posY: 165,
          resultDone: `Submitted ${s.reqNum} (${s.qty} unit(s), ₹${s.cost.toLocaleString('en-IN')}) by ${s.requesterName}.`,
        },
        {
          key: 'ai_policy_validation',
          title: 'AI Understanding and Policy Validation',
          description: 'Automated request extraction, policy retrieval, and deterministic validation against POL-001 through POL-007.',
          taskType: 'automated',
          dept: 'ADM',
          role: 'administrator',
          assigneeUid: 'system-policy-engine',
          assigneeName: 'FlowPilot Policy Engine',
          deps: ['request_submission'],
          expectedHours: 1,
          offsetHours: 0.5,
          actualHoursDone: 0.4,
          policyRefs: s.cost > 100000 ? ['POL-003', 'POL-004', 'POL-005'] : ['POL-002', 'POL-004', 'POL-005'],
          order: 2,
          posX: 295,
          posY: 165,
          resultDone: s.policyResultOverrides?.vendorFailReason
            ? `Flagged vendor risk: ${s.policyResultOverrides.vendorFailReason}`
            : `Extracted fields verified. Triggered ${s.cost > 100000 ? '3-tier high-value' : '2-tier standard'} approval path.`,
        },
        {
          key: 'mgr_approval',
          title: 'Department Manager Approval',
          description: 'Department head validates business justification, operational urgency, and specification completeness.',
          taskType: 'human_approval',
          dept: s.dept,
          role: 'department_manager',
          assigneeUid: s.mgrUid,
          assigneeName: s.mgrName,
          deps: ['ai_policy_validation'],
          expectedHours: 6,
          offsetHours: 2,
          actualHoursDone: 4.5,
          policyRefs: s.cost > 100000 ? ['POL-003'] : ['POL-002'],
          order: 3,
          posX: 570,
          posY: 165,
          resultDone: `Approved by ${s.mgrName}. Unlocks parallel Finance Authorisation and Vendor Quotation Collection.`,
        },
        {
          key: 'finance_approval',
          title: 'Finance Authorisation',
          description: 'Review departmental budget ledger, verify funds availability, and authorise financial commitment.',
          taskType: 'human_approval',
          dept: 'FIN',
          role: 'finance_manager',
          assigneeUid: 'demo-fin-01',
          assigneeName: 'Meera Nair',
          deps: ['mgr_approval'],
          expectedHours: 8,
          offsetHours: 8,
          actualHoursDone: 6.2,
          policyRefs: ['POL-005', s.cost > 100000 ? 'POL-003' : 'POL-002'],
          order: 4,
          posX: 845,
          posY: 50,
          resultDone: `Budget of ₹${s.cost.toLocaleString('en-IN')} verified and authorised by Meera Nair.`,
        },
        {
          key: 'vendor_verification_quotes',
          title: 'Vendor Verification and Quotation Collection',
          description: 'Validate supplier compliance (GST, ISO, registry status) and collect competitive quotations.',
          taskType: 'department_task',
          dept: 'PROC',
          role: 'procurement_officer',
          assigneeUid: 'demo-proc-01',
          assigneeName: 'Vikram Deshmukh',
          deps: ['mgr_approval'],
          expectedHours: 10,
          offsetHours: 8,
          actualHoursDone: 9.0,
          policyRefs: ['POL-004'],
          order: 5,
          posX: 845,
          posY: 280,
          resultDone: s.policyResultOverrides?.vendorFailReason
            ? s.policyResultOverrides.vendorFailReason
            : `Collected ${s.quotes?.length || 0} vendor quotation(s); shortlisted best compliant bid.`,
        },
        {
          key: 'director_approval',
          title: 'Director Approval',
          description: 'Executive authorisation gate required once both Finance Authorisation and Vendor Quotations complete.',
          taskType: 'human_approval',
          dept: 'ADM',
          role: 'director',
          assigneeUid: 'demo-dir-01',
          assigneeName: 'Priya Menon',
          deps: ['finance_approval', 'vendor_verification_quotes'],
          expectedHours: 12,
          offsetHours: 20,
          actualHoursDone: 9.5,
          policyRefs: ['POL-003'],
          order: 6,
          posX: 1120,
          posY: 165,
          resultDone: 'Executive approval granted by Priya Menon for selected verified vendor bid.',
        },
        {
          key: 'generate_po',
          title: 'Purchase Order Generation',
          description: 'Generate an idempotent purchase order to the winning verified vendor and reserve funds.',
          taskType: 'automated',
          dept: 'PROC',
          role: 'procurement_officer',
          assigneeUid: 'demo-proc-01',
          assigneeName: 'Vikram Deshmukh',
          deps: ['director_approval'],
          expectedHours: 2,
          offsetHours: 32,
          actualHoursDone: 1.0,
          policyRefs: ['POL-006', 'POL-004'],
          order: 7,
          posX: 1395,
          posY: 165,
          resultDone: s.poNumber
            ? `Issued ${s.poNumber} to ${s.poVendorName}.`
            : 'Idempotent PO issued to selected verified vendor.',
        },
        {
          key: 'purchase_execution',
          title: 'Purchase Execution',
          description: 'Track vendor fulfilment, shipping milestones, delivery inspection, and goods receipt.',
          taskType: 'department_task',
          dept: 'PROC',
          role: 'procurement_officer',
          assigneeUid: 'demo-proc-01',
          assigneeName: 'Vikram Deshmukh',
          deps: ['generate_po'],
          expectedHours: 24,
          offsetHours: 34,
          actualHoursDone: 21.0,
          policyRefs: ['POL-007'],
          order: 8,
          posX: 1670,
          posY: 165,
          resultDone: 'Delivery confirmed, hardware serial numbers logged, and goods receipt accepted.',
        },
        {
          key: 'workflow_completion',
          title: 'Workflow Completion',
          description: 'Finalize ledger settlement, notify requesting department, and archive immutable audit record.',
          taskType: 'automated',
          dept: s.dept,
          role: 'administrator',
          assigneeUid: 'system-policy-engine',
          assigneeName: 'FlowPilot Automation',
          deps: ['purchase_execution'],
          expectedHours: 1,
          offsetHours: 56,
          actualHoursDone: 0.3,
          policyRefs: ['POL-007'],
          order: 9,
          posX: 1945,
          posY: 165,
          resultDone: 'All 9 workflow stages completed, budget committed, and stakeholders notified.',
        },
      ];

      for (const stage of nineStages) {
        const taskId = `task-${stage.key}-${s.id}`;
        const status = st[stage.key];
        const startedAt = status === 'pending' ? null : hoursAfter(createdAt, stage.offsetHours);
        const expectedCompletionAt = hoursAfter(createdAt, stage.offsetHours + stage.expectedHours);
        const actualCompletionAt =
          status === 'completed' || status === 'rejected'
            ? hoursAfter(createdAt, stage.offsetHours + stage.actualHoursDone)
            : null;
        const actualHours = status === 'completed' || status === 'rejected' ? stage.actualHoursDone : null;
        const execResult = status === 'completed' || status === 'rejected' ? stage.resultDone : null;

        insertTask.run(
          taskId,
          wfId,
          s.id,
          stage.key,
          stage.title,
          stage.description,
          stage.taskType,
          stage.dept,
          stage.role,
          stage.assigneeUid,
          stage.assigneeName,
          JSON.stringify(stage.deps),
          status,
          stage.expectedHours,
          actualHours,
          startedAt,
          expectedCompletionAt,
          actualCompletionAt,
          hoursAfter(createdAt, stage.offsetHours + stage.expectedHours + 4),
          JSON.stringify(stage.policyRefs),
          execResult,
          stage.order,
          stage.posX,
          stage.posY,
          createdAt,
          actualCompletionAt || startedAt || createdAt
        );

        // Seed approval records for every human_approval gate
        if (stage.taskType === 'human_approval') {
          const aprId = `apr-${stage.key}-${s.id}`;
          const aprStatus =
            status === 'completed'
              ? 'approved'
              : status === 'rejected'
                ? 'rejected'
                : status === 'awaiting_approval'
                  ? 'pending'
                  : 'locked';
          const decidedAt = aprStatus === 'approved' || aprStatus === 'rejected' ? actualCompletionAt : null;
          const comment =
            aprStatus === 'approved'
              ? `Reviewed and approved under ${(stage.policyRefs || []).join(', ')}.`
              : null;

          insertApproval.run(
            aprId,
            wfId,
            taskId,
            s.id,
            stage.role,
            stage.title,
            stage.order,
            aprStatus,
            decidedAt ? stage.assigneeUid : null,
            decidedAt ? stage.assigneeName : null,
            decidedAt ? stage.role : null,
            comment,
            decidedAt,
            createdAt,
            decidedAt || createdAt
          );

          if (decidedAt) {
            insertApprovalHist.run(
              crypto.randomUUID(),
              aprId,
              taskId,
              wfId,
              stage.assigneeUid,
              stage.assigneeName,
              stage.role,
              'approved',
              comment,
              'pending',
              'approved',
              decidedAt
            );
          } else if (aprStatus === 'pending') {
            insertApprovalHist.run(
              crypto.randomUUID(),
              aprId,
              taskId,
              wfId,
              'system-policy-engine',
              'FlowPilot Workflow Engine',
              'administrator',
              'awaiting_decision',
              `Gate unlocked and queued for ${stage.role.replace(/_/g, ' ')} review.`,
              'locked',
              'pending',
              startedAt || createdAt
            );
          }
        }
      }

      // Seed real deterministic policy evaluations for every request
      const policyEntries: Array<{
        code: string;
        title: string;
        result: 'pass' | 'fail' | 'warning' | 'info';
        reason: string;
        evidence: string;
      }> = [
        {
          code: s.cost > 100000 ? 'POL-003' : 'POL-002',
          title:
            s.cost > 100000
              ? 'High-Value Capital Approval (Above ₹1,00,000)'
              : 'Mid-Value Purchase Approval (₹25,000 – ₹1,00,000)',
          result: 'info',
          reason:
            s.cost > 100000
              ? 'Triggered three-tier approval sequence: Department Manager → Finance Authorisation → Director Approval.'
              : 'Triggered two-tier approval sequence: Department Manager → Finance Authorisation.',
          evidence: `Estimated cost ₹${s.cost.toLocaleString('en-IN')} exceeds policy threshold of ${s.cost > 100000 ? '₹1,00,000' : '₹25,000'}.`,
        },
        {
          code: 'POL-005',
          title: 'Departmental Budget Availability Rule',
          result: s.policyResultOverrides?.budgetPass === false ? 'fail' : 'pass',
          reason:
            s.policyResultOverrides?.budgetPass === false
              ? `Insufficient unreserved budget available in ${deptName}.`
              : `${deptName} ledger has sufficient unreserved budget to cover ₹${s.cost.toLocaleString('en-IN')}.`,
          evidence: `Department ${s.dept} · Available balance verified prior to Finance Authorisation.`,
        },
        {
          code: 'POL-004',
          title: 'Verified Vendor Mandate',
          result: s.policyResultOverrides?.vendorFailReason ? 'fail' : 'pass',
          reason:
            s.policyResultOverrides?.vendorFailReason ||
            `${(s.quotes || []).filter((q) => q.verification === 'verified').length} compliance-verified vendor(s) eligible for quotation & PO issuance.`,
          evidence: s.policyResultOverrides?.vendorFailReason
            ? 'Vendor status: rejected / unregistered — blocked by POL-004.'
            : `Registry check against GST, ISO & active vendor flag.`,
        },
        {
          code: 'POL-006',
          title: 'Purchase Order Release Gate',
          result: 'info',
          reason: 'PO generation remains locked until Department Manager, Finance, and Director approvals are recorded.',
          evidence: `Current state: ${wfStatus === 'completed' || s.stagePreset === 'in_exec' ? 'All approval gates passed — PO released.' : 'Awaiting required human sign-offs.'}`,
        },
        {
          code: 'POL-007',
          title: 'SLA Breach & Escalation Policy',
          result: s.stagePreset === 'vpn_active' ? 'warning' : 'pass',
          reason:
            s.stagePreset === 'vpn_active'
              ? 'Finance Authorisation and Quotation Collection are running in parallel against 96h end-to-end SLA.'
              : 'Workflow SLA monitoring armed with automated escalation thresholds.',
          evidence: `SLA deadline: ${slaDeadline.slice(0, 16).replace('T', ' ')} UTC.`,
        },
      ];

      for (const pe of policyEntries) {
        insertPolicy.run(
          crypto.randomUUID(),
          s.id,
          pe.code.toLowerCase(),
          pe.code,
          pe.title,
          pe.result,
          pe.reason,
          pe.evidence,
          'FlowPilot Policy Engine',
          'system-policy-engine',
          hoursAfter(createdAt, 0.5)
        );
      }

      // Seed real vendor quotations
      for (const q of s.quotes || []) {
        insertQuote.run(
          crypto.randomUUID(),
          s.id,
          q.vendorId,
          q.vendorCode,
          q.vendorName,
          q.verification,
          q.rating,
          `${s.qty}x ${s.title} (${s.specs})`,
          q.amount,
          q.deliveryDays,
          q.warrantyMonths,
          q.selected ? 1 : 0,
          q.status,
          hoursAfter(createdAt, 11)
        );
      }

      // Seed Purchase Order where issued
      if (s.poNumber && s.poVendorId && s.poVendorName) {
        insertPo.run(
          crypto.randomUUID(),
          s.poNumber,
          s.id,
          wfId,
          s.poVendorId,
          s.poVendorName,
          s.cost,
          `${s.qty}x ${s.title}`,
          'Department Manager → Finance Manager → Director',
          hoursAfter(createdAt, 33)
        );
      }

      // Seed chronological timeline events
      const events: Array<{ offset: number; type: string; actor: string; role: string; desc: string; prev: string | null; next: string; pol: string | null; taskKey?: string }> = [
        { offset: 0, type: 'REQUEST_CREATED', actor: s.requesterName, role: 'employee', desc: `Created ${s.reqNum} — ${s.title} (₹${s.cost.toLocaleString('en-IN')}).`, prev: null, next: 'submitted', pol: 'POL-001', taskKey: 'request_submission' },
        { offset: 0.4, type: 'AI_ANALYSIS_COMPLETED', actor: 'FlowPilot AI Agent', role: 'administrator', desc: `Extracted item specifications (${s.specs}), priority (${s.priority}), and department (${s.dept}).`, prev: 'submitted', next: 'validated', pol: null, taskKey: 'ai_policy_validation' },
        { offset: 0.6, type: 'POLICY_EVALUATION_COMPLETED', actor: 'FlowPilot Policy Engine', role: 'administrator', desc: s.policyResultOverrides?.vendorFailReason || `Evaluated 5 active governance rules; ${s.cost > 100000 ? '3-tier high-value' : '2-tier standard'} approval chain armed.`, prev: 'validated', next: 'in_review', pol: s.cost > 100000 ? 'POL-003, POL-004, POL-005' : 'POL-002, POL-004, POL-005', taskKey: 'ai_policy_validation' },
        { offset: 1.0, type: 'TASK_ASSIGNED', actor: 'FlowPilot Workflow Engine', role: 'administrator', desc: `Assigned Department Manager Approval to ${s.mgrName} (${s.dept}).`, prev: 'pending', next: 'awaiting_approval', pol: null, taskKey: 'mgr_approval' },
      ];

      if (s.stagePreset !== 'awaiting_mgr') {
        events.push({
          offset: 6.5,
          type: 'APPROVAL_GRANTED',
          actor: s.mgrName,
          role: 'department_manager',
          desc: `Department Manager approved ${s.reqNum}. Unlocked parallel Finance Authorisation and Vendor Verification & Quotation Collection.`,
          prev: 'awaiting_approval',
          next: 'completed',
          pol: s.cost > 100000 ? 'POL-003' : 'POL-002',
          taskKey: 'mgr_approval',
        });
        events.push({
          offset: 8.0,
          type: 'PARALLEL_TASKS_STARTED',
          actor: 'FlowPilot Workflow Engine',
          role: 'administrator',
          desc: 'Started Finance Authorisation (Meera Nair) and Vendor Verification & Quotation Collection (Vikram Deshmukh) in parallel.',
          prev: 'pending',
          next: 'active',
          pol: 'POL-004, POL-005',
        });
      }

      if (s.quotes && s.quotes.length > 0 && s.stagePreset !== 'awaiting_mgr') {
        events.push({
          offset: 11.5,
          type: 'QUOTATIONS_RECEIVED',
          actor: 'Vikram Deshmukh',
          role: 'procurement_officer',
          desc: `Recorded ${s.quotes.length} supplier quotation(s) for comparison under POL-004.`,
          prev: 'active',
          next: s.stagePreset === 'vpn_active' ? 'active' : 'completed',
          pol: 'POL-004',
          taskKey: 'vendor_verification_quotes',
        });
      }

      if (s.stagePreset === 'rejected_vendor') {
        events.push({
          offset: 14.0,
          type: 'POLICY_VIOLATION_REJECTED',
          actor: 'Vikram Deshmukh',
          role: 'procurement_officer',
          desc: 'Rejected Orbit Traders quotation — vendor failed GST/ISO verification under POL-004.',
          prev: 'active',
          next: 'rejected',
          pol: 'POL-004',
          taskKey: 'vendor_verification_quotes',
        });
      }

      if (s.stagePreset === 'awaiting_dir' || s.stagePreset === 'in_exec' || s.stagePreset === 'completed') {
        events.push({
          offset: 14.2,
          type: 'APPROVAL_GRANTED',
          actor: 'Meera Nair',
          role: 'finance_manager',
          desc: `Finance authorised ₹${s.cost.toLocaleString('en-IN')} from ${deptName} budget ledger.`,
          prev: 'awaiting_approval',
          next: 'completed',
          pol: 'POL-005',
          taskKey: 'finance_approval',
        });
        events.push({
          offset: 20.0,
          type: 'APPROVAL_REQUESTED',
          actor: 'FlowPilot Workflow Engine',
          role: 'administrator',
          desc: 'Both Finance Authorisation and Vendor Quotations complete — Director Approval unlocked for Priya Menon.',
          prev: 'locked',
          next: 'pending',
          pol: 'POL-003',
          taskKey: 'director_approval',
        });
      }

      if (s.stagePreset === 'in_exec' || s.stagePreset === 'completed') {
        events.push({
          offset: 29.5,
          type: 'APPROVAL_GRANTED',
          actor: 'Priya Menon',
          role: 'director',
          desc: 'Director approved high-value capital expenditure.',
          prev: 'awaiting_approval',
          next: 'completed',
          pol: 'POL-003',
          taskKey: 'director_approval',
        });
        events.push({
          offset: 33.0,
          type: 'PO_GENERATED',
          actor: 'Vikram Deshmukh',
          role: 'procurement_officer',
          desc: `Generated idempotent purchase order ${s.poNumber} to ${s.poVendorName}.`,
          prev: 'active',
          next: 'completed',
          pol: 'POL-006',
          taskKey: 'generate_po',
        });
        events.push({
          offset: 34.0,
          type: 'EXECUTION_STARTED',
          actor: 'Vikram Deshmukh',
          role: 'procurement_officer',
          desc: `Purchase execution dispatched to ${s.poVendorName} for fulfilment.`,
          prev: 'pending',
          next: 'active',
          pol: 'POL-007',
          taskKey: 'purchase_execution',
        });
      }

      if (s.stagePreset === 'completed') {
        events.push({
          offset: 55.0,
          type: 'EXECUTION_COMPLETED',
          actor: 'Vikram Deshmukh',
          role: 'procurement_officer',
          desc: 'Hardware delivery verified, serial numbers recorded, and goods receipt confirmed.',
          prev: 'active',
          next: 'completed',
          pol: 'POL-007',
          taskKey: 'purchase_execution',
        });
        events.push({
          offset: 56.5,
          type: 'WORKFLOW_COMPLETED',
          actor: 'FlowPilot Automation',
          role: 'administrator',
          desc: 'All 9 stages completed and archived with full immutable audit trail.',
          prev: 'active',
          next: 'completed',
          pol: 'POL-007',
          taskKey: 'workflow_completion',
        });
      }

      for (const ev of events) {
        insertLog.run(
          crypto.randomUUID(),
          s.id,
          wfId,
          ev.taskKey ? `task-${ev.taskKey}-${s.id}` : null,
          ev.type,
          'system',
          ev.actor,
          ev.role,
          s.dept,
          ev.desc,
          ev.prev,
          ev.next,
          ev.pol,
          hoursAfter(createdAt, ev.offset)
        );
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function isTaskOverdue(
  status: string,
  deadlineIso: string | null | undefined,
  nowMs = Date.now()
): { isOverdue: boolean; overdueHours: number } {
  if (!deadlineIso) return { isOverdue: false, overdueHours: 0 };
  if (status === 'completed' || status === 'rejected' || status === 'failed' || status === 'cancelled' || status === 'skipped') {
    return { isOverdue: false, overdueHours: 0 };
  }
  const deadlineMs = new Date(deadlineIso).getTime();
  if (Number.isNaN(deadlineMs) || nowMs <= deadlineMs) {
    return { isOverdue: false, overdueHours: 0 };
  }
  return {
    isOverdue: true,
    overdueHours: Number(((nowMs - deadlineMs) / 3600000).toFixed(1)),
  };
}

function detectWorkflowInconsistency(
  headerStatus: string,
  total: number,
  completed: number,
  awaiting: number,
  active: number,
  failed: number
): string | null {
  if (total === 0) {
    return 'No workflow stage records exist for this request yet.';
  }
  if (headerStatus === 'draft' || headerStatus === 'submitted' || headerStatus === 'on_hold') {
    if (completed === total && total > 0) {
      return `All ${total} stages are completed, but the overall workflow status is still "${headerStatus}".`;
    }
    return null;
  }
  if (headerStatus === 'completed' && completed < total) {
    return `Workflow status is marked Completed, but only ${completed} of ${total} stages are complete.`;
  }
  if (headerStatus !== 'rejected' && headerStatus !== 'failed' && failed > 0) {
    return `A workflow stage is marked Rejected/Failed while the overall workflow status reads "${headerStatus}".`;
  }
  if (headerStatus === 'awaiting_approval' && awaiting === 0) {
    return 'Overall workflow status reads Awaiting Approval, but no stage is currently awaiting an approval decision.';
  }
  if (headerStatus === 'active' && active === 0 && awaiting > 0) {
    return 'Overall workflow status reads In Progress, while the active gate is awaiting approval.';
  }
  if (completed === total && headerStatus !== 'completed') {
    return `All ${total} stages are completed, but the overall workflow status is still "${headerStatus}".`;
  }
  return null;
}

export function computeWorkflowProgress(tasks: WfTaskRow[]): WorkflowProgressSummary {
  const nowMs = Date.now();
  const totalStages = tasks.length;
  const completedStages = tasks.filter((t) => t.status === 'completed').length;
  const awaitingApprovalStages = tasks.filter((t) => t.status === 'awaiting_approval').length;
  const inProgressStages = tasks.filter((t) => t.status === 'active').length;
  const pendingStages = tasks.filter((t) => t.status === 'pending').length;
  const failedStages = tasks.filter((t) => t.status === 'rejected' || t.status === 'failed').length;
  const skippedStages = tasks.filter((t) => (t.status as string) === 'skipped').length;
  const overdueStages = tasks.filter(
    (t) =>
      (t.status === 'active' || t.status === 'awaiting_approval') &&
      isTaskOverdue(t.status, t.expectedCompletionAt || t.slaDeadline, nowMs).isOverdue
  ).length;
  const progressPercent = totalStages > 0 ? Math.round((completedStages / totalStages) * 100) : 0;

  return {
    totalStages,
    completedStages,
    awaitingApprovalStages,
    inProgressStages,
    pendingStages,
    failedStages,
    skippedStages,
    overdueStages,
    progressPercent,
  };
}

export function computeCurrentResponsibility(
  workflow: WfWorkflowRow,
  request: WfRequestRow,
  tasks: WfTaskRow[]
): WorkflowResponsibilitySummary {
  const ordered = [...tasks].sort((a, b) => a.order - b.order);
  const failedTask = ordered.find((t) => t.status === 'rejected' || t.status === 'failed');
  const activeOrWaiting = ordered.filter(
    (t) => t.status === 'awaiting_approval' || t.status === 'active'
  );
  const primary = failedTask || activeOrWaiting[0] || null;
  const nowMs = Date.now();

  if (workflow.status === 'completed' || (ordered.length > 0 && ordered.every((t) => t.status === 'completed'))) {
    const last = ordered[ordered.length - 1] || null;
    return {
      locationLabel: 'Completed — All stages closed',
      statusSummary: 'Every configured workflow stage has been completed and logged.',
      responsibleDepartmentId: request.departmentId,
      responsibleDepartmentName: request.departmentName,
      responsiblePerson: last?.assigneeName || request.requesterName,
      responsibleRole: last?.assignedRole || 'administrator',
      requiredAction: 'No pending action required.',
      waitingReason: 'Request lifecycle is complete and archived.',
      expectedCompletionAt: last?.actualCompletionAt || null,
      slaDeadline: workflow.slaDeadline,
      isOverdue: false,
      overdueHours: 0,
      nextStageTitle: null,
      nextStageDepartment: null,
      nextStageRole: null,
      parallelStages: [],
    };
  }

  if (failedTask) {
    const downstream = ordered.find(
      (t) => t.status === 'pending' && t.dependencies.includes(failedTask.key)
    );
    return {
      locationLabel: `Halted at Stage ${failedTask.order}: ${failedTask.title}`,
      statusSummary: `Workflow stopped because Stage ${failedTask.order} is ${failedTask.status}.`,
      responsibleDepartmentId: failedTask.departmentId,
      responsibleDepartmentName: failedTask.departmentName,
      responsiblePerson: failedTask.assigneeName,
      responsibleRole: failedTask.assignedRole,
      requiredAction: 'Review rejection reason and resolve policy or compliance blocker before resubmitting.',
      waitingReason: failedTask.executionResult || `Blocked by ${failedTask.status} status at ${failedTask.title}.`,
      expectedCompletionAt: null,
      slaDeadline: failedTask.slaDeadline || workflow.slaDeadline,
      isOverdue: false,
      overdueHours: 0,
      nextStageTitle: downstream?.title || null,
      nextStageDepartment: downstream?.departmentName || null,
      nextStageRole: downstream?.assignedRole || null,
      parallelStages: [],
    };
  }

  if (!primary) {
    const firstPending = ordered.find((t) => t.status === 'pending') || null;
    return {
      locationLabel: firstPending ? `Queued for Stage ${firstPending.order}: ${firstPending.title}` : 'Not started',
      statusSummary: 'No stage is currently active.',
      responsibleDepartmentId: firstPending?.departmentId || request.departmentId,
      responsibleDepartmentName: firstPending?.departmentName || request.departmentName,
      responsiblePerson: firstPending?.assigneeName || null,
      responsibleRole: firstPending?.assignedRole || null,
      requiredAction: firstPending ? `Initiate ${firstPending.title}` : 'No action configured.',
      waitingReason: 'Waiting for workflow dispatch.',
      expectedCompletionAt: firstPending?.expectedCompletionAt || null,
      slaDeadline: firstPending?.slaDeadline || workflow.slaDeadline,
      isOverdue: false,
      overdueHours: 0,
      nextStageTitle: firstPending?.title || null,
      nextStageDepartment: firstPending?.departmentName || null,
      nextStageRole: firstPending?.assignedRole || null,
      parallelStages: [],
    };
  }

  const overdueCheck = isTaskOverdue(
    primary.status,
    primary.expectedCompletionAt || primary.slaDeadline,
    nowMs
  );

  // Derive the real next downstream stage from actual task dependencies
  const activeKeys = new Set(activeOrWaiting.map((t) => t.key));
  const nextStage =
    ordered.find(
      (t) =>
        t.status === 'pending' &&
        t.dependencies.some((dep) => activeKeys.has(dep))
    ) ||
    ordered.find((t) => t.status === 'pending' && t.order > primary.order) ||
    null;

  const parallelStages =
    activeOrWaiting.length > 1
      ? activeOrWaiting.map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          departmentName: t.departmentName,
          assigneeName: t.assigneeName,
          assignedRole: t.assignedRole,
        }))
      : [];

  const requiredAction =
    primary.taskType === 'human_approval' && primary.status === 'awaiting_approval'
      ? `Authorised ${primary.assignedRole.replace(/_/g, ' ')} must approve, reject, or request clarification.`
      : primary.key === 'vendor_verification_quotes'
        ? 'Verify supplier compliance and finalize competitive vendor quotations.'
        : primary.key === 'generate_po'
          ? 'Generate purchase order for the selected verified vendor.'
          : primary.key === 'purchase_execution'
            ? 'Confirm fulfilment milestones, delivery inspection, and goods receipt.'
            : `Complete ${primary.title}.`;

  const waitingReason =
    parallelStages.length > 1
      ? `Running ${parallelStages.length} parallel stages (${parallelStages.map((p) => p.title).join(' & ')}) before unlocking ${nextStage ? nextStage.title : 'next stage'}.`
      : primary.status === 'awaiting_approval'
        ? `Awaiting human approval decision from ${primary.assigneeName} (${primary.assignedRole.replace(/_/g, ' ')}).`
        : `Department execution in progress with ${primary.assigneeName} (${primary.departmentName}).`;

  return {
    locationLabel:
      parallelStages.length > 1
        ? `Parallel: ${parallelStages.map((p) => p.title).join(' & ')}`
        : `Stage ${primary.order} of ${ordered.length}: ${primary.title}`,
    statusSummary:
      parallelStages.length > 1
        ? `${parallelStages.length} stages active simultaneously.`
        : primary.status === 'awaiting_approval'
          ? 'Paused pending human authorisation.'
          : 'Actively being executed.',
    responsibleDepartmentId: primary.departmentId,
    responsibleDepartmentName: primary.departmentName,
    responsiblePerson: primary.assigneeName,
    responsibleRole: primary.assignedRole,
    requiredAction,
    waitingReason,
    expectedCompletionAt: primary.expectedCompletionAt,
    slaDeadline: primary.slaDeadline || workflow.slaDeadline,
    isOverdue: overdueCheck.isOverdue,
    overdueHours: overdueCheck.overdueHours,
    nextStageTitle: nextStage?.title || null,
    nextStageDepartment: nextStage?.departmentName || null,
    nextStageRole: nextStage?.assignedRole || null,
    parallelStages,
  };
}

export function buildWorkflowDocuments(
  purchaseOrders: WfPurchaseOrderRow[],
  policyEvaluations: WfPolicyEvalRow[]
): WorkflowDocumentItem[] {
  const docs: WorkflowDocumentItem[] = [];

  for (const po of purchaseOrders) {
    docs.push({
      id: `doc-po-${po.id}`,
      documentType: 'purchase_order',
      code: po.poNumber,
      title: `Purchase Order — ${po.vendorName}`,
      subtitle: `${po.itemsSummary} · ${po.currency} ${po.totalAmount.toLocaleString('en-IN')}`,
      status: po.status,
      issuedAt: po.issuedAt,
      source: 'wf_purchase_orders',
    });
  }

  for (const pe of policyEvaluations) {
    docs.push({
      id: `doc-pol-${pe.id}`,
      documentType: 'policy_reference',
      code: `DOC-${pe.policyCode}`,
      title: `${pe.policyCode} — ${pe.policyTitle}`,
      subtitle: pe.evidence,
      status: pe.result,
      issuedAt: pe.createdAt,
      source: 'wf_policy_evaluations',
    });
  }

  return docs;
}

export function getRequestByIdForRole(requestId: string, role: UserRole, deptId: string, uid: string) {
  const db = ensureWorkflowDb();
  const row = db
    .prepare(
      `SELECT r.*, w.id AS workflow_id, w.workflow_number
       FROM wf_requests r
       LEFT JOIN wf_workflows w ON w.request_id = r.id
       WHERE r.id = ? OR r.request_number = ?
       LIMIT 1`
    )
    .get(requestId, requestId) as Record<string, unknown> | undefined;

  if (!row) return { status: 404 as const, request: null };

  const isGlobal = ['administrator', 'director', 'finance_manager', 'procurement_officer'].includes(role);
  if (!isGlobal && String(row.department_id) !== deptId && String(row.requester_uid) !== uid) {
    return { status: 403 as const, request: null };
  }

  return {
    status: 200 as const,
    request: {
      id: String(row.id),
      requestNumber: String(row.request_number),
      title: String(row.title),
      description: String(row.description),
      requestType: String(row.request_type),
      departmentId: String(row.department_id),
      departmentName: String(row.department_name),
      requesterUid: String(row.requester_uid),
      requesterName: String(row.requester_name),
      priority: String(row.priority),
      status: String(row.status),
      estimatedCost: Number(row.estimated_cost || 0),
      currency: String(row.currency || 'INR'),
      quantity: Number(row.quantity || 1),
      itemSpecs: String(row.item_specs || ''),
      requiredDate: row.required_date ? String(row.required_date) : null,
      workflowId: row.workflow_id ? String(row.workflow_id) : null,
      workflowNumber: row.workflow_number ? String(row.workflow_number) : null,
      slaDeadline: row.sla_deadline ? String(row.sla_deadline) : null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    },
  };
}

export function listWorkflowsForRole(
  role: UserRole,
  deptId: string,
  uid: string,
  filters?: WorkflowListFilters
): WfWorkflowRow[] {
  const db = ensureWorkflowDb();
  const isGlobal = ['administrator', 'director', 'finance_manager', 'procurement_officer'].includes(role);

  const whereClauses: string[] = [];
  const params: Array<string | number> = [];

  if (!isGlobal) {
    whereClauses.push('(w.department_id = ? OR w.owner_uid = ? OR r.requester_uid = ?)');
    params.push(deptId, uid, uid);
  }

  if (filters?.department && filters.department !== 'all') {
    whereClauses.push('w.department_id = ?');
    params.push(filters.department.toUpperCase());
  }

  if (filters?.status && filters.status !== 'all') {
    if (filters.status === 'rejected') {
      whereClauses.push("w.status IN ('rejected', 'failed')");
    } else if (filters.status === 'in_progress' || filters.status === 'active') {
      whereClauses.push("w.status IN ('active', 'in_progress')");
    } else if (filters.status === 'awaiting_approval') {
      whereClauses.push("w.status = 'awaiting_approval'");
    } else {
      whereClauses.push('w.status = ?');
      params.push(filters.status);
    }
  }

  if (filters?.priority && filters.priority !== 'all') {
    whereClauses.push('LOWER(r.priority) = ?');
    params.push(filters.priority.toLowerCase());
  }

  if (filters?.from) {
    whereClauses.push('r.created_at >= ?');
    params.push(filters.from);
  }

  if (filters?.to) {
    // Include entire end day when YYYY-MM-DD is provided
    const endValue = /^\d{4}-\d{2}-\d{2}$/.test(filters.to) ? `${filters.to}T23:59:59.999Z` : filters.to;
    whereClauses.push('r.created_at <= ?');
    params.push(endValue);
  }

  if (filters?.search && filters.search.trim()) {
    const pattern = `%${filters.search.trim().toLowerCase()}%`;
    whereClauses.push(
      '(LOWER(w.workflow_number) LIKE ? OR LOWER(w.request_number) LIKE ? OR LOWER(w.name) LIKE ? OR LOWER(r.requester_name) LIKE ? OR LOWER(r.department_name) LIKE ?)'
    );
    params.push(pattern, pattern, pattern, pattern, pattern);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  let orderSql = `ORDER BY CASE WHEN w.workflow_number = 'WF-2026-0005' THEN 0 ELSE 1 END, w.created_at DESC`;
  switch (filters?.sort) {
    case 'oldest':
      orderSql = 'ORDER BY r.created_at ASC';
      break;
    case 'updated':
      orderSql = 'ORDER BY w.updated_at DESC';
      break;
    case 'priority':
      orderSql = `ORDER BY CASE LOWER(r.priority) WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, w.updated_at DESC`;
      break;
    case 'amount_desc':
      orderSql = 'ORDER BY r.estimated_cost DESC';
      break;
    case 'progress_desc':
      orderSql = 'ORDER BY progress_ratio DESC, w.updated_at DESC';
      break;
    case 'newest':
      orderSql = 'ORDER BY r.created_at DESC';
      break;
    default:
      break;
  }

  const sql = `
    SELECT
      w.*,
      r.estimated_cost,
      r.currency,
      r.requester_uid,
      r.requester_name,
      r.priority,
      r.status AS request_status,
      COALESCE((SELECT COUNT(*) FROM wf_tasks t WHERE t.workflow_id = w.id), 0) AS total_tasks,
      COALESCE((SELECT COUNT(*) FROM wf_tasks t WHERE t.workflow_id = w.id AND t.status = 'completed'), 0) AS completed_tasks,
      COALESCE((SELECT COUNT(*) FROM wf_tasks t WHERE t.workflow_id = w.id AND t.status = 'awaiting_approval'), 0) AS awaiting_approval_tasks,
      COALESCE((SELECT COUNT(*) FROM wf_tasks t WHERE t.workflow_id = w.id AND t.status = 'active'), 0) AS in_progress_tasks,
      COALESCE((SELECT COUNT(*) FROM wf_tasks t WHERE t.workflow_id = w.id AND t.status = 'pending'), 0) AS pending_tasks,
      COALESCE((SELECT COUNT(*) FROM wf_tasks t WHERE t.workflow_id = w.id AND t.status IN ('rejected', 'failed')), 0) AS failed_tasks,
      CASE
        WHEN (SELECT COUNT(*) FROM wf_tasks t WHERE t.workflow_id = w.id) > 0
        THEN CAST((SELECT COUNT(*) FROM wf_tasks t WHERE t.workflow_id = w.id AND t.status = 'completed') AS REAL) / (SELECT COUNT(*) FROM wf_tasks t WHERE t.workflow_id = w.id)
        ELSE 0
      END AS progress_ratio,
      (SELECT t.department_id FROM wf_tasks t WHERE t.workflow_id = w.id AND t.status IN ('awaiting_approval', 'active', 'rejected', 'failed') ORDER BY t.stage_order ASC LIMIT 1) AS current_department_id,
      (SELECT t.assignee_name FROM wf_tasks t WHERE t.workflow_id = w.id AND t.status IN ('awaiting_approval', 'active', 'rejected', 'failed') ORDER BY t.stage_order ASC LIMIT 1) AS current_owner_name,
      (SELECT t.assigned_role FROM wf_tasks t WHERE t.workflow_id = w.id AND t.status IN ('awaiting_approval', 'active', 'rejected', 'failed') ORDER BY t.stage_order ASC LIMIT 1) AS current_owner_role
    FROM wf_workflows w
    INNER JOIN wf_requests r ON r.id = w.request_id
    ${whereSql}
    ${orderSql}
  `;

  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  const nowIso = Date.now();

  const activeTasksStmt = db.prepare(
    "SELECT expected_completion_at, sla_deadline, status FROM wf_tasks WHERE workflow_id = ? AND status IN ('active', 'awaiting_approval')"
  );

  const deptMap = getDeptNameMap(db);
  return rows.map((row) => {
    const id = String(row.id);
    const total = Number(row.total_tasks || 0);
    const done = Number(row.completed_tasks || 0);
    const awaiting = Number(row.awaiting_approval_tasks || 0);
    const active = Number(row.in_progress_tasks || 0);
    const pending = Number(row.pending_tasks || 0);
    const failed = Number(row.failed_tasks || 0);
    const currentDeptId = row.current_department_id ? String(row.current_department_id) : null;

    const liveTasks = activeTasksStmt.all(id) as Array<{
      expected_completion_at: string | null;
      sla_deadline: string | null;
      status: string;
    }>;
    const overdueCount = liveTasks.filter((t) =>
      isTaskOverdue(t.status, t.expected_completion_at || t.sla_deadline, nowIso).isOverdue
    ).length;

    const status = String(row.status);
    return {
      id,
      workflowNumber: String(row.workflow_number),
      requestId: String(row.request_id),
      requestNumber: String(row.request_number),
      name: String(row.name),
      departmentId: String(row.department_id),
      departmentName: deptMap[String(row.department_id)] || String(row.department_id),
      ownerUid: String(row.owner_uid),
      status,
      currentStage: String(row.current_stage),
      requestStatus: String(row.request_status || status),
      requesterUid: String(row.requester_uid),
      requesterName: String(row.requester_name),
      priority: String(row.priority || 'medium'),
      currentDepartmentId: currentDeptId,
      currentDepartmentName: currentDeptId ? deptMap[currentDeptId] || currentDeptId : null,
      currentOwnerName: row.current_owner_name ? String(row.current_owner_name) : null,
      currentOwnerRole: row.current_owner_role ? String(row.current_owner_role) : null,
      estimatedCost: Number(row.estimated_cost || 0),
      currency: String(row.currency || 'INR'),
      totalTasks: total,
      completedTasks: done,
      awaitingApprovalTasks: awaiting,
      inProgressTasks: active,
      pendingTasks: pending,
      failedTasks: failed,
      overdueTasks: overdueCount,
      progressPercent: total > 0 ? Math.round((done / total) * 100) : 0,
      inconsistencyWarning: detectWorkflowInconsistency(status, total, done, awaiting, active, failed),
      slaDeadline: row.sla_deadline ? String(row.sla_deadline) : null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  });
}

export function getWorkflowDetailById(workflowId: string) {
  const db = ensureWorkflowDb();
  const wfRow = db
    .prepare(
      `SELECT w.*, r.estimated_cost, r.currency, r.requester_uid, r.requester_name, r.priority, r.status AS request_status
       FROM wf_workflows w
       INNER JOIN wf_requests r ON r.id = w.request_id
       WHERE w.id = ? LIMIT 1`
    )
    .get(workflowId) as Record<string, unknown> | undefined;

  if (!wfRow) return null;

  const requestRow = db
    .prepare('SELECT * FROM wf_requests WHERE id = ? LIMIT 1')
    .get(String(wfRow.request_id)) as Record<string, unknown>;

  const taskRows = db
    .prepare('SELECT * FROM wf_tasks WHERE workflow_id = ? ORDER BY stage_order ASC')
    .all(workflowId) as Array<Record<string, unknown>>;

  const deptMap = getDeptNameMap(db);
  const tasks: WfTaskRow[] = taskRows.map((t) => ({
    id: String(t.id),
    workflowId: String(t.workflow_id),
    requestId: String(t.request_id),
    key: String(t.task_key),
    title: String(t.title),
    description: String(t.description),
    taskType: String(t.task_type) as WfTaskRow['taskType'],
    departmentId: String(t.department_id),
    departmentName: deptMap[String(t.department_id)] || String(t.department_id),
    assignedRole: String(t.assigned_role) as UserRole,
    assigneeUid: t.assignee_uid ? String(t.assignee_uid) : null,
    assigneeName: String(t.assignee_name),
    dependencies: JSON.parse(String(t.dependencies_json || '[]')) as string[],
    status: String(t.status) as WfTaskRow['status'],
    expectedHours: Number(t.expected_hours || 0),
    actualHours: t.actual_hours !== null && t.actual_hours !== undefined ? Number(t.actual_hours) : null,
    startedAt: t.started_at ? String(t.started_at) : null,
    expectedCompletionAt: t.expected_completion_at ? String(t.expected_completion_at) : null,
    actualCompletionAt: t.actual_completion_at ? String(t.actual_completion_at) : null,
    slaDeadline: t.sla_deadline ? String(t.sla_deadline) : null,
    policyRefs: JSON.parse(String(t.policy_refs_json || '[]')) as string[],
    executionResult: t.execution_result ? String(t.execution_result) : null,
    order: Number(t.stage_order),
    posX: Number(t.pos_x),
    posY: Number(t.pos_y),
    createdAt: String(t.created_at),
    updatedAt: String(t.updated_at),
  }));

  const progress = computeWorkflowProgress(tasks);
  const activeTask =
    tasks.find((t) => t.status === 'rejected' || t.status === 'failed') ||
    tasks.find((t) => t.status === 'awaiting_approval' || t.status === 'active') ||
    null;

  const wfStatus = String(wfRow.status);
  const workflow: WfWorkflowRow = {
    id: String(wfRow.id),
    workflowNumber: String(wfRow.workflow_number),
    requestId: String(wfRow.request_id),
    requestNumber: String(wfRow.request_number),
    name: String(wfRow.name),
    departmentId: String(wfRow.department_id),
    departmentName: deptMap[String(wfRow.department_id)] || String(wfRow.department_id),
    ownerUid: String(wfRow.owner_uid),
    status: wfStatus,
    currentStage: String(wfRow.current_stage),
    requestStatus: String(wfRow.request_status || wfStatus),
    requesterUid: String(wfRow.requester_uid),
    requesterName: String(wfRow.requester_name),
    priority: String(wfRow.priority || 'medium'),
    currentDepartmentId: activeTask?.departmentId || null,
    currentDepartmentName: activeTask?.departmentName || null,
    currentOwnerName: activeTask?.assigneeName || null,
    currentOwnerRole: activeTask?.assignedRole || null,
    estimatedCost: Number(wfRow.estimated_cost || 0),
    currency: String(wfRow.currency || 'INR'),
    totalTasks: progress.totalStages,
    completedTasks: progress.completedStages,
    awaitingApprovalTasks: progress.awaitingApprovalStages,
    inProgressTasks: progress.inProgressStages,
    pendingTasks: progress.pendingStages,
    failedTasks: progress.failedStages,
    overdueTasks: progress.overdueStages,
    progressPercent: progress.progressPercent,
    inconsistencyWarning: detectWorkflowInconsistency(
      wfStatus,
      progress.totalStages,
      progress.completedStages,
      progress.awaitingApprovalStages,
      progress.inProgressStages,
      progress.failedStages
    ),
    slaDeadline: wfRow.sla_deadline ? String(wfRow.sla_deadline) : null,
    createdAt: String(wfRow.created_at),
    updatedAt: String(wfRow.updated_at),
  };

  const request: WfRequestRow = {
    id: String(requestRow.id),
    requestNumber: String(requestRow.request_number),
    title: String(requestRow.title),
    description: String(requestRow.description),
    requestType: String(requestRow.request_type),
    departmentId: String(requestRow.department_id),
    departmentName: String(requestRow.department_name),
    requesterUid: String(requestRow.requester_uid),
    requesterName: String(requestRow.requester_name),
    priority: String(requestRow.priority),
    status: String(requestRow.status),
    estimatedCost: Number(requestRow.estimated_cost || 0),
    currency: String(requestRow.currency || 'INR'),
    quantity: Number(requestRow.quantity || 1),
    itemSpecs: String(requestRow.item_specs || ''),
    requiredDate: requestRow.required_date ? String(requestRow.required_date) : null,
    slaDeadline: requestRow.sla_deadline ? String(requestRow.sla_deadline) : null,
    createdAt: String(requestRow.created_at),
    updatedAt: String(requestRow.updated_at),
  };

  const approvals = (
    db.prepare('SELECT * FROM wf_approvals WHERE workflow_id = ? ORDER BY stage_order ASC').all(workflowId) as Array<Record<string, unknown>>
  ).map((a): WfApprovalRow => ({
    id: String(a.id),
    workflowId: String(a.workflow_id),
    taskId: String(a.task_id),
    requestId: String(a.request_id),
    requiredRole: String(a.required_role) as UserRole,
    stageName: String(a.stage_name),
    stageOrder: Number(a.stage_order),
    status: String(a.status) as WfApprovalRow['status'],
    approverUid: a.approver_uid ? String(a.approver_uid) : null,
    approverName: a.approver_name ? String(a.approver_name) : null,
    approverRole: a.approver_role ? String(a.approver_role) : null,
    decisionComment: a.decision_comment ? String(a.decision_comment) : null,
    decidedAt: a.decided_at ? String(a.decided_at) : null,
    createdAt: String(a.created_at),
    updatedAt: String(a.updated_at),
  }));

  const approvalHistory = (
    db.prepare('SELECT * FROM wf_approval_history WHERE workflow_id = ? ORDER BY created_at ASC').all(workflowId) as Array<Record<string, unknown>>
  ).map((h): WfApprovalHistoryRow => ({
    id: String(h.id),
    approvalId: String(h.approval_id),
    taskId: String(h.task_id),
    workflowId: String(h.workflow_id),
    actorUid: String(h.actor_uid),
    actorName: String(h.actor_name),
    actorRole: String(h.actor_role),
    action: String(h.action),
    comment: h.comment ? String(h.comment) : null,
    previousStatus: h.previous_status ? String(h.previous_status) : null,
    newStatus: String(h.new_status),
    createdAt: String(h.created_at),
  }));

  const policyEvaluations = (
    db.prepare('SELECT * FROM wf_policy_evaluations WHERE request_id = ? ORDER BY policy_code ASC').all(request.id) as Array<Record<string, unknown>>
  ).map((p): WfPolicyEvalRow => ({
    id: String(p.id),
    requestId: String(p.request_id),
    policyId: String(p.policy_id),
    policyCode: String(p.policy_code),
    policyTitle: String(p.policy_title),
    result: String(p.result) as WfPolicyEvalRow['result'],
    reason: String(p.reason),
    evidence: String(p.evidence),
    evaluatedBy: String(p.evaluated_by),
    evaluatedByUid: String(p.evaluated_by_uid),
    createdAt: String(p.created_at),
  }));

  const quotations = (
    db.prepare('SELECT * FROM wf_quotations WHERE request_id = ? ORDER BY amount ASC').all(request.id) as Array<Record<string, unknown>>
  ).map((q): WfQuotationRow => ({
    id: String(q.id),
    requestId: String(q.request_id),
    vendorId: String(q.vendor_id),
    vendorCode: String(q.vendor_code),
    vendorName: String(q.vendor_name),
    vendorVerificationStatus: String(q.vendor_verification_status) as WfQuotationRow['vendorVerificationStatus'],
    vendorRating: Number(q.vendor_rating || 0),
    itemSummary: String(q.item_summary),
    amount: Number(q.amount),
    currency: String(q.currency || 'INR'),
    deliveryDays: Number(q.delivery_days || 0),
    warrantyMonths: Number(q.warranty_months || 0),
    selected: Number(q.selected) === 1,
    status: String(q.status) as WfQuotationRow['status'],
    submittedAt: String(q.submitted_at),
  }));

  const purchaseOrders = (
    db.prepare('SELECT * FROM wf_purchase_orders WHERE workflow_id = ? ORDER BY issued_at DESC').all(workflowId) as Array<Record<string, unknown>>
  ).map((po): WfPurchaseOrderRow => ({
    id: String(po.id),
    poNumber: String(po.po_number),
    requestId: String(po.request_id),
    workflowId: String(po.workflow_id),
    vendorId: String(po.vendor_id),
    vendorName: String(po.vendor_name),
    totalAmount: Number(po.total_amount),
    currency: String(po.currency || 'INR'),
    itemsSummary: String(po.items_summary),
    approvedBySummary: String(po.approved_by_summary),
    status: String(po.status) as WfPurchaseOrderRow['status'],
    issuedByUid: String(po.issued_by_uid),
    issuedAt: String(po.issued_at),
  }));

  const timeline = (
    db.prepare('SELECT * FROM wf_execution_logs WHERE workflow_id = ? ORDER BY created_at DESC').all(workflowId) as Array<Record<string, unknown>>
  ).map((l): WfTimelineLogRow => ({
    id: String(l.id),
    requestId: String(l.request_id),
    workflowId: String(l.workflow_id),
    taskId: l.task_id ? String(l.task_id) : null,
    eventType: String(l.event_type),
    actorUid: String(l.actor_uid),
    actorName: String(l.actor_name),
    actorRole: String(l.actor_role),
    departmentId: l.department_id ? String(l.department_id) : null,
    description: String(l.description),
    previousState: l.previous_state ? String(l.previous_state) : null,
    newState: l.new_state ? String(l.new_state) : null,
    policyRef: l.policy_ref ? String(l.policy_ref) : null,
    createdAt: String(l.created_at),
  }));

  const responsibility = computeCurrentResponsibility(workflow, request, tasks);
  const documents = buildWorkflowDocuments(purchaseOrders, policyEvaluations);

  return {
    workflow,
    request,
    tasks,
    approvals,
    approvalHistory,
    policyEvaluations,
    quotations,
    purchaseOrders,
    timeline,
    progress,
    responsibility,
    documents,
  };
}

export function recalcWorkflowHeader(workflowId: string) {
  const db = ensureWorkflowDb();
  const tasks = db
    .prepare('SELECT title, status, stage_order FROM wf_tasks WHERE workflow_id = ? ORDER BY stage_order ASC')
    .all(workflowId) as Array<{ title: string; status: string; stage_order: number }>;

  const total = tasks.length;
  const completed = tasks.filter((t) => t.status === 'completed').length;
  const failed = tasks.find((t) => t.status === 'rejected' || t.status === 'failed');
  const waiting = tasks.filter((t) => t.status === 'awaiting_approval');
  const active = tasks.filter((t) => t.status === 'active');

  let status = 'active';
  let currentStage = 'In Progress';

  if (failed) {
    status = 'rejected';
    currentStage = `Rejected — ${failed.title}`;
  } else if (total > 0 && completed === total) {
    status = 'completed';
    currentStage = 'Workflow Completion';
  } else if (waiting.length > 0 && active.length > 0) {
    status = 'awaiting_approval';
    currentStage = [...waiting, ...active].map((t) => t.title).join(' & ');
  } else if (waiting.length > 0) {
    status = 'awaiting_approval';
    currentStage = waiting[0].title;
  } else if (active.length > 0) {
    status = 'active';
    currentStage = active[0].title;
  } else {
    status = 'pending';
    currentStage = tasks.find((t) => t.status !== 'completed')?.title || 'Pending';
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE wf_workflows SET status = ?, current_stage = ?, updated_at = ? WHERE id = ?').run(
    status,
    currentStage,
    now,
    workflowId
  );
  const wf = db.prepare('SELECT request_id FROM wf_workflows WHERE id = ?').get(workflowId) as { request_id: string } | undefined;
  if (wf) {
    db.prepare('UPDATE wf_requests SET status = ?, updated_at = ? WHERE id = ?').run(
      status === 'active' ? 'in_progress' : status,
      now,
      wf.request_id
    );
  }
}

export function unlockReadyDownstreamTasks(workflowId: string, actorUid: string, actorName: string, actorRole: string) {
  const db = ensureWorkflowDb();
  const rows = db
    .prepare('SELECT * FROM wf_tasks WHERE workflow_id = ? ORDER BY stage_order ASC')
    .all(workflowId) as Array<Record<string, unknown>>;

  const statusByKey = new Map(rows.map((r) => [String(r.task_key), String(r.status)]));
  const now = new Date().toISOString();

  for (const r of rows) {
    if (String(r.status) !== 'pending') continue;
    const deps = JSON.parse(String(r.dependencies_json || '[]')) as string[];
    const allDone = deps.every((d) => statusByKey.get(d) === 'completed');
    if (!allDone) continue;

    const taskId = String(r.id);
    const isApproval = String(r.task_type) === 'human_approval';
    const nextStatus = isApproval ? 'awaiting_approval' : 'active';
    const expectedDone = hoursAfter(now, Number(r.expected_hours || 4));

    db.prepare(
      'UPDATE wf_tasks SET status = ?, started_at = ?, expected_completion_at = ?, updated_at = ? WHERE id = ?'
    ).run(nextStatus, now, expectedDone, now, taskId);

    if (isApproval) {
      db.prepare("UPDATE wf_approvals SET status = 'pending', updated_at = ? WHERE task_id = ? AND status = 'locked'").run(
        now,
        taskId
      );
      const apr = db.prepare('SELECT id FROM wf_approvals WHERE task_id = ? LIMIT 1').get(taskId) as { id: string } | undefined;
      if (apr) {
        db.prepare(`
          INSERT INTO wf_approval_history (id, approval_id, task_id, workflow_id, actor_uid, actor_name, actor_role, action, comment, previous_status, new_status, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'awaiting_decision', ?, 'locked', 'pending', ?)
        `).run(
          crypto.randomUUID(),
          apr.id,
          taskId,
          workflowId,
          actorUid,
          actorName,
          actorRole,
          `Upstream dependencies completed. Unlocked for ${String(r.assigned_role).replace(/_/g, ' ')} review.`,
          now
        );
      }
    }

    db.prepare(`
      INSERT INTO wf_execution_logs (id, request_id, workflow_id, task_id, event_type, actor_uid, actor_name, actor_role, department_id, description, previous_state, new_state, policy_ref, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      String(r.request_id),
      workflowId,
      taskId,
      isApproval ? 'APPROVAL_REQUESTED' : 'TASK_UNLOCKED',
      actorUid,
      actorName,
      actorRole,
      String(r.department_id),
      `${String(r.title)} unlocked — all required dependencies satisfied.`,
      nextStatus,
      (JSON.parse(String(r.policy_refs_json || '[]')) as string[]).join(', ') || null,
      now
    );
  }
}
