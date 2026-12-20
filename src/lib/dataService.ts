import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  startAfter,
  where,
  writeBatch,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db, handleFirestoreError, makeSafeId, OperationType } from './firebase.ts';
import {
  buildWorkflowDag,
  detectBottlenecksFromTasks,
  evaluatePoliciesDeterministically,
} from './workflowEngine.ts';
import type {
  AppNotification,
  Approval,
  Bottleneck,
  BusinessRequest,
  Department,
  ExecutionLog,
  OrgSettings,
  Policy,
  PolicyEvaluation,
  PolicyVersion,
  PurchaseOrder,
  Recommendation,
  UserDirectoryEntry,
  UserProfile,
  UserRole,
  Vendor,
  VendorQuotation,
  Workflow,
  WorkflowTask,
  WorkflowTemplate,
} from '../types/domain.ts';

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

export async function fetchCollection<T>(name: string, maxDocs = 100, orderField?: string): Promise<Array<T & { id: string }>> {
  try {
    const ref = collection(db, name);
    const q = orderField
      ? query(ref, orderBy(orderField, 'desc'), limit(maxDocs))
      : query(ref, limit(maxDocs));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as T) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, name);
  }
}

export async function fetchCollectionPage<T>(params: {
  name: string;
  pageSize?: number;
  orderField?: string;
  filters?: QueryConstraint[];
  cursor?: QueryDocumentSnapshot | null;
}): Promise<{ items: Array<T & { id: string }>; nextCursor: QueryDocumentSnapshot | null }> {
  const { name, pageSize = 25, orderField = 'createdAt', filters = [], cursor = null } = params;
  try {
    const constraints: QueryConstraint[] = [
      ...filters,
      orderBy(orderField, 'desc'),
      orderBy(documentId(), 'desc'),
      ...(cursor ? [startAfter(cursor)] : []),
      limit(pageSize),
    ];
    const snap = await getDocs(query(collection(db, name), ...constraints));
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as T) }));
    const nextCursor = snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null;
    return { items, nextCursor };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, name);
  }
}

