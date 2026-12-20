import crypto from 'node:crypto';
import express, { type Response } from 'express';
import { requireAuth, type AuthedRequest } from './authRoutes.ts';
import {
  ensureWorkflowDb,
  getDeptNameMap,
  getRequestByIdForRole,
  getWorkflowDetailById,
  listWorkflowsForRole,
  recalcWorkflowHeader,
  unlockReadyDownstreamTasks,
} from './workflowDb.ts';
import {
  buildWorkspaceSnapshotForUser,
  getDemoDataStatus,
  loadTechNovaDemoDataset,
  resetTechNovaDemoData,
} from './demoSeedService.ts';

export function createWorkflowRouter() {
  ensureWorkflowDb();
  const router = express.Router();

  // GET /api/requests — role-scoped list of persisted SQLite business requests
  router.get('/requests', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = ensureWorkflowDb();
    const user = req.auth!.user;
    const isGlobal = ['administrator', 'director', 'finance_manager', 'procurement_officer'].includes(user.role);

    const rows = (
      isGlobal
        ? db
            .prepare(
              `SELECT r.*, w.id AS workflow_id
               FROM wf_requests r
               LEFT JOIN wf_workflows w ON w.request_id = r.id
               ORDER BY r.created_at DESC`
            )
            .all()
        : db
            .prepare(
              `SELECT r.*, w.id AS workflow_id
               FROM wf_requests r
               LEFT JOIN wf_workflows w ON w.request_id = r.id
               WHERE r.department_id = ? OR r.requester_uid = ?
               ORDER BY r.created_at DESC`
            )
            .all(user.departmentId, user.id)
    ) as Array<Record<string, unknown>>;

    res.json({
      requests: rows.map((r) => ({
        id: String(r.id),
        requestNumber: String(r.request_number),
        title: String(r.title),
        description: String(r.description),
        requestType: String(r.request_type),
        departmentId: String(r.department_id),
        departmentName: String(r.department_name),
        requesterUid: String(r.requester_uid),
        requesterName: String(r.requester_name),
        priority: String(r.priority),
        status: String(r.status),
        estimatedCost: Number(r.estimated_cost || 0),
        currency: String(r.currency || 'INR'),
        quantity: Number(r.quantity || 1),
        itemSpecs: String(r.item_specs || ''),
        requiredDate: r.required_date ? String(r.required_date) : null,
        workflowId: r.workflow_id ? String(r.workflow_id) : undefined,
        slaDeadline: r.sla_deadline ? String(r.sla_deadline) : null,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })),
    });
  });

  // POST /api/requests — create request + full 9-stage connected DAG + deterministic policy checks + approval gates + timeline
  router.post('/requests', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.auth!.isDemoSession) {
      return res.status(403).json({
        error: 'Demo Mode simulation is read-only. Sign in with your work email or Google account to submit requests.',
        code: 'DEMO_MODE_RESTRICTED',
      });
    }

    const body = req.body as {
      title?: string;
      description?: string;
      requestType?: string;
      departmentId?: string;
      departmentName?: string;
      priority?: string;
      estimatedCost?: number;
      currency?: string;
      quantity?: number;
      itemSpecs?: string;
      requiredDate?: string;
      justification?: string;
      preferredVendorId?: string;
      preferredVendorStatus?: string;
      preferredVendorName?: string;
      aiExtracted?: boolean;
    };

    const title = String(body.title || '').trim();
    if (title.length < 3 || title.length > 160) {
      return res.status(400).json({ error: 'Please provide a concise request title (3–160 characters).' });
    }

    const user = req.auth!.user;
    const cost = Math.max(0, Number(body.estimatedCost || 0));
    const quantity = Math.max(1, Math.round(Number(body.quantity || 1)));
    const currency = ['INR', 'USD', 'EUR', 'GBP'].includes(String(body.currency || 'INR'))
      ? String(body.currency || 'INR')
      : 'INR';
    const requestType = String(body.requestType || 'procurement');
    const deptId = String(body.departmentId || user.departmentId || 'DEV').trim().toUpperCase();
    const db = ensureWorkflowDb();
    const deptMap = getDeptNameMap(db);
    const deptName = String(body.departmentName || deptMap[deptId] || deptId);
    const priority = ['low', 'medium', 'high', 'critical'].includes(String(body.priority || 'medium'))
      ? String(body.priority || 'medium')
      : 'medium';
    const specs = String(body.itemSpecs || '').trim();
    const description = String(body.description || `${title}. ${specs}`).trim();
    const requiredDate = body.requiredDate ? String(body.requiredDate).trim() : null;

    const vendorBlocked =
      Boolean(body.preferredVendorId) &&
      Boolean(body.preferredVendorStatus) &&
      body.preferredVendorStatus !== 'verified';

    const maxRow = db
      .prepare("SELECT MAX(CAST(SUBSTR(request_number, -4) AS INTEGER)) AS max_seq FROM wf_requests WHERE request_number LIKE 'REQ-2026-%'")
      .get() as { max_seq: number | null };
    const nextSeq = Math.max(Number(maxRow.max_seq || 0), 27) + 1;
    const seq = String(nextSeq).padStart(4, '0');
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const reqId = `req-${Date.now()}-${suffix.toLowerCase()}`;
    const wfId = `wf-${reqId}`;
    const reqNum = `REQ-2026-${seq}`;
    const wfNum = `WF-2026-${seq}`;
    const now = new Date().toISOString();
    const addHours = (iso: string, h: number) => new Date(new Date(iso).getTime() + h * 3600 * 1000).toISOString();
    const slaDeadline = addHours(now, priority === 'critical' ? 24 : 96);

    const needsDirector = cost > 100000;
    const needsFinance = cost >= 25000;
    const requiredRoles = needsDirector
      ? ['department_manager', 'finance_manager', 'director']
      : needsFinance
        ? ['department_manager', 'finance_manager']
        : ['department_manager'];

    const wfStatus = vendorBlocked ? 'rejected' : 'awaiting_approval';
    const reqStatus = vendorBlocked ? 'rejected' : 'awaiting_approval';
    const currentStage = vendorBlocked ? 'Rejected — Vendor Verification Policy (POL-004)' : 'Department Manager Approval';

    const stages = [
      {
        key: 'request_submission',
        title: 'Request Submission',
        description: 'Structured business request captured with quantity, specifications, priority, and department attribution.',
        taskType: 'automated',
        dept: deptId,
        role: 'employee',
        assigneeUid: user.id,
        assigneeName: user.fullName,
        deps: [] as string[],
        expectedHours: 1,
        policyRefs: ['POL-001'],
        order: 1,
        posX: 20,
        posY: 165,
        status: 'completed',
        result: `Submitted ${reqNum} (${quantity} unit(s), ${currency} ${cost.toLocaleString('en-IN')}) by ${user.fullName}.`,
      },
      {
        key: 'ai_policy_validation',
        title: 'AI Understanding and Policy Validation',
        description: 'Automated structured validation and deterministic evaluation against organisational rules POL-001 through POL-007.',
        taskType: 'automated',
        dept: 'ADM',
        role: 'administrator',
        assigneeUid: 'system-policy-engine',
        assigneeName: 'FlowPilot Policy Engine',
        deps: ['request_submission'],
        expectedHours: 1,
        policyRefs: needsDirector ? ['POL-003', 'POL-004', 'POL-005'] : ['POL-002', 'POL-004', 'POL-005'],
        order: 2,
        posX: 295,
        posY: 165,
        status: vendorBlocked ? 'rejected' : 'completed',
        result: vendorBlocked
          ? `Blocked under POL-004: preferred vendor "${body.preferredVendorName || body.preferredVendorId}" is not compliance-verified.`
          : `Validated successfully. Armed approval chain: ${requiredRoles.map((r) => r.replace(/_/g, ' ')).join(' → ')}.`,
      },
      {
        key: 'mgr_approval',
        title: 'Department Manager Approval',
        description: 'Review business justification, specification accuracy, and departmental priority.',
        taskType: 'human_approval',
        dept: deptId,
        role: 'department_manager',
        assigneeUid: 'demo-mgr-dev',
        assigneeName: 'Rohan Kulkarni',
        deps: ['ai_policy_validation'],
        expectedHours: 6,
        policyRefs: [needsDirector ? 'POL-003' : needsFinance ? 'POL-002' : 'POL-001'],
        order: 3,
        posX: 570,
        posY: 165,
        status: vendorBlocked ? 'pending' : 'awaiting_approval',
        result: null as string | null,
      },
      {
        key: 'finance_approval',
        title: 'Finance Authorisation',
        description: 'Verify departmental budget availability and authorise financial commitment.',
        taskType: 'human_approval',
        dept: 'FIN',
        role: 'finance_manager',
        assigneeUid: 'demo-fin-01',
        assigneeName: 'Meera Nair',
        deps: ['mgr_approval'],
        expectedHours: 8,
        policyRefs: ['POL-005', needsDirector ? 'POL-003' : 'POL-002'],
        order: 4,
        posX: 845,
        posY: 50,
        status: 'pending',
        result: null as string | null,
      },
      {
        key: 'vendor_verification_quotes',
        title: 'Vendor Verification and Quotation Collection',
        description: 'Verify supplier compliance (GST, ISO, registry status) and collect competitive quotations.',
        taskType: 'department_task',
        dept: 'PROC',
        role: 'procurement_officer',
        assigneeUid: 'demo-proc-01',
        assigneeName: 'Vikram Deshmukh',
        deps: ['mgr_approval'],
        expectedHours: 10,
        policyRefs: ['POL-004'],
        order: 5,
        posX: 845,
        posY: 280,
        status: 'pending',
        result: null as string | null,
      },
      {
        key: 'director_approval',
        title: 'Director Approval',
        description: 'Executive authorisation gate required once Finance Authorisation and Vendor Quotations complete.',
        taskType: 'human_approval',
        dept: 'ADM',
        role: 'director',
        assigneeUid: 'demo-dir-01',
        assigneeName: 'Priya Menon',
        deps: ['finance_approval', 'vendor_verification_quotes'],
        expectedHours: 12,
        policyRefs: ['POL-003'],
        order: 6,
        posX: 1120,
        posY: 165,
        status: 'pending',
        result: null as string | null,
      },
      {
        key: 'generate_po',
        title: 'Purchase Order Generation',
        description: 'Issue idempotent purchase order to the winning verified vendor and reserve funds.',
        taskType: 'automated',
        dept: 'PROC',
        role: 'procurement_officer',
        assigneeUid: 'demo-proc-01',
        assigneeName: 'Vikram Deshmukh',
        deps: ['director_approval'],
        expectedHours: 2,
        policyRefs: ['POL-006', 'POL-004'],
        order: 7,
        posX: 1395,
        posY: 165,
        status: 'pending',
        result: null as string | null,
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
        policyRefs: ['POL-007'],
        order: 8,
        posX: 1670,
        posY: 165,
        status: 'pending',
        result: null as string | null,
      },
      {
        key: 'workflow_completion',
        title: 'Workflow Completion',
        description: 'Finalize ledger settlement, notify requesting department, and archive immutable audit record.',
        taskType: 'automated',
        dept: deptId,
        role: 'administrator',
        assigneeUid: 'system-policy-engine',
        assigneeName: 'FlowPilot Automation',
        deps: ['purchase_execution'],
        expectedHours: 1,
        policyRefs: ['POL-007'],
        order: 9,
        posX: 1945,
        posY: 165,
        status: 'pending',
        result: null as string | null,
      },
    ];

    db.exec('BEGIN');
    try {
      db.prepare(`
        INSERT INTO wf_requests (
          id, request_number, title, description, request_type, department_id, department_name,
          requester_uid, requester_name, priority, status, estimated_cost, currency, quantity,
          item_specs, required_date, sla_deadline, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        reqId,
        reqNum,
        title,
        description,
        requestType,
        deptId,
        deptName,
        user.id,
        user.fullName,
        priority,
        reqStatus,
        cost,
        currency,
        quantity,
        specs,
        requiredDate,
        slaDeadline,
        now,
        now
      );

      db.prepare(`
        INSERT INTO wf_workflows (
          id, workflow_number, request_id, request_number, name, department_id, owner_uid,
          status, current_stage, sla_deadline, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(wfId, wfNum, reqId, reqNum, title, deptId, user.id, wfStatus, currentStage, slaDeadline, now, now);

      for (const s of stages) {
        const taskId = `task-${s.key}-${reqId}`;
        const startedAt = s.status === 'pending' ? null : now;
        const expectedDone = addHours(now, s.expectedHours);
        const actualDone = s.status === 'completed' || s.status === 'rejected' ? now : null;

        db.prepare(`
          INSERT INTO wf_tasks (
            id, workflow_id, request_id, task_key, title, description, task_type, department_id,
            assigned_role, assignee_uid, assignee_name, dependencies_json, status, expected_hours,
            actual_hours, started_at, expected_completion_at, actual_completion_at, sla_deadline,
            policy_refs_json, execution_result, stage_order, pos_x, pos_y, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          taskId,
          wfId,
          reqId,
          s.key,
          s.title,
          s.description,
          s.taskType,
          s.dept,
          s.role,
          s.assigneeUid,
          s.assigneeName,
          JSON.stringify(s.deps),
          s.status,
          s.expectedHours,
          actualDone ? 0.1 : null,
          startedAt,
          expectedDone,
          actualDone,
          slaDeadline,
          JSON.stringify(s.policyRefs),
          s.result,
          s.order,
          s.posX,
          s.posY,
          now,
          now
        );

        if (s.taskType === 'human_approval') {
          const aprId = `apr-${s.key}-${reqId}`;
          const aprStatus = s.status === 'awaiting_approval' ? 'pending' : 'locked';
          db.prepare(`
            INSERT INTO wf_approvals (
              id, workflow_id, task_id, request_id, required_role, stage_name, stage_order,
              status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(aprId, wfId, taskId, reqId, s.role, s.title, s.order, aprStatus, now, now);

          if (aprStatus === 'pending') {
            db.prepare(`
              INSERT INTO wf_approval_history (
                id, approval_id, task_id, workflow_id, actor_uid, actor_name, actor_role,
                action, comment, previous_status, new_status, created_at
              ) VALUES (?, ?, ?, ?, 'system-policy-engine', 'FlowPilot Workflow Engine', 'administrator', 'awaiting_decision', ?, 'locked', 'pending', ?)
            `).run(crypto.randomUUID(), aprId, taskId, wfId, `Unlocked for ${s.role.replace(/_/g, ' ')} review.`, now);
          }
        }
      }

      const policyChecks = [
        {
          code: needsDirector ? 'POL-003' : needsFinance ? 'POL-002' : 'POL-001',
          title: needsDirector
            ? 'High-Value Capital Approval (Above ₹1,00,000)'
            : needsFinance
              ? 'Mid-Value Purchase Approval (₹25,000 – ₹1,00,000)'
              : 'Standard Purchase Approval (Below ₹25,000)',
          result: 'info',
          reason: `Triggered approval chain: ${requiredRoles.map((r) => r.replace(/_/g, ' ')).join(' → ')}.`,
          evidence: `Estimated cost ${currency} ${cost.toLocaleString('en-IN')}.`,
        },
        {
          code: 'POL-005',
          title: 'Departmental Budget Availability Rule',
          result: 'pass',
          reason: `${deptName} ledger check armed for Finance Authorisation.`,
          evidence: `Requested ${currency} ${cost.toLocaleString('en-IN')} against ${deptName} department budget.`,
        },
        {
          code: 'POL-004',
          title: 'Verified Vendor Mandate',
          result: vendorBlocked ? 'fail' : 'pass',
          reason: vendorBlocked
            ? `Preferred vendor "${body.preferredVendorName || body.preferredVendorId}" is not compliance-verified.`
            : 'Verified vendor requirement will be enforced during quotation collection and PO issuance.',
          evidence: vendorBlocked ? `Vendor verification status: ${body.preferredVendorStatus}.` : 'Active verified suppliers eligible.',
        },
        {
          code: 'POL-006',
          title: 'Purchase Order Release Gate',
          result: 'info',
          reason: 'PO generation remains locked until all required approval gates are authorised.',
          evidence: `Required gates: ${requiredRoles.map((r) => r.replace(/_/g, ' ')).join(', ')}.`,
        },
        {
          code: 'POL-007',
          title: 'SLA Breach & Escalation Policy',
          result: 'pass',
          reason: `Monitoring armed (${priority === 'critical' ? 24 : 96}h SLA target).`,
          evidence: requiredDate ? `Target delivery date: ${requiredDate}.` : `SLA deadline: ${slaDeadline.slice(0, 16).replace('T', ' ')} UTC.`,
        },
      ];

      for (const pe of policyChecks) {
        db.prepare(`
          INSERT INTO wf_policy_evaluations (
            id, request_id, policy_id, policy_code, policy_title, result, reason, evidence,
            evaluated_by, evaluated_by_uid, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'FlowPilot Policy Engine', 'system-policy-engine', ?)
        `).run(crypto.randomUUID(), reqId, pe.code.toLowerCase(), pe.code, pe.title, pe.result, pe.reason, pe.evidence, now);
      }

      db.prepare(`
        INSERT INTO wf_execution_logs (id, request_id, workflow_id, task_id, event_type, actor_uid, actor_name, actor_role, department_id, description, previous_state, new_state, policy_ref, created_at)
        VALUES (?, ?, ?, ?, 'REQUEST_CREATED', ?, ?, ?, ?, ?, NULL, 'submitted', 'POL-001', ?)
      `).run(
        crypto.randomUUID(),
        reqId,
        wfId,
        `task-request_submission-${reqId}`,
        user.id,
        user.fullName,
        user.role,
        deptId,
        `Created ${reqNum} — ${title} (${currency} ${cost.toLocaleString('en-IN')}).`,
        now
      );

      db.prepare(`
        INSERT INTO wf_execution_logs (id, request_id, workflow_id, task_id, event_type, actor_uid, actor_name, actor_role, department_id, description, previous_state, new_state, policy_ref, created_at)
        VALUES (?, ?, ?, ?, ?, 'system-policy-engine', 'FlowPilot Policy Engine', 'administrator', ?, ?, 'submitted', ?, ?, ?)
      `).run(
        crypto.randomUUID(),
        reqId,
        wfId,
        `task-ai_policy_validation-${reqId}`,
        vendorBlocked ? 'POLICY_VIOLATION_REJECTED' : 'POLICY_EVALUATION_COMPLETED',
        deptId,
        vendorBlocked
          ? `Blocked under POL-004: preferred vendor "${body.preferredVendorName || body.preferredVendorId}" is not verified.`
          : `Evaluated 5 active governance policies. ${requiredRoles.length}-tier approval workflow generated.`,
        vendorBlocked ? 'rejected' : 'awaiting_approval',
        needsDirector ? 'POL-003, POL-004, POL-005' : 'POL-002, POL-004, POL-005',
        addHours(now, 0.01)
      );

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return res.status(201).json({
      requestId: reqId,
      requestNumber: reqNum,
      workflowId: wfId,
      workflowNumber: wfNum,
      blocked: vendorBlocked,
      blockingReasons: vendorBlocked
        ? [`Preferred vendor "${body.preferredVendorName || body.preferredVendorId}" is not verified under POL-004.`]
        : [],
      requiredRoles,
    });
  });

  // GET /api/requests/:requestId — role-scoped request detail lookup
  router.get('/requests/:requestId', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.auth!.user;
    const result = getRequestByIdForRole(String(req.params.requestId), user.role, user.departmentId, user.id);
    if (result.status === 404) {
      return res.status(404).json({ error: 'Request not found.' });
    }
    if (result.status === 403) {
      return res.status(403).json({ error: 'You do not have permission to view this request.' });
    }
    res.json({ request: result.request });
  });

  // Helper to authorize access to any workflow sub-resource
  function loadAuthorizedWorkflow(workflowId: string, req: AuthedRequest, res: Response) {
    const detail = getWorkflowDetailById(workflowId);
    if (!detail) {
      res.status(404).json({ error: 'Workflow not found.' });
      return null;
    }
    const user = req.auth!.user;
    const isGlobal = ['administrator', 'director', 'finance_manager', 'procurement_officer'].includes(user.role);
    if (
      !isGlobal &&
      detail.workflow.departmentId !== user.departmentId &&
      detail.workflow.ownerUid !== user.id &&
      detail.request.requesterUid !== user.id
    ) {
      res.status(403).json({ error: 'You do not have permission to view this workflow.' });
      return null;
    }
    return detail;
  }

  // GET /api/workflows — role-scoped list with filters & live calculated progress from wf_tasks
  router.get('/workflows', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.auth!.user;
    const workflows = listWorkflowsForRole(user.role, user.departmentId, user.id, {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      department: typeof req.query.department === 'string' ? req.query.department : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      priority: typeof req.query.priority === 'string' ? req.query.priority : undefined,
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
      sort: typeof req.query.sort === 'string' ? req.query.sort : undefined,
    });
    res.json({ workflows });
  });

  // GET /api/workflows/:workflowId — complete lifecycle tracking snapshot
  router.get('/workflows/:workflowId', requireAuth, (req: AuthedRequest, res: Response) => {
    const detail = loadAuthorizedWorkflow(String(req.params.workflowId), req, res);
    if (!detail) return;
    res.json({
      ...detail,
      viewerRole: req.auth!.user.role,
      isDemoSession: req.auth!.isDemoSession,
    });
  });

  // GET /api/workflows/:workflowId/progress
  router.get('/workflows/:workflowId/progress', requireAuth, (req: AuthedRequest, res: Response) => {
    const detail = loadAuthorizedWorkflow(String(req.params.workflowId), req, res);
    if (!detail) return;
    res.json({
      workflowId: detail.workflow.id,
      workflowNumber: detail.workflow.workflowNumber,
      requestNumber: detail.workflow.requestNumber,
      status: detail.workflow.status,
      inconsistencyWarning: detail.workflow.inconsistencyWarning,
      progress: detail.progress,
      responsibility: detail.responsibility,
    });
  });

  // GET /api/workflows/:workflowId/stages
  router.get('/workflows/:workflowId/stages', requireAuth, (req: AuthedRequest, res: Response) => {
    const detail = loadAuthorizedWorkflow(String(req.params.workflowId), req, res);
    if (!detail) return;
    res.json({
      workflowId: detail.workflow.id,
      stages: detail.tasks,
      progress: detail.progress,
    });
  });

  // GET /api/workflows/:workflowId/timeline?order=desc|asc
  router.get('/workflows/:workflowId/timeline', requireAuth, (req: AuthedRequest, res: Response) => {
    const detail = loadAuthorizedWorkflow(String(req.params.workflowId), req, res);
    if (!detail) return;
    const order = String(req.query.order || 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';
    const events = order === 'asc' ? [...detail.timeline].reverse() : detail.timeline;
    res.json({ workflowId: detail.workflow.id, order, timeline: events });
  });

  // GET /api/workflows/:workflowId/approvals
  router.get('/workflows/:workflowId/approvals', requireAuth, (req: AuthedRequest, res: Response) => {
    const detail = loadAuthorizedWorkflow(String(req.params.workflowId), req, res);
    if (!detail) return;
    res.json({
      workflowId: detail.workflow.id,
      approvals: detail.approvals,
      approvalHistory: detail.approvalHistory,
    });
  });

  // GET /api/workflows/:workflowId/policy-checks
  router.get('/workflows/:workflowId/policy-checks', requireAuth, (req: AuthedRequest, res: Response) => {
    const detail = loadAuthorizedWorkflow(String(req.params.workflowId), req, res);
    if (!detail) return;
    res.json({
      workflowId: detail.workflow.id,
      requestId: detail.request.id,
      policyEvaluations: detail.policyEvaluations,
    });
  });

  // GET /api/workflows/:workflowId/quotations
  router.get('/workflows/:workflowId/quotations', requireAuth, (req: AuthedRequest, res: Response) => {
    const detail = loadAuthorizedWorkflow(String(req.params.workflowId), req, res);
    if (!detail) return;
    res.json({
      workflowId: detail.workflow.id,
      requestId: detail.request.id,
      quotations: detail.quotations,
    });
  });

  // GET /api/workflows/:workflowId/documents
  router.get('/workflows/:workflowId/documents', requireAuth, (req: AuthedRequest, res: Response) => {
    const detail = loadAuthorizedWorkflow(String(req.params.workflowId), req, res);
    if (!detail) return;
    res.json({
      workflowId: detail.workflow.id,
      purchaseOrders: detail.purchaseOrders,
      documents: detail.documents,
      attachments: [],
    });
  });

  // POST /api/workflows/:workflowId/tasks/:taskId/approve — ONLY way to complete a human_approval gate
  router.post('/workflows/:workflowId/tasks/:taskId/approve', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.auth!.isDemoSession) {
      return res.status(403).json({
        error: 'Demo Mode simulation is read-only for workflow approvals. Sign in with an authorised account to record decisions.',
        code: 'DEMO_MODE_RESTRICTED',
      });
    }

    const db = ensureWorkflowDb();
    const workflowId = String(req.params.workflowId);
    const taskId = String(req.params.taskId);
    const { decision, comment } = req.body as {
      decision?: 'approved' | 'rejected' | 'clarification_requested';
      comment?: string;
    };

    if (!decision || !['approved', 'rejected', 'clarification_requested'].includes(decision)) {
      return res.status(400).json({ error: 'Valid decision (approved, rejected, or clarification_requested) is required.' });
    }
    const cleanComment = String(comment || '').trim();
    if (decision !== 'approved' && cleanComment.length < 3) {
      return res.status(400).json({ error: 'Please provide a brief reason when rejecting or requesting clarification.' });
    }

    const task = db
      .prepare('SELECT * FROM wf_tasks WHERE id = ? AND workflow_id = ? LIMIT 1')
      .get(taskId, workflowId) as Record<string, unknown> | undefined;

    if (!task) return res.status(404).json({ error: 'Workflow task not found.' });
    if (String(task.task_type) !== 'human_approval') {
      return res.status(400).json({ error: 'This task is not a human approval gate.' });
    }
    if (String(task.status) !== 'awaiting_approval') {
      return res.status(409).json({ error: `This approval gate cannot be decided in its current state (${String(task.status)}).` });
    }

    const user = req.auth!.user;
    const requiredRole = String(task.assigned_role);
    if (user.role !== 'administrator' && user.role !== requiredRole) {
      return res.status(403).json({
        error: `Authorised ${requiredRole.replace(/_/g, ' ')} decision required to complete this approval gate.`,
        code: 'APPROVAL_ROLE_REQUIRED',
      });
    }

    const approval = db
      .prepare('SELECT * FROM wf_approvals WHERE task_id = ? LIMIT 1')
      .get(taskId) as Record<string, unknown> | undefined;
    if (!approval) {
      return res.status(409).json({ error: 'No approval gate record exists for this task.' });
    }

    const now = new Date().toISOString();
    const nextTaskStatus =
      decision === 'approved' ? 'completed' : decision === 'rejected' ? 'rejected' : 'awaiting_approval';
    const prevTaskStatus = String(task.status);
    const finalComment = cleanComment || 'Reviewed and approved.';

    const startedMs = task.started_at ? new Date(String(task.started_at)).getTime() : Date.now();
    const actualHours = Number(Math.max(0.1, (Date.now() - startedMs) / 3600000).toFixed(1));

    db.exec('BEGIN');
    try {
      db.prepare(`
        UPDATE wf_approvals
        SET status = ?, approver_uid = ?, approver_name = ?, approver_role = ?, decision_comment = ?, decided_at = ?, updated_at = ?
        WHERE id = ?
      `).run(decision, user.id, user.fullName, user.role, finalComment, now, now, String(approval.id));

      db.prepare(`
        INSERT INTO wf_approval_history (id, approval_id, task_id, workflow_id, actor_uid, actor_name, actor_role, action, comment, previous_status, new_status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        crypto.randomUUID(),
        String(approval.id),
        taskId,
        workflowId,
        user.id,
        user.fullName,
        user.role,
        decision,
        finalComment,
        String(approval.status),
        decision,
        now
      );

      db.prepare(`
        UPDATE wf_tasks
        SET status = ?, actual_completion_at = ?, actual_hours = ?, execution_result = ?, updated_at = ?
        WHERE id = ?
      `).run(
        nextTaskStatus,
        decision === 'clarification_requested' ? null : now,
        decision === 'clarification_requested' ? null : actualHours,
        `${decision.replace(/_/g, ' ')} by ${user.fullName} (${user.role.replace(/_/g, ' ')}): ${finalComment}`,
        now,
        taskId
      );

      db.prepare(`
        INSERT INTO wf_execution_logs (id, request_id, workflow_id, task_id, event_type, actor_uid, actor_name, actor_role, department_id, description, previous_state, new_state, policy_ref, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        crypto.randomUUID(),
        String(task.request_id),
        workflowId,
        taskId,
        decision === 'approved' ? 'APPROVAL_GRANTED' : decision === 'rejected' ? 'APPROVAL_REJECTED' : 'CLARIFICATION_REQUESTED',
        user.id,
        user.fullName,
        user.role,
        String(task.department_id),
        `${String(task.title)} — ${decision.replace(/_/g, ' ')} by ${user.fullName}: "${finalComment}"`,
        prevTaskStatus,
        nextTaskStatus,
        (JSON.parse(String(task.policy_refs_json || '[]')) as string[]).join(', ') || null,
        now
      );

      if (decision === 'approved') {
        unlockReadyDownstreamTasks(workflowId, user.id, user.fullName, user.role);
      }
      recalcWorkflowHeader(workflowId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ detail: getWorkflowDetailById(workflowId) });
  });

  // POST /api/workflows/:workflowId/tasks/:taskId/execute — strictly blocks human_approval tasks
  router.post('/workflows/:workflowId/tasks/:taskId/execute', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.auth!.isDemoSession) {
      return res.status(403).json({
        error: 'Demo Mode simulation is read-only for workflow execution. Sign in with an authorised account to execute tasks.',
        code: 'DEMO_MODE_RESTRICTED',
      });
    }

    const db = ensureWorkflowDb();
    const workflowId = String(req.params.workflowId);
    const taskId = String(req.params.taskId);
    const user = req.auth!.user;

    const task = db
      .prepare('SELECT * FROM wf_tasks WHERE id = ? AND workflow_id = ? LIMIT 1')
      .get(taskId, workflowId) as Record<string, unknown> | undefined;

    if (!task) return res.status(404).json({ error: 'Workflow task not found.' });

    // Crucial rule #13: approval tasks CANNOT be completed via automated execute
    if (String(task.task_type) === 'human_approval') {
      return res.status(403).json({
        error: 'Approval tasks cannot be marked completed without a valid authorised human decision.',
        code: 'HUMAN_APPROVAL_REQUIRED',
      });
    }

    if (String(task.status) !== 'active') {
      return res.status(409).json({
        error: `Task cannot be executed in its current state (${String(task.status)}). Ensure all dependencies are completed.`,
      });
    }

    const requiredRole = String(task.assigned_role);
    if (user.role !== 'administrator' && user.role !== requiredRole) {
      return res.status(403).json({
        error: `Only ${requiredRole.replace(/_/g, ' ')} or Administrator can execute this task.`,
      });
    }

    // Double-check every dependency is completed
    const deps = JSON.parse(String(task.dependencies_json || '[]')) as string[];
    if (deps.length > 0) {
      const allTasks = db
        .prepare('SELECT task_key, status FROM wf_tasks WHERE workflow_id = ?')
        .all(workflowId) as Array<{ task_key: string; status: string }>;
      const statusMap = new Map(allTasks.map((t) => [t.task_key, t.status]));
      const unmet = deps.filter((d) => statusMap.get(d) !== 'completed');
      if (unmet.length > 0) {
        return res.status(409).json({ error: `Cannot execute yet — waiting on: ${unmet.join(', ')}.` });
      }
    }

    const now = new Date().toISOString();
    const startedMs = task.started_at ? new Date(String(task.started_at)).getTime() : Date.now();
    const actualHours = Number(Math.max(0.1, (Date.now() - startedMs) / 3600000).toFixed(1));
    const taskKey = String(task.task_key);

    let resultText = `Task executed and completed by ${user.fullName}.`;
    let eventType = 'TASK_COMPLETED';

    db.exec('BEGIN');
    try {
      if (taskKey === 'generate_po') {
        const existingPo = db
          .prepare('SELECT po_number, vendor_name FROM wf_purchase_orders WHERE workflow_id = ? LIMIT 1')
          .get(workflowId) as { po_number: string; vendor_name: string } | undefined;

        if (existingPo) {
          resultText = `Idempotent check passed — existing Purchase Order ${existingPo.po_number} (${existingPo.vendor_name}) confirmed.`;
        } else {
          const reqRow = db.prepare('SELECT * FROM wf_requests WHERE id = ? LIMIT 1').get(String(task.request_id)) as Record<string, unknown>;
          const bestQuote = db
            .prepare(
              "SELECT * FROM wf_quotations WHERE request_id = ? AND vendor_verification_status = 'verified' ORDER BY selected DESC, amount ASC LIMIT 1"
            )
            .get(String(task.request_id)) as Record<string, unknown> | undefined;

          if (!bestQuote) {
            db.exec('ROLLBACK');
            return res.status(409).json({ error: 'Cannot generate PO without at least one verified vendor quotation (POL-004).' });
          }

          const poNumber = `PO-2026-${Math.floor(2000 + Math.random() * 7999)}`;
          db.prepare(`
            INSERT INTO wf_purchase_orders (id, po_number, request_id, workflow_id, vendor_id, vendor_name, total_amount, currency, items_summary, approved_by_summary, status, issued_by_uid, issued_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Department Manager → Finance → Director', 'issued', ?, ?)
          `).run(
            crypto.randomUUID(),
            poNumber,
            String(task.request_id),
            workflowId,
            String(bestQuote.vendor_id),
            String(bestQuote.vendor_name),
            Number(bestQuote.amount),
            String(reqRow.currency || 'INR'),
            `${String(reqRow.quantity)}x ${String(reqRow.title)}`,
            user.id,
            now
          );
          resultText = `Issued simulated Purchase Order ${poNumber} to ${String(bestQuote.vendor_name)} (₹${Number(bestQuote.amount).toLocaleString('en-IN')}).`;
          eventType = 'PO_GENERATED';
        }
      } else if (taskKey === 'vendor_verification_quotes') {
        const quoteCount = db
          .prepare("SELECT COUNT(*) AS cnt FROM wf_quotations WHERE request_id = ? AND vendor_verification_status = 'verified'")
          .get(String(task.request_id)) as { cnt: number };
        resultText = `Verified ${quoteCount.cnt} compliant vendor quotation(s) under POL-004 and forwarded shortlist for Director review.`;
        eventType = 'QUOTATIONS_VERIFIED';
      } else if (taskKey === 'purchase_execution') {
        resultText = 'Delivery confirmed, inspection signed off, and goods receipt recorded.';
        eventType = 'EXECUTION_COMPLETED';
      } else if (taskKey === 'workflow_completion') {
        resultText = 'Workflow closed, budget commitment finalized, and stakeholders notified.';
        eventType = 'WORKFLOW_COMPLETED';
      }

      db.prepare(`
        UPDATE wf_tasks
        SET status = 'completed', actual_completion_at = ?, actual_hours = ?, execution_result = ?, updated_at = ?
        WHERE id = ?
      `).run(now, actualHours, resultText, now, taskId);

      db.prepare(`
        INSERT INTO wf_execution_logs (id, request_id, workflow_id, task_id, event_type, actor_uid, actor_name, actor_role, department_id, description, previous_state, new_state, policy_ref, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'completed', ?, ?)
      `).run(
        crypto.randomUUID(),
        String(task.request_id),
        workflowId,
        taskId,
        eventType,
        user.id,
        user.fullName,
        user.role,
        String(task.department_id),
        resultText,
        (JSON.parse(String(task.policy_refs_json || '[]')) as string[]).join(', ') || null,
        now
      );

      unlockReadyDownstreamTasks(workflowId, user.id, user.fullName, user.role);
      recalcWorkflowHeader(workflowId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ detail: getWorkflowDetailById(workflowId) });
  });

  // POST /api/workflows/:workflowId/tasks/:taskId/assign — reassign responsible user
  router.post('/workflows/:workflowId/tasks/:taskId/assign', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.auth!.isDemoSession) {
      return res.status(403).json({
        error: 'Demo Mode simulation cannot reassign tasks.',
        code: 'DEMO_MODE_RESTRICTED',
      });
    }
    const user = req.auth!.user;
    if (!['administrator', 'director', 'department_manager'].includes(user.role)) {
      return res.status(403).json({ error: 'Only managers, directors, or administrators can reassign workflow tasks.' });
    }
    const { assigneeUid, assigneeName } = req.body as { assigneeUid?: string; assigneeName?: string };
    if (!assigneeName || !assigneeName.trim()) {
      return res.status(400).json({ error: 'Assignee name is required.' });
    }

    const db = ensureWorkflowDb();
    const task = db
      .prepare('SELECT * FROM wf_tasks WHERE id = ? AND workflow_id = ? LIMIT 1')
      .get(String(req.params.taskId), String(req.params.workflowId)) as Record<string, unknown> | undefined;
    if (!task) return res.status(404).json({ error: 'Task not found.' });

    const now = new Date().toISOString();
    db.prepare('UPDATE wf_tasks SET assignee_uid = ?, assignee_name = ?, updated_at = ? WHERE id = ?').run(
      assigneeUid || null,
      assigneeName.trim(),
      now,
      String(task.id)
    );
    db.prepare(`
      INSERT INTO wf_execution_logs (id, request_id, workflow_id, task_id, event_type, actor_uid, actor_name, actor_role, department_id, description, previous_state, new_state, policy_ref, created_at)
      VALUES (?, ?, ?, ?, 'TASK_ASSIGNED', ?, ?, ?, ?, ?, ?, ?, NULL, ?)
    `).run(
      crypto.randomUUID(),
      String(task.request_id),
      String(task.workflow_id),
      String(task.id),
      user.id,
      user.fullName,
      user.role,
      String(task.department_id),
      `Reassigned ${String(task.title)} to ${assigneeName.trim()}.`,
      String(task.assignee_name),
      assigneeName.trim(),
      now
    );

    res.json({ detail: getWorkflowDetailById(String(req.params.workflowId)) });
  });

  // GET /api/workspace/snapshot — live role-scoped workspace data built strictly from SQLite
  router.get('/workspace/snapshot', requireAuth, (req: AuthedRequest, res: Response) => {
    const snapshot = buildWorkspaceSnapshotForUser(req.auth!.user);
    res.json(snapshot);
  });

  // POST /api/notifications/:id/read — persist read state in SQLite
  router.post('/notifications/:id/read', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.auth!.isDemoSession) {
      return res.json({ ok: true, readOnlyDemo: true });
    }
    const db = ensureWorkflowDb();
    const notifId = String(req.params.id);
    db.prepare('UPDATE wf_notifications SET read = 1 WHERE id = ?').run(notifId);
    res.json({ ok: true, id: notifId });
  });

  // POST /api/notifications/read-all — mark all visible notifications read in SQLite
  router.post('/notifications/read-all', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.auth!.isDemoSession) {
      return res.json({ ok: true, readOnlyDemo: true });
    }
    const db = ensureWorkflowDb();
    const user = req.auth!.user;
    const isGlobal = ['administrator', 'director', 'finance_manager', 'procurement_officer'].includes(user.role);
    if (isGlobal) {
      db.prepare('UPDATE wf_notifications SET read = 1 WHERE read = 0').run();
    } else {
      db.prepare('UPDATE wf_notifications SET read = 1 WHERE user_id = ? AND read = 0').run(user.id);
    }
    res.json({ ok: true });
  });

  // ── Admin-Only Demo Data Manager ───────────────────────────────────────────
  const requireAdmin = (req: AuthedRequest, res: Response): boolean => {
    if (req.auth!.user.role !== 'administrator') {
      res.status(403).json({
        error: 'Administrator permission is required to manage demo dataset records.',
        code: 'ADMIN_REQUIRED',
      });
      return false;
    }
    return true;
  };

  // GET /api/admin/demo-data/status — view per-table demo vs production record counts & integrity check
  router.get('/admin/demo-data/status', requireAuth, (req: AuthedRequest, res: Response) => {
    if (!requireAdmin(req, res)) return;
    res.json(getDemoDataStatus());
  });

  // POST /api/admin/demo-data/load — idempotent upsert of TechNova demo dataset (never overwrites non-demo rows)
  router.post('/admin/demo-data/load', requireAuth, (req: AuthedRequest, res: Response) => {
    if (!requireAdmin(req, res)) return;
    if (req.auth!.isDemoSession) {
      return res.status(403).json({
        error: 'Demo Mode simulation is read-only. Sign in with a real Administrator account to load demo data.',
        code: 'DEMO_MODE_RESTRICTED',
      });
    }
    try {
      const result = loadTechNovaDemoDataset(req.auth!.user, req.ip);
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load demo dataset.';
      res.status(500).json({ error: msg });
    }
  });

  // POST /api/admin/demo-data/reset — strictly removes ONLY is_demo = 1 dataset records
  router.post('/admin/demo-data/reset', requireAuth, (req: AuthedRequest, res: Response) => {
    if (!requireAdmin(req, res)) return;
    if (req.auth!.isDemoSession) {
      return res.status(403).json({
        error: 'Demo Mode simulation is read-only. Sign in with a real Administrator account to reset demo data.',
        code: 'DEMO_MODE_RESTRICTED',
      });
    }
    try {
      const result = resetTechNovaDemoData(req.auth!.user, req.ip);
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to reset demo dataset.';
      res.status(500).json({ error: msg });
    }
  });

  return router;
}
