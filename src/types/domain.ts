export type UserRole =
  | 'employee'
  | 'department_manager'
  | 'finance_manager'
  | 'procurement_officer'
  | 'director'
  | 'administrator';

export type RequestType =
  | 'procurement'
  | 'it_access'
  | 'software_license'
  | 'travel'
  | 'hiring'
  | 'facilities'
  | 'vendor_onboarding'
  | 'other';

export type PriorityLevel = 'low' | 'medium' | 'high' | 'critical';

export type RequestStatus =
  | 'draft'
  | 'submitted'
  | 'in_review'
  | 'awaiting_approval'
  | 'in_progress'
  | 'completed'
  | 'rejected'
  | 'blocked'
  | 'escalated'
  | 'clarification_needed';

export type WorkflowStatus =
  | 'pending'
  | 'active'
  | 'awaiting_approval'
  | 'completed'
  | 'blocked'
  | 'rejected'
  | 'escalated';

export type TaskStatus =
  | 'pending'
  | 'active'
  | 'awaiting_approval'
  | 'completed'
  | 'blocked'
  | 'rejected'
  | 'escalated';

export type ApprovalStatus =
  | 'locked'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'clarification_requested';

export type PolicyRuleType =
  | 'budget_threshold'
  | 'vendor_verification'
  | 'budget_check'
  | 'po_approval_gate'
  | 'sla_escalation'
  | 'custom';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  departmentId: string;
  departmentName?: string;
  phone?: string | null;
  title?: string;
  active: boolean;
  isDemo?: boolean;
  authProvider?: 'local' | 'google' | 'demo';
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthAuditLog {
  id: string;
  actorUserId: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  targetUserId: string | null;
  targetEmail: string | null;
  action: string;
  details: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface UserInvitation {
  id: string;
  email: string;
  fullName: string;
  departmentId: string;
  departmentName?: string;
  role: UserRole;
  invitedBy?: string;
  status: string;
  expiresAt: string;
  acceptedAt?: string | null;
  createdAt: string;
}

export interface UserDirectoryEntry {
  uid: string;
  displayName: string;
  role: UserRole;
  departmentId: string;
  title?: string;
  active: boolean;
  isDemo?: boolean;
  updatedAt: string;
}

export interface OrgSettings {
  orgName: string;
  tagline?: string;
  currency: 'INR' | 'USD' | 'EUR' | 'GBP';
  slaDefaultHours: number;
  demoSeeded: boolean;
  autoEscalate?: boolean;
  requireVendorVerification?: boolean;
  updatedAt: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  headName?: string;
  headUid?: string;
  allocatedBudget: number;
  reservedBudget: number;
  spentBudget: number;
  slaHours: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Policy {
  id: string;
  code: string;
  title: string;
  category: string;
  description: string;
  excerpt?: string;
  ruleType: PolicyRuleType;
  thresholdMin?: number | null;
  thresholdMax?: number | null;
  requiredRoles?: UserRole[];
  version: number;
  active: boolean;
  documentName?: string;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface PolicyVersion {
  id: string;
  policyId: string;
  code: string;
  version: number;
  title: string;
  description: string;
  changedByUid: string;
  changedByName?: string;
  createdAt: string;
}

export interface PolicyEvaluation {
  id: string;
  requestId: string;
  policyId?: string;
  policyCode: string;
  policyTitle?: string;
  result: 'pass' | 'fail' | 'warning' | 'info';
  reason: string;
  evidence?: string;
  evaluatedBy: string;
  evaluatedByUid: string;
  createdAt: string;
}

export interface Vendor {
  id: string;
  code: string;
  name: string;
  category: string;
  contactName?: string;
  contactEmail?: string;
  phone?: string;
  verificationStatus: 'verified' | 'pending' | 'rejected';
  registrationStatus: 'registered' | 'unregistered';
  active: boolean;
  rating: number;
  totalOrders?: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VendorQuotation {
  id: string;
  vendorId: string;
  vendorName: string;
  requestId: string;
  itemSummary?: string;
  amount: number;
  currency?: string;
  deliveryDays: number;
  selected: boolean;
  status: 'received' | 'shortlisted' | 'selected' | 'rejected';
  createdAt: string;
}

export interface BusinessRequest {
  id: string;
  requestNumber: string;
  title: string;
  description?: string;
  rawText?: string;
  requestType: RequestType;
  departmentId: string;
  departmentName?: string;
  requesterUid: string;
  requesterName: string;
  priority: PriorityLevel;
  status: RequestStatus;
  estimatedCost: number;
  currency: string;
  quantity?: number;
  itemSpecs?: string;
  requiredDate?: string;
  justification?: string;
  preferredVendorId?: string;
  missingInfo?: string[];
  aiExtracted?: boolean;
  workflowId?: string;
  slaDeadline?: string;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Workflow {
  id: string;
  workflowNumber: string;
  requestId: string;
  requestNumber?: string;
  name: string;
  departmentId: string;
  ownerUid: string;
  status: WorkflowStatus;
  currentStage?: string;
  totalTasks: number;
  completedTasks: number;
  slaDeadline?: string;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowTask {
  id: string;
  workflowId: string;
  requestId: string;
  key: string;
  title: string;
  description?: string;
  taskType: 'automated' | 'human_approval' | 'department_task';
  departmentId: string;
  assignedRole: UserRole;
  assigneeUid?: string;
  assigneeName?: string;
  dependencies?: string[];
  status: TaskStatus;
  expectedHours: number;
  actualHours?: number;
  slaDeadline?: string;
  policyRefs?: string[];
  executionResult?: string;
  order: number;
  posX?: number;
  posY?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Approval {
  id: string;
  workflowId: string;
  taskId: string;
  requestId: string;
  requestNumber?: string;
  requestTitle?: string;
  departmentId?: string;
  requesterUid?: string;
  estimatedCost?: number;
  currency?: string;
  requiredRole: UserRole;
  stageName: string;
  stageOrder?: number;
  status: ApprovalStatus;
  policyRefs?: string[];
  approverUid?: string;
  approverName?: string;
  decisionComment?: string;
  previousState?: string;
  newState?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  requestId: string;
  workflowId: string;
  vendorId: string;
  vendorName: string;
  departmentId?: string;
  totalAmount: number;
  currency?: string;
  itemsSummary?: string;
  approvedBySummary?: string;
  idempotencyKey: string;
  status: 'issued' | 'fulfilled' | 'cancelled';
  issuedByUid: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  recipientUid: string;
  recipientRole?: string;
  title: string;
  message: string;
  type: 'info' | 'approval' | 'warning' | 'success' | 'error';
  requestId?: string;
  workflowId?: string;
  read: boolean;
  createdAt: string;
}

export interface ExecutionLog {
  id: string;
  requestId?: string;
  workflowId?: string;
  taskId?: string;
  eventType: string;
  actorUid: string;
  actorName: string;
  actorRole?: string;
  departmentId?: string;
  description: string;
  previousState?: string;
  newState?: string;
  policyRef?: string;
  createdAt: string;
}

export interface Bottleneck {
  id: string;
  workflowId?: string;
  requestId?: string;
  taskId?: string;
  taskTitle: string;
  departmentId: string;
  expectedHours: number;
  actualHours: number;
  delayHours: number;
  severity: 'low' | 'medium' | 'high' | 'critical';
  explanation: string;
  status: 'open' | 'investigating' | 'resolved';
  createdAt: string;
}

export interface Recommendation {
  id: string;
  bottleneckId?: string;
  departmentId?: string;
  title: string;
  evidence: string;
  recommendation: string;
  impactEstimate?: string;
  source: 'rule_engine' | 'ai_analysis';
  status: 'open' | 'acknowledged' | 'implemented';
  createdAt: string;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  requestType: string;
  departmentId?: string;
  description?: string;
  stagesCount: number;
  slaHours: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExtractedRequestDraft {
  title: string;
  requestType: RequestType;
  description: string;
  departmentCode: string;
  itemsSummary: string;
  quantity: number | null;
  specifications: string;
  estimatedCost: number | null;
  currency: string;
  priority: PriorityLevel;
  requiredDate: string | null;
  justification: string;
  missingInformation: string[];
  clarificationQuestions: string[];
  confidenceNote: string;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  employee: 'Employee',
  department_manager: 'Department Manager',
  finance_manager: 'Finance Manager',
  procurement_officer: 'Procurement Officer',
  director: 'Director',
  administrator: 'Administrator',
};

export const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  in_review: 'In Review',
  awaiting_approval: 'Awaiting Approval',
  in_progress: 'In Progress',
  active: 'Active',
  pending: 'Pending',
  locked: 'Locked',
  completed: 'Completed',
  approved: 'Approved',
  rejected: 'Rejected',
  blocked: 'Blocked',
  escalated: 'Escalated',
  clarification_needed: 'Clarification Needed',
  clarification_requested: 'Clarification Requested',
};

export const CURRENCY_SYMBOL: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

export function formatCurrency(amount: number, currency = 'INR'): string {
  const sym = CURRENCY_SYMBOL[currency] || '₹';
  try {
    if (currency === 'INR') {
      return `${sym}${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(amount))}`;
    }
    return `${sym}${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(amount))}`;
  } catch {
    return `${sym}${Math.round(amount)}`;
  }
}
