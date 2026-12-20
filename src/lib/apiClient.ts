import axios, { AxiosError } from 'axios';
import type {
  AuthAuditLog,
  ExtractedRequestDraft,
  UserInvitation,
  UserRole,
} from '../types/domain.ts';

// Strictly in-memory token store — NEVER persisted to localStorage or sessionStorage.
let inMemoryToken: string | null = null;
let onUnauthorizedHandler: ((code?: string) => void) | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setUnauthorizedHandler(fn: ((code?: string) => void) | null) {
  onUnauthorizedHandler = fn;
}

export const api = axios.create({
  baseURL: '/api',
  timeout: 45000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'X-Requested-With': 'FlowPilot',
  },
});

api.interceptors.request.use((config) => {
  if (inMemoryToken) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  config.headers = config.headers ?? {};
  config.headers['X-Requested-With'] = 'FlowPilot';
  return config;
});

api.interceptors.response.use(
  (resp) => resp,
  (err: AxiosError<{ error?: string; code?: string }>) => {
    const status = err.response?.status;
    const code = err.response?.data?.code;
    const url = err.config?.url || '';
    if (
      status === 401 &&
      !url.includes('/auth/login') &&
      !url.includes('/auth/register') &&
      !url.includes('/auth/me')
    ) {
      onUnauthorizedHandler?.(code);
    }
    return Promise.reject(err);
  }
);

export function getApiErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (axios.isAxiosError<{ error?: string }>(err)) {
    return err.response?.data?.error || err.message || fallback;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}