export async function loadWorkspaceSnapshot(user: UserProfile, isPrivileged: boolean) {
  const isAdmin = user.role === 'administrator';
  const canReadVendors = isAdmin || ['director', 'finance_manager', 'procurement_officer'].includes(user.role);
  const uid = user.uid;

  const [
    settingsSnap,
    departments,
    policies,
    vendors,
    quotations,
    purchaseOrders,
    directory,
    templates,
    bottlenecks,
    recommendations,
    logs,
    policyEvals,
    policyVersions,
    allTasks,
    requests,
    workflows,
    approvals,
    notifications,
    usersPrivate,
  ] = await Promise.all([
    getDoc(doc(db, 'org_settings', 'default')).catch(() => null),
    fetchCollection<Department>('departments', 20),
    fetchCollection<Policy>('policies', 40),
    canReadVendors ? fetchCollection<Vendor>('vendors', 40) : Promise.resolve([] as Vendor[]),
    isPrivileged
      ? fetchCollection<VendorQuotation>('vendor_quotations', 50, 'createdAt')
      : fetchCollectionPage<VendorQuotation>({ name: 'vendor_quotations', pageSize: 25, filters: [where('ownerUid', '==', uid)] }).then((r) => r.items),
    isPrivileged
      ? fetchCollection<PurchaseOrder>('purchase_orders', 40, 'createdAt')
      : fetchCollectionPage<PurchaseOrder>({ name: 'purchase_orders', pageSize: 25, filters: [where('ownerUid', '==', uid)] }).then((r) => r.items),
    fetchCollection<UserDirectoryEntry>('user_directory', 50),
    fetchCollection<WorkflowTemplate>('workflow_templates', 20),
    isPrivileged ? fetchCollection<Bottleneck>('bottlenecks', 40, 'createdAt') : Promise.resolve([] as Bottleneck[]),
    isPrivileged ? fetchCollection<Recommendation>('recommendations', 40, 'createdAt') : Promise.resolve([] as Recommendation[]),
    isPrivileged
      ? fetchCollection<ExecutionLog>('execution_logs', 80, 'createdAt')
      : fetchCollectionPage<ExecutionLog>({ name: 'execution_logs', pageSize: 30, filters: [where('ownerUid', '==', uid)] }).then((r) => r.items),
    isPrivileged
      ? fetchCollection<PolicyEvaluation>('policy_evaluations', 60, 'createdAt')
      : fetchCollectionPage<PolicyEvaluation>({ name: 'policy_evaluations', pageSize: 30, filters: [where('ownerUid', '==', uid)] }).then((r) => r.items),
    isPrivileged ? fetchCollection<PolicyVersion>('policy_versions', 40, 'createdAt') : Promise.resolve([] as PolicyVersion[]),
    isPrivileged
      ? fetchCollection<WorkflowTask>('workflow_tasks', 120)
      : fetchCollectionPage<WorkflowTask>({ name: 'workflow_tasks', pageSize: 50, orderField: 'order', filters: [where('ownerUid', '==', uid)] }).then((r) => r.items),
    fetchCollectionPage<BusinessRequest>({
      name: 'requests',
      pageSize: 40,
      filters: isPrivileged ? [] : [where('requesterUid', '==', uid)],
    }).then((r) => r.items),
    fetchCollectionPage<Workflow>({
      name: 'workflows',
      pageSize: 40,
      filters: isPrivileged ? [] : [where('ownerUid', '==', uid)],
    }).then((r) => r.items),
    fetchCollectionPage<Approval>({
      name: 'approvals',
      pageSize: 50,
      filters: isPrivileged ? [] : [where('requesterUid', '==', uid)],
    }).then((r) => r.items),
    fetchCollectionPage<AppNotification>({
      name: 'notifications',
      pageSize: 40,
      filters: isAdmin ? [] : [where('recipientUid', '==', uid)],
    }).then((r) => r.items),
    isAdmin ? fetchCollection<UserProfile>('users', 50) : Promise.resolve([user]),
  ]);

  const sortDesc = <T extends { createdAt?: string }>(arr: T[]) =>
    [...arr].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  const settings: OrgSettings | null = settingsSnap && settingsSnap.exists() ? (settingsSnap.data() as OrgSettings) : null;

  return {
    settings,
    departments: [...departments].sort((a, b) => a.name.localeCompare(b.name)),
    policies: [...policies].sort((a, b) => a.code.localeCompare(b.code)),
    policyVersions: sortDesc(policyVersions),
    policyEvaluations: sortDesc(policyEvals),
    vendors: [...vendors].sort((a, b) => a.name.localeCompare(b.name)),
    quotations: sortDesc(quotations),
    requests: sortDesc(requests),
    workflows: sortDesc(workflows),
    workflowTasks: [...allTasks].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    approvals: sortDesc(approvals),
    purchaseOrders: sortDesc(purchaseOrders),
    notifications: sortDesc(notifications),
    executionLogs: sortDesc(logs),
    bottlenecks: sortDesc(bottlenecks),
    recommendations: sortDesc(recommendations),
    templates: [...templates].sort((a, b) => a.name.localeCompare(b.name)),
    directory: [...directory].sort((a, b) => a.displayName.localeCompare(b.displayName)),
    usersPrivate,
  };
}

export async function logExecutionEvent(entry: Omit<ExecutionLog, 'id' | 'createdAt'> & { createdAt?: string }) {
  const id = makeSafeId('log');
  const data = stripUndefined({
    ...entry,
    createdAt: entry.createdAt || new Date().toISOString(),
  });
  try {
    await setDoc(doc(db, 'execution_logs', id), data);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `execution_logs/${id}`);
  }
}