// ── Backend Auth API Types & Helpers ──────────────────────────────────────────
export interface BackendUser {
  id: string;
  email: string;
  fullName: string;
  departmentId: string;
  departmentName: string;
  phone: string | null;
  title: string | null;
  role: UserRole;
  isActive: boolean;
  isDemo: boolean;
  authProvider: 'local' | 'google' | 'demo';
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSessionResponse {
  user: BackendUser;
  token: string;
  expiresAt: string;
  isDemoSession: boolean;
  simulationNotice?: string;
}

export async function listDepartmentsPublic() {
  const { data } = await api.get('/departments-public');
  return data.departments as Array<{ id: string; code: string; name: string }>;
}

export async function registerUserApi(payload: {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  departmentId: string;
  phone?: string;
  acceptTerms: boolean;
}): Promise<AuthSessionResponse> {
  const { data } = await api.post('/auth/register', payload);
  return data as AuthSessionResponse;
}

export async function loginUserApi(payload: {
  email: string;
  password: string;
  rememberMe: boolean;
}): Promise<AuthSessionResponse> {
  const { data } = await api.post('/auth/login', payload);
  return data as AuthSessionResponse;
}

export async function syncGoogleUserApi(idToken: string): Promise<AuthSessionResponse> {
  const { data } = await api.post('/auth/google-sync', { idToken });
  return data as AuthSessionResponse;
}

export async function startDemoSessionApi(role: UserRole): Promise<AuthSessionResponse> {
  const { data } = await api.post('/auth/demo-session', { role });
  return data as AuthSessionResponse;
}

export async function logoutUserApi() {
  await api.post('/auth/logout');
}

export async function fetchMeApi(): Promise<{ user: BackendUser; isDemoSession: boolean; expiresAt: string }> {
  const { data } = await api.get('/auth/me');
  return data as { user: BackendUser; isDemoSession: boolean; expiresAt: string };
}

export async function forgotPasswordApi(email: string): Promise<{
  ok: boolean;
  message: string;
  resetPreviewUrl?: string;
  expiresAt?: string;
  emailDeliveryMode?: string;
}> {
  const { data } = await api.post('/auth/forgot-password', { email });
  return data;
}

export async function resetPasswordApi(payload: {
  token: string;
  password: string;
  confirmPassword: string;
}): Promise<{ ok: boolean; message: string }> {
  const { data } = await api.post('/auth/reset-password', payload);
  return data;
}

export async function updateProfileApi(payload: {
  fullName: string;
  phone?: string;
  title?: string;
}): Promise<BackendUser> {
  const { data } = await api.put('/auth/profile', payload);
  return data.user as BackendUser;
}

export async function changePasswordApi(payload: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ ok: boolean; message: string }> {
  const { data } = await api.post('/auth/change-password', payload);
  return data;
}

// ── Admin User Management API ─────────────────────────────────────────────────
export async function listUsersApi(params?: {
  search?: string;
  role?: string;
  department?: string;
  includeDemo?: boolean;
}): Promise<BackendUser[]> {
  const { data } = await api.get('/users', { params });
  return data.users as BackendUser[];
}

export async function getUserDetailApi(userId: string): Promise<{ user: BackendUser; history: AuthAuditLog[] }> {
  const { data } = await api.get(`/users/${encodeURIComponent(userId)}`);
  return data;
}

export async function updateUserApi(
  userId: string,
  payload: { fullName?: string; departmentId?: string; title?: string; phone?: string }
): Promise<BackendUser> {
  const { data } = await api.put(`/users/${encodeURIComponent(userId)}`, payload);
  return data.user as BackendUser;
}

export async function updateUserRoleApi(userId: string, role: UserRole): Promise<BackendUser> {
  const { data } = await api.patch(`/users/${encodeURIComponent(userId)}/role`, { role });
  return data.user as BackendUser;
}

export async function updateUserStatusApi(userId: string, isActive: boolean): Promise<BackendUser> {
  const { data } = await api.patch(`/users/${encodeURIComponent(userId)}/status`, { isActive });
  return data.user as BackendUser;
}

export async function listAuthAuditLogsApi(limit = 100): Promise<AuthAuditLog[]> {
  const { data } = await api.get('/users/audit-logs', { params: { limit } });
  return data.logs as AuthAuditLog[];
}

export async function listInvitationsApi(): Promise<UserInvitation[]> {
  const { data } = await api.get('/users/invitations');
  return data.invitations as UserInvitation[];
}

export async function createInvitationApi(payload: {
  email: string;
  fullName: string;
  departmentId: string;
  role: UserRole;
}): Promise<{ invitation: UserInvitation; notice: string }> {
  const { data } = await api.post('/users/invitations', payload);
  return data;
}

// ── Backend Workflow Centre API ───────────────────────────────────────────────
export interface ApiWorkflowSummary {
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

export interface ApiWorkflowProgress {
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

export interface ApiWorkflowResponsibility {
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

export interface ApiWorkflowDocument {
  id: string;
  documentType: 'purchase_order' | 'policy_reference' | 'attachment';
  code: string;
  title: string;
  subtitle: string;
  status: string;
  issuedAt: string | null;
  source: string;
}

export interface ApiWorkflowTask {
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
  status: 'pending' | 'active' | 'awaiting_approval' | 'completed' | 'rejected' | 'failed' | 'skipped' | 'cancelled';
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

export interface ApiWorkflowApproval {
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

export interface ApiWorkflowApprovalHistory {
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

export interface ApiWorkflowPolicyEval {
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

export interface ApiWorkflowQuotation {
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

export interface ApiWorkflowPurchaseOrder {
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

export interface ApiWorkflowTimelineEvent {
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

export interface ApiWorkflowDetail {
  workflow: ApiWorkflowSummary;
  request: {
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
  };
  tasks: ApiWorkflowTask[];
  approvals: ApiWorkflowApproval[];
  approvalHistory: ApiWorkflowApprovalHistory[];
  policyEvaluations: ApiWorkflowPolicyEval[];
  quotations: ApiWorkflowQuotation[];
  purchaseOrders: ApiWorkflowPurchaseOrder[];
  timeline: ApiWorkflowTimelineEvent[];
  progress: ApiWorkflowProgress;
  responsibility: ApiWorkflowResponsibility;
  documents: ApiWorkflowDocument[];
  viewerRole?: UserRole;
  isDemoSession?: boolean;
}

export interface ApiWorkflowListParams {
  search?: string;
  department?: string;
  status?: string;
  priority?: string;
  from?: string;
  to?: string;
  sort?: string;
}

export async function listWorkflowsApi(params?: ApiWorkflowListParams): Promise<ApiWorkflowSummary[]> {
  const { data } = await api.get('/workflows', { params });
  return data.workflows as ApiWorkflowSummary[];
}

export async function getWorkflowDetailApi(workflowId: string): Promise<ApiWorkflowDetail> {
  const { data } = await api.get(`/workflows/${encodeURIComponent(workflowId)}`);
  return data as ApiWorkflowDetail;
}

export async function decideWorkflowApprovalApi(
  workflowId: string,
  taskId: string,
  payload: { decision: 'approved' | 'rejected' | 'clarification_requested'; comment: string }
): Promise<ApiWorkflowDetail> {
  const { data } = await api.post(
    `/workflows/${encodeURIComponent(workflowId)}/tasks/${encodeURIComponent(taskId)}/approve`,
    payload
  );
  return data.detail as ApiWorkflowDetail;
}

export async function executeWorkflowTaskApi(
  workflowId: string,
  taskId: string
): Promise<ApiWorkflowDetail> {
  const { data } = await api.post(
    `/workflows/${encodeURIComponent(workflowId)}/tasks/${encodeURIComponent(taskId)}/execute`
  );
  return data.detail as ApiWorkflowDetail;
}

export async function assignWorkflowTaskApi(
  workflowId: string,
  taskId: string,
  payload: { assigneeUid?: string; assigneeName: string }
): Promise<ApiWorkflowDetail> {
  const { data } = await api.post(
    `/workflows/${encodeURIComponent(workflowId)}/tasks/${encodeURIComponent(taskId)}/assign`,
    payload
  );
  return data.detail as ApiWorkflowDetail;
}

export async function listRequestsApi(): Promise<Array<{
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
  workflowId?: string;
  slaDeadline: string | null;
  createdAt: string;
  updatedAt: string;
}>> {
  const { data } = await api.get('/requests');
  return data.requests;
}

export async function createRequestApi(payload: {
  title: string;
  description?: string;
  requestType: string;
  departmentId: string;
  departmentName?: string;
  priority: string;
  estimatedCost: number;
  currency: string;
  quantity: number;
  itemSpecs?: string;
  requiredDate?: string;
  justification?: string;
  preferredVendorId?: string;
  preferredVendorStatus?: string;
  preferredVendorName?: string;
  aiExtracted?: boolean;
}): Promise<{
  requestId: string;
  requestNumber: string;
  workflowId: string;
  workflowNumber: string;
  blocked: boolean;
  blockingReasons: string[];
  requiredRoles: UserRole[];
}> {
  const { data } = await api.post('/requests', payload);
  return data;
}

// ── AI Workflow Endpoints ─────────────────────────────────────────────────────
export async function extractRequestWithAi(
  text: string,
  departments: Array<{ code: string; name: string }>
): Promise<ExtractedRequestDraft> {
  const { data } = await api.post('/ai/extract-request', { text, departments });
  return data.extracted as ExtractedRequestDraft;
}

export async function runPolicyRagAnalysis(payload: {
  requestSummary: string;
  estimatedCost: number;
  currency: string;
  departmentName: string;
  policies: Array<{
    id?: string;
    code: string;
    title: string;
    category: string;
    description: string;
    excerpt?: string;
    ruleType: string;
    active?: boolean;
  }>;
}) {
  const { data } = await api.post('/ai/policy-rag', payload);
  return data as {
    retrieved: Array<{ code: string; title: string; score: number; excerpt: string }>;
    analysis: {
      summary: string;
      applicablePolicies: Array<{
        code: string;
        title: string;
        relevanceExplanation: string;
        complianceAction: string;
      }>;
      riskNotes: string[];
    };
    agent: string;
  };
}

export async function getWorkflowPlanNotes(payload: {
  title: string;
  requestType: string;
  estimatedCost: number;
  currency: string;
  departmentName: string;
  requiredDate?: string;
  approvalChain: string[];
}) {
  const { data } = await api.post('/ai/plan-notes', payload);
  return data as {
    plan: { executionBrief: string; checkpoints: string[]; parallelizationNote: string };
    agent: string;
  };
}

export async function analyzeBottlenecksWithAi(payload: {
  bottlenecks: Array<{
    taskTitle: string;
    departmentId: string;
    expectedHours: number;
    actualHours: number;
    delayHours: number;
    explanation: string;
  }>;
  departmentStats: Array<{ department: string; avgHours: number; overdueCount: number; completedCount: number }>;
}) {
  const { data } = await api.post('/ai/analyze-bottlenecks', payload);
  return data as {
    result: {
      executiveSummary: string;
      recommendations: Array<{
        title: string;
        departmentId: string;
        evidence: string;
        recommendation: string;
        impactEstimate: string;
      }>;
    };
    agent: string;
  };
}

// ── Live SQLite Workspace Snapshot & Notifications ───────────────────────────
export async function getWorkspaceSnapshotApi() {
  const { data } = await api.get('/workspace/snapshot');
  return data;
}

export async function markNotificationReadApi(id: string) {
  await api.post(`/notifications/${encodeURIComponent(id)}/read`);
}

export async function markAllNotificationsReadApi() {
  await api.post('/notifications/read-all');
}

// ── Admin-Only Demo Data Manager API ─────────────────────────────────────────
export interface DemoTableCountEntry {
  table: string;
  label: string;
  total: number;
  demo: number;
  production: number;
}

export interface DemoValidationReport {
  passed: boolean;
  foreignKeyErrors: Array<{ table: string; rowid: number; parent: string; fkid: number }>;
  consistencyWarnings: string[];
  checkedAt: string;
}

export interface DemoDataStatusResponse {
  datasetLoaded: boolean;
  datasetInfo: {
    name: string;
    version: string;
    currency: string;
    timezone: string;
    sourceCounts: Record<string, number>;
  } | null;
  counts: DemoTableCountEntry[];
  lastRun: {
    id: string;
    datasetName: string;
    version: string;
    action: string;
    actorUserId: string | null;
    summary: Record<string, unknown>;
    createdAt: string;
  } | null;
  validation: DemoValidationReport;
}

export interface DemoLoadResponse {
  ok: boolean;
  datasetName: string;
  version: string;
  upserted: Record<string, number>;
  skippedNonDemo: string[];
  counts: DemoTableCountEntry[];
  validation: DemoValidationReport;
}

export interface DemoResetResponse {
  ok: boolean;
  deleted: Record<string, number>;
  counts: DemoTableCountEntry[];
  validation: DemoValidationReport;
}

export async function getDemoDataStatusApi(): Promise<DemoDataStatusResponse> {
  const { data } = await api.get('/admin/demo-data/status');
  return data as DemoDataStatusResponse;
}

export async function loadDemoDataApi(): Promise<DemoLoadResponse> {
  const { data } = await api.post('/admin/demo-data/load');
  return data as DemoLoadResponse;
}

export async function resetDemoDataApi(): Promise<DemoResetResponse> {
  const { data } = await api.post('/admin/demo-data/reset');
  return data as DemoResetResponse;
}