export async function createNotification(entry: Omit<AppNotification, 'id' | 'createdAt' | 'read'>) {
  const id = makeSafeId('notif');
  const data = stripUndefined({
    ...entry,
    read: false,
    createdAt: new Date().toISOString(),
  });
  try {
    await setDoc(doc(db, 'notifications', id), data);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${id}`);
  }
}

/**
 * Full persistent flow: Save Request -> Run Deterministic Policy Engine ->
 * Generate DAG Workflow, Tasks, Approval Gates, Notifications, and Execution Logs.
 */
export async function submitRequestAndGenerateWorkflow(params: {
  draft: {
    title: string;
    description: string;
    rawText: string;
    requestType: BusinessRequest['requestType'];
    departmentId: string;
    departmentName: string;
    priority: BusinessRequest['priority'];
    estimatedCost: number;
    currency: string;
    quantity?: number;
    itemSpecs?: string;
    requiredDate?: string;
    justification?: string;
    preferredVendorId?: string;
    missingInfo?: string[];
    aiExtracted?: boolean;
  };
  user: UserProfile;
  department: Department | undefined;
  policies: Policy[];
  vendors: Vendor[];
  existingRequestCount: number;
}): Promise<{
  requestId: string;
  workflowId: string;
  blocked: boolean;
  blockingReasons: string[];
  requiredRoles: UserRole[];
}> {
  const { draft, user, department, policies, vendors, existingRequestCount } = params;
  const now = new Date().toISOString();
  const requestId = makeSafeId('req');
  const workflowId = makeSafeId('wf');
  const seq = String(existingRequestCount + 101).padStart(4, '0');
  const requestNumber = `REQ-${new Date().getFullYear()}-${seq}`;
  const workflowNumber = `WF-${new Date().getFullYear()}-${seq}`;

  const slaHours = department?.slaHours ?? 48;
  const slaDeadline = draft.requiredDate
    ? new Date(`${draft.requiredDate}T18:00:00Z`).toISOString()
    : new Date(Date.now() + slaHours * 3600 * 1000).toISOString();

  // Deterministic policy evaluation
  const evalResult = evaluatePoliciesDeterministically({
    request: {
      id: requestId,
      estimatedCost: draft.estimatedCost,
      currency: draft.currency,
      requestType: draft.requestType,
      preferredVendorId: draft.preferredVendorId,
      requiredDate: draft.requiredDate,
    },
    department,
    policies,
    vendors,
    actorName: user.displayName,
    actorUid: user.uid,
  });

  const dagSpecs = buildWorkflowDag({
    request: {
      requestType: draft.requestType,
      departmentId: draft.departmentId,
      estimatedCost: draft.estimatedCost,
      currency: draft.currency,
    },
    requiredRoles: evalResult.requiredApprovalRoles,
    blocked: evalResult.blocked,
    blockingReasons: evalResult.blockingReasons,
  });

  const batch = writeBatch(db);

  // 1. Request
  const requestDoc = stripUndefined({
    requestNumber,
    title: draft.title.slice(0, 200),
    description: draft.description.slice(0, 3000),
    rawText: (draft.rawText || draft.description).slice(0, 4000),
    requestType: draft.requestType,
    departmentId: draft.departmentId,
    departmentName: draft.departmentName,
    requesterUid: user.uid,
    requesterName: user.displayName,
    priority: draft.priority,
    status: evalResult.blocked ? 'blocked' : 'awaiting_approval',
    estimatedCost: Number(draft.estimatedCost || 0),
    currency: draft.currency || 'INR',
    quantity: draft.quantity ?? 1,
    itemSpecs: (draft.itemSpecs || '').slice(0, 1000),
    requiredDate: draft.requiredDate || '',
    justification: (draft.justification || '').slice(0, 1500),
    preferredVendorId: draft.preferredVendorId || '',
    missingInfo: (draft.missingInfo || []).slice(0, 10),
    aiExtracted: Boolean(draft.aiExtracted),
    workflowId,
    slaDeadline,
    isDemo: false,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(doc(db, 'requests', requestId), requestDoc);

  // 2. Policy evaluations
  for (const ev of evalResult.evaluations) {
    const evalId = makeSafeId('peval');
    batch.set(doc(db, 'policy_evaluations', evalId), stripUndefined({ ...ev, ownerUid: user.uid }));
  }

  // 3. Workflow
  const initialStage = evalResult.blocked ? 'Blocked by Policy Engine' : 'Department Manager Approval';
  batch.set(
    doc(db, 'workflows', workflowId),
    stripUndefined({
      workflowNumber,
      requestId,
      requestNumber,
      name: `${draft.title}`.slice(0, 200),
      departmentId: draft.departmentId,
      ownerUid: user.uid,
      status: evalResult.blocked ? 'blocked' : 'awaiting_approval',
      currentStage: initialStage,
      totalTasks: dagSpecs.length,
      completedTasks: evalResult.blocked ? 0 : 1,
      slaDeadline,
      isDemo: false,
      createdAt: now,
      updatedAt: now,
    })
  );

  // 4. Workflow tasks & approvals
  let approvalOrder = 1;
  for (const spec of dagSpecs) {
    const taskId = makeSafeId('task');
    batch.set(
      doc(db, 'workflow_tasks', taskId),
      stripUndefined({
        workflowId,
        requestId,
        ownerUid: user.uid,
        key: spec.key,
        title: spec.title,
        description: spec.description,
        taskType: spec.taskType,
        departmentId: spec.departmentId,
        assignedRole: spec.assignedRole,
        assigneeName: spec.assignedRole.replace(/_/g, ' '),
        dependencies: spec.dependencies,
        status: spec.initialStatus,
        expectedHours: spec.expectedHours,
        actualHours: spec.initialStatus === 'completed' ? 0.5 : 0,
        slaDeadline,
        policyRefs: spec.policyRefs,
        executionResult: spec.executionResult || '',
        order: spec.order,
        posX: spec.posX,
        posY: spec.posY,
        createdAt: now,
        updatedAt: now,
      })
    );

    if (spec.taskType === 'human_approval') {
      const approvalId = makeSafeId('apr');
      batch.set(
        doc(db, 'approvals', approvalId),
        stripUndefined({
          workflowId,
          taskId,
          requestId,
          requestNumber,
          requestTitle: draft.title.slice(0, 200),
          departmentId: draft.departmentId,
          requesterUid: user.uid,
          estimatedCost: Number(draft.estimatedCost || 0),
          currency: draft.currency || 'INR',
          requiredRole: spec.assignedRole,
          stageName: spec.title,
          stageOrder: approvalOrder++,
          status: spec.initialStatus === 'awaiting_approval' ? 'pending' : 'locked',
          policyRefs: spec.policyRefs,
          createdAt: now,
          updatedAt: now,
        })
      );
    }
  }

  // 5. Execution logs
  const baseLogs: Array<Omit<ExecutionLog, 'id'>> = [
    {
      requestId,
      workflowId,
      eventType: 'REQUEST_CREATED',
      actorUid: user.uid,
      actorName: user.displayName,
      actorRole: user.role,
      departmentId: draft.departmentId,
      description: `Submitted request ${requestNumber}: ${draft.title} (${draft.currency} ${draft.estimatedCost.toLocaleString('en-IN')}).`,
      previousState: 'draft',
      newState: 'submitted',
      createdAt: now,
    },
    {
      requestId,
      workflowId,
      eventType: 'POLICY_EVALUATED',
      actorUid: user.uid,
      actorName: 'Deterministic Policy Engine',
      actorRole: 'system',
      departmentId: draft.departmentId,
      description: evalResult.blocked
        ? `Policy validation blocked workflow: ${evalResult.blockingReasons.join(' ')}`
        : `Evaluated ${evalResult.evaluations.length} policies. Required approval chain: ${evalResult.requiredApprovalRoles.join(' → ')}.`,
      previousState: 'submitted',
      newState: evalResult.blocked ? 'blocked' : 'validated',
      policyRef: evalResult.evaluations.map((e) => e.policyCode).join(', '),
      createdAt: new Date(Date.now() + 200).toISOString(),
    },
    {
      requestId,
      workflowId,
      eventType: 'WORKFLOW_GENERATED',
      actorUid: user.uid,
      actorName: 'Workflow Engine',
      actorRole: 'system',
      departmentId: draft.departmentId,
      description: `Generated workflow ${workflowNumber} with ${dagSpecs.length} tasks and ${evalResult.requiredApprovalRoles.length} mandatory human approval gate(s).`,
      previousState: 'validated',
      newState: evalResult.blocked ? 'blocked' : 'awaiting_approval',
      createdAt: new Date(Date.now() + 400).toISOString(),
    },
  ];

  for (const logItem of baseLogs) {
    batch.set(doc(db, 'execution_logs', makeSafeId('log')), stripUndefined(logItem));
  }

  // 6. Notification (scoped to the requester instead of a mutable global 'all' record)
  batch.set(
    doc(db, 'notifications', makeSafeId('notif')),
    stripUndefined({
      recipientUid: user.uid,
      recipientRole: evalResult.blocked ? 'administrator' : 'department_manager',
      title: evalResult.blocked ? `Request blocked: ${requestNumber}` : `Approval required: ${requestNumber}`,
      message: evalResult.blocked
        ? `${draft.title} violated policy checks and requires review.`
        : `${draft.title} (${draft.currency} ${draft.estimatedCost.toLocaleString('en-IN')}) is awaiting Department Manager approval.`,
      type: evalResult.blocked ? 'warning' : 'approval',
      requestId,
      workflowId,
      read: false,
      createdAt: now,
    })
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'requests/workflows batch');
  }

  return {
    requestId,
    workflowId,
    blocked: evalResult.blocked,
    blockingReasons: evalResult.blockingReasons,
    requiredRoles: evalResult.requiredApprovalRoles,
  };
}

/**
 * Re-evaluate DAG dependencies and unlock downstream tasks automatically.
 */
async function advanceWorkflowState(
  workflowId: string,
  requestId: string,
  actor: UserProfile
) {
  const now = new Date().toISOString();
  const tasksSnap = await getDocs(query(collection(db, 'workflow_tasks'), where('workflowId', '==', workflowId), limit(40)));
  const tasks = tasksSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkflowTask, 'id'>) }));
  const approvalsSnap = await getDocs(query(collection(db, 'approvals'), where('workflowId', '==', workflowId), limit(20)));
  const approvals = approvalsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Approval, 'id'>) }));

  const taskByKey = new Map(tasks.map((t) => [t.key, t]));
  const batch = writeBatch(db);
  let unlockedCount = 0;

  for (const t of tasks) {
    if (t.status !== 'pending') continue;
    const deps = t.dependencies || [];
    const allDone = deps.every((depKey) => taskByKey.get(depKey)?.status === 'completed');
    if (allDone) {
      const nextStatus: WorkflowTask['status'] = t.taskType === 'human_approval' ? 'awaiting_approval' : 'active';
      batch.update(doc(db, 'workflow_tasks', t.id), {
        status: nextStatus,
        updatedAt: now,
      });
      unlockedCount += 1;

      if (t.taskType === 'human_approval') {
        const apr = approvals.find((a) => a.taskId === t.id);
        if (apr && apr.status === 'locked') {
          batch.update(doc(db, 'approvals', apr.id), {
            status: 'pending',
            previousState: 'locked',
            newState: 'pending',
            updatedAt: now,
          });
          batch.set(
            doc(db, 'notifications', makeSafeId('notif')),
            stripUndefined({
              recipientUid: apr.requesterUid || actor.uid,
              recipientRole: apr.requiredRole,
              title: `Approval unlocked: ${apr.stageName}`,
              message: `${apr.requestTitle || apr.requestNumber} is ready for ${apr.requiredRole.replace(/_/g, ' ')} sign-off.`,
              type: 'approval',
              requestId,
              workflowId,
              read: false,
              createdAt: now,
            })
          );
        }
      }

      batch.set(
        doc(db, 'execution_logs', makeSafeId('log')),
        stripUndefined({
          requestId,
          workflowId,
          taskId: t.id,
          eventType: 'TASK_ACTIVATED',
          actorUid: actor.uid,
          actorName: 'Workflow Engine',
          actorRole: 'system',
          departmentId: t.departmentId,
          description: `Dependencies satisfied. Activated "${t.title}" (${nextStatus}).`,
          previousState: 'pending',
          newState: nextStatus,
          createdAt: now,
        })
      );
    }
  }

  // Recompute summary status
  const updatedTasks = tasks.map((t) => {
    if (t.status === 'pending' && (t.dependencies || []).every((dk) => taskByKey.get(dk)?.status === 'completed')) {
      return { ...t, status: t.taskType === 'human_approval' ? 'awaiting_approval' : 'active' };
    }
    return t;
  });

  const completedCount = updatedTasks.filter((t) => t.status === 'completed').length;
  const rejected = updatedTasks.some((t) => t.status === 'rejected');
  const blocked = updatedTasks.some((t) => t.status === 'blocked');
  const allCompleted = updatedTasks.length > 0 && completedCount === updatedTasks.length;
  const awaiting = updatedTasks.find((t) => t.status === 'awaiting_approval');
  const activeTask = updatedTasks.find((t) => t.status === 'active');

  const wfStatus = rejected
    ? 'rejected'
    : allCompleted
    ? 'completed'
    : blocked
    ? 'blocked'
    : awaiting
    ? 'awaiting_approval'
    : 'active';

  const reqStatus = rejected
    ? 'rejected'
    : allCompleted
    ? 'completed'
    : blocked
    ? 'blocked'
    : awaiting
    ? 'awaiting_approval'
    : 'in_progress';

  const currentStage = allCompleted
    ? 'Completed'
    : rejected
    ? 'Rejected'
    : awaiting
    ? awaiting.title
    : activeTask
    ? activeTask.title
    : 'In Progress';

  batch.update(doc(db, 'workflows', workflowId), {
    status: wfStatus,
    currentStage,
    completedTasks: completedCount,
    totalTasks: updatedTasks.length,
    updatedAt: now,
  });

  batch.update(doc(db, 'requests', requestId), {
    status: reqStatus,
    updatedAt: now,
  });

  if (unlockedCount > 0 || allCompleted || rejected || blocked) {
    await batch.commit();
  }
}

export async function decideApprovalAction(params: {
  approval: Approval;
  decision: 'approved' | 'rejected' | 'clarification_requested';
  comment: string;
  actor: UserProfile;
}) {
  const { approval, decision, comment, actor } = params;
  const now = new Date().toISOString();
  const prevStatus = approval.status;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'approvals', approval.id), {
      status: decision,
      approverUid: actor.uid,
      approverName: actor.displayName,
      decisionComment: comment.slice(0, 1000),
      previousState: prevStatus,
      newState: decision,
      updatedAt: now,
    });

    const taskRef = doc(db, 'workflow_tasks', approval.taskId);
    const taskSnap = await getDoc(taskRef);
    const taskData = taskSnap.exists() ? (taskSnap.data() as WorkflowTask) : null;
    const simulatedActualHours = taskData
      ? Number(Math.max(1.5, Math.min(taskData.expectedHours + 1, taskData.expectedHours * 0.85)).toFixed(1))
      : 2;

    if (decision === 'approved') {
      batch.update(taskRef, {
        status: 'completed',
        actualHours: simulatedActualHours,
        executionResult: `Approved by ${actor.displayName} (${actor.role.replace(/_/g, ' ')}). ${comment || 'No additional comments.'}`,
        updatedAt: now,
      });
    } else if (decision === 'rejected') {
      batch.update(taskRef, {
        status: 'rejected',
        actualHours: simulatedActualHours,
        executionResult: `Rejected by ${actor.displayName}. Reason: ${comment || 'Not provided.'}`,
        updatedAt: now,
      });
      batch.update(doc(db, 'workflows', approval.workflowId), {
        status: 'rejected',
        currentStage: `Rejected at ${approval.stageName}`,
        updatedAt: now,
      });
      batch.update(doc(db, 'requests', approval.requestId), {
        status: 'rejected',
        updatedAt: now,
      });
    } else {
      batch.update(taskRef, {
        status: 'blocked',
        executionResult: `Clarification requested by ${actor.displayName}: ${comment || 'Please provide additional details.'}`,
        updatedAt: now,
      });
      batch.update(doc(db, 'requests', approval.requestId), {
        status: 'clarification_needed',
        updatedAt: now,
      });
    }

    batch.set(
      doc(db, 'execution_logs', makeSafeId('log')),
      stripUndefined({
        requestId: approval.requestId,
        workflowId: approval.workflowId,
        taskId: approval.taskId,
        eventType: decision === 'approved' ? 'APPROVAL_GRANTED' : decision === 'rejected' ? 'APPROVAL_REJECTED' : 'CLARIFICATION_REQUESTED',
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorRole: actor.role,
        departmentId: approval.departmentId,
        description: `${approval.stageName}: ${decision.replace('_', ' ')} by ${actor.displayName}. ${comment}`,
        previousState: prevStatus,
        newState: decision,
        policyRef: (approval.policyRefs || []).join(', '),
        createdAt: now,
      })
    );

    if (approval.requesterUid) {
      batch.set(
        doc(db, 'notifications', makeSafeId('notif')),
        stripUndefined({
          recipientUid: approval.requesterUid,
          title: `${approval.stageName}: ${decision.replace('_', ' ')}`,
          message: `${approval.requestTitle || approval.requestNumber} was ${decision.replace('_', ' ')} by ${actor.displayName}.`,
          type: decision === 'approved' ? 'success' : decision === 'rejected' ? 'error' : 'warning',
          requestId: approval.requestId,
          workflowId: approval.workflowId,
          read: false,
          createdAt: now,
        })
      );
    }

    await batch.commit();
    await advanceWorkflowState(approval.workflowId, approval.requestId, actor);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `approvals/${approval.id}`);
  }
}

/**
 * Autonomous & departmental task execution with simulated Finance, Procurement,
 * Vendor Verification, Quotation Comparison, and Idempotent PO Generation.
 */
export async function executeWorkflowTask(params: {
  task: WorkflowTask;
  request: BusinessRequest;
  department: Department | undefined;
  vendors: Vendor[];
  quotations: VendorQuotation[];
  approvals: Approval[];
  purchaseOrders: PurchaseOrder[];
  actor: UserProfile;
  selectedVendorId?: string;
  customActualHours?: number;
}): Promise<{ summary: string; createdPoNumber?: string }> {
  const { task, request, department, vendors, quotations, approvals, purchaseOrders, actor, selectedVendorId, customActualHours } = params;
  const now = new Date().toISOString();
  let executionResult = '';
  let createdPoNumber: string | undefined;

  try {
    const batch = writeBatch(db);
    let actualHours = customActualHours ?? Number((task.expectedHours * 0.9).toFixed(1));

    if (task.key === 'budget_verify') {
      if (!department) {
        throw new Error('Department budget ledger not found.');
      }
      const available = department.allocatedBudget - department.reservedBudget - department.spentBudget;
      if (request.estimatedCost > available) {
        batch.update(doc(db, 'workflow_tasks', task.id), {
          status: 'blocked',
          executionResult: `Insufficient budget. Available: ${request.currency} ${available.toLocaleString('en-IN')}, Needed: ${request.currency} ${request.estimatedCost.toLocaleString('en-IN')}.`,
          updatedAt: now,
        });
        await batch.commit();
        return { summary: 'Budget check failed: insufficient available budget.' };
      }
      batch.update(doc(db, 'departments', department.id), {
        reservedBudget: department.reservedBudget + request.estimatedCost,
        updatedAt: now,
      });
      executionResult = `Budget verified and reserved ${request.currency} ${request.estimatedCost.toLocaleString('en-IN')} from ${department.name} (remaining available: ${request.currency} ${(available - request.estimatedCost).toLocaleString('en-IN')}).`;
    } else if (task.key === 'vendor_verify') {
      const eligible = vendors.filter((v) => v.verificationStatus === 'verified' && v.active && v.registrationStatus === 'registered');
      if (eligible.length === 0) {
        throw new Error('No verified active vendors available in registry (POL-004).');
      }
      // Deliberately simulate a realistic vendor verification delay for process intelligence demo when > ₹1L
      actualHours = customActualHours ?? (request.estimatedCost > 100000 ? 8 : 3);
      executionResult = `Verified ${eligible.length} eligible active vendor(s): ${eligible.slice(0, 3).map((v) => v.name).join(', ')}. All comply with POL-004.`;
    } else if (task.key === 'vendor_quotes') {
      const eligible = vendors.filter((v) => v.verificationStatus === 'verified' && v.active);
      const existingQuotes = quotations.filter((q) => q.requestId === request.id);
      if (existingQuotes.length === 0 && eligible.length > 0) {
        const chosen = eligible.slice(0, Math.min(3, eligible.length));
        chosen.forEach((v, idx) => {
          const factor = idx === 0 ? 0.96 : idx === 1 ? 1.0 : 1.05;
          const amount = Math.round(request.estimatedCost * factor);
          batch.set(
            doc(db, 'vendor_quotations', makeSafeId('qt')),
            stripUndefined({
              vendorId: v.id,
              vendorName: v.name,
              requestId: request.id,
              ownerUid: request.requesterUid,
              itemSummary: request.itemSpecs || request.title,
              amount,
              currency: request.currency,
              deliveryDays: idx === 0 ? 7 : idx === 1 ? 6 : 10,
              selected: idx === 0,
              status: idx === 0 ? 'selected' : 'shortlisted',
              createdAt: now,
            })
          );
        });
        executionResult = `Collected and compared ${chosen.length} mock quotations. Recommended lowest verified bid: ${chosen[0].name} at ${request.currency} ${Math.round(request.estimatedCost * 0.96).toLocaleString('en-IN')} (7-day delivery).`;
      } else {
        executionResult = `Reviewed ${existingQuotes.length} existing quotation(s) on file.`;
      }
    } else if (task.key === 'generate_po') {
      // Strictly enforce POL-006: ALL human approvals for this workflow must be 'approved'
      const wfApprovals = approvals.filter((a) => a.workflowId === request.workflowId);
      const unapproved = wfApprovals.filter((a) => a.status !== 'approved');
      if (unapproved.length > 0) {
        throw new Error(
          `Cannot issue Purchase Order (POL-006). Pending approvals: ${unapproved.map((a) => a.stageName).join(', ')}.`
        );
      }

      // Idempotency check
      const idempotencyKey = `po-${request.workflowId}-${request.id}`;
      const existingPo = purchaseOrders.find((p) => p.idempotencyKey === idempotencyKey);
      if (existingPo) {
        executionResult = `Idempotent check: Purchase Order ${existingPo.poNumber} was already issued for this workflow.`;
        createdPoNumber = existingPo.poNumber;
      } else {
        const reqQuotes = quotations.filter((q) => q.requestId === request.id);
        const selectedQuote = reqQuotes.find((q) => q.selected) || reqQuotes[0];
        const vendor =
          vendors.find((v) => v.id === (selectedVendorId || selectedQuote?.vendorId || request.preferredVendorId)) ||
          vendors.find((v) => v.verificationStatus === 'verified' && v.active);

        if (!vendor || vendor.verificationStatus !== 'verified' || !vendor.active) {
          throw new Error('Selected vendor is not verified and active (POL-004).');
        }

        const poSeq = String(purchaseOrders.length + 2001);
        const poNumber = `PO-${new Date().getFullYear()}-${poSeq}`;
        const poAmount = selectedQuote ? selectedQuote.amount : request.estimatedCost;
        const poId = makeSafeId('po');

        batch.set(
          doc(db, 'purchase_orders', poId),
          stripUndefined({
            poNumber,
            requestId: request.id,
            workflowId: task.workflowId,
            ownerUid: request.requesterUid,
            vendorId: vendor.id,
            vendorName: vendor.name,
            departmentId: request.departmentId,
            totalAmount: poAmount,
            currency: request.currency,
            itemsSummary: `${request.quantity || 1}x ${request.title}${request.itemSpecs ? ` (${request.itemSpecs})` : ''}`.slice(0, 1000),
            approvedBySummary: wfApprovals.map((a) => `${a.stageName}: ${a.approverName || a.requiredRole}`).join(' | ').slice(0, 500),
            idempotencyKey,
            status: 'issued',
            issuedByUid: actor.uid,
            createdAt: now,
          })
        );

        batch.update(doc(db, 'vendors', vendor.id), {
          totalOrders: (vendor.totalOrders || 0) + 1,
          updatedAt: now,
        });

        // Move budget from reserved to spent
        if (department) {
          const nextReserved = Math.max(0, department.reservedBudget - request.estimatedCost);
          batch.update(doc(db, 'departments', department.id), {
            reservedBudget: nextReserved,
            spentBudget: department.spentBudget + poAmount,
            updatedAt: now,
          });
        }

        createdPoNumber = poNumber;
        executionResult = `Issued simulated Purchase Order ${poNumber} to verified vendor ${vendor.name} for ${request.currency} ${poAmount.toLocaleString('en-IN')}.`;

        batch.set(
          doc(db, 'execution_logs', makeSafeId('log')),
          stripUndefined({
            requestId: request.id,
            workflowId: task.workflowId,
            taskId: task.id,
            eventType: 'PO_GENERATED',
            actorUid: actor.uid,
            actorName: actor.displayName,
            actorRole: actor.role,
            departmentId: 'PROC',
            description: executionResult,
            previousState: 'approved',
            newState: 'po_issued',
            policyRef: 'POL-004, POL-006',
            createdAt: now,
          })
        );
      }
    } else if (task.key === 'complete_workflow') {
      executionResult = `Workflow fulfilled and closed. Requesting employee ${request.requesterName} notified.`;
      batch.set(
        doc(db, 'notifications', makeSafeId('notif')),
        stripUndefined({
          recipientUid: request.requesterUid,
          title: `Workflow completed: ${request.requestNumber}`,
          message: `${request.title} has completed all approvals and execution steps.`,
          type: 'success',
          requestId: request.id,
          workflowId: task.workflowId,
          read: false,
          createdAt: now,
        })
      );
    } else {
      executionResult = `Completed ${task.title} by ${actor.displayName}.`;
    }

    batch.update(doc(db, 'workflow_tasks', task.id), {
      status: 'completed',
      actualHours,
      assigneeUid: actor.uid,
      assigneeName: actor.displayName,
      executionResult,
      updatedAt: now,
    });

    batch.set(
      doc(db, 'execution_logs', makeSafeId('log')),
      stripUndefined({
        requestId: request.id,
        workflowId: task.workflowId,
        taskId: task.id,
        eventType: 'TASK_COMPLETED',
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorRole: actor.role,
        departmentId: task.departmentId,
        description: `${task.title}: ${executionResult}`,
        previousState: task.status,
        newState: 'completed',
        policyRef: (task.policyRefs || []).join(', '),
        createdAt: now,
      })
    );

    await batch.commit();
    await advanceWorkflowState(task.workflowId, request.id, actor);
    return { summary: executionResult, createdPoNumber };
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `workflow_tasks/${task.id}`);
  }
}

export async function runDeterministicBottleneckScan(
  tasks: WorkflowTask[],
  existingBottlenecks: Bottleneck[]
): Promise<{ addedBottlenecks: number; addedRecommendations: number }> {
  const { bottlenecks, recommendations } = detectBottlenecksFromTasks(tasks);
  const existingTaskIds = new Set(existingBottlenecks.map((b) => b.taskId).filter(Boolean));
  const batch = writeBatch(db);
  let addedBottlenecks = 0;

  for (const b of bottlenecks) {
    if (b.taskId && existingTaskIds.has(b.taskId)) continue;
    batch.set(doc(db, 'bottlenecks', makeSafeId('bn')), stripUndefined(b));
    addedBottlenecks += 1;
  }

  let addedRecommendations = 0;
  for (const r of recommendations.slice(0, 6)) {
    if (addedBottlenecks === 0) break;
    batch.set(doc(db, 'recommendations', makeSafeId('rec')), stripUndefined(r));
    addedRecommendations += 1;
  }

  if (addedBottlenecks > 0 || addedRecommendations > 0) {
    await batch.commit();
  }
  return { addedBottlenecks, addedRecommendations };
}

export async function saveTaskAssignment(taskId: string, assigneeUid: string, assigneeName: string, actor: UserProfile) {
  const now = new Date().toISOString();
  const batch = writeBatch(db);
  batch.update(doc(db, 'workflow_tasks', taskId), {
    assigneeUid,
    assigneeName,
    updatedAt: now,
  });
  batch.set(
    doc(db, 'execution_logs', makeSafeId('log')),
    stripUndefined({
      taskId,
      ownerUid: actor.uid,
      eventType: 'TASK_ASSIGNED',
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      description: `Reassigned task to ${assigneeName}.`,
      previousState: 'assigned',
      newState: 'reassigned',
      createdAt: now,
    })
  );
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `workflow_tasks/${taskId}`);
  }
}
