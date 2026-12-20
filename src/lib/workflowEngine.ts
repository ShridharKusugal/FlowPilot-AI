import type {
  Bottleneck,
  BusinessRequest,
  Department,
  Policy,
  PolicyEvaluation,
  Recommendation,
  UserRole,
  Vendor,
  WorkflowTask,
} from '../types/domain.ts';

export interface DeterministicEvaluationResult {
  evaluations: Array<Omit<PolicyEvaluation, 'id'>>;
  requiredApprovalRoles: UserRole[];
  blocked: boolean;
  blockingReasons: string[];
  hasSufficientBudget: boolean;
  availableBudget: number;
}

/**
 * Deterministic policy rule engine enforcing POL-001 through POL-007
 * (and any custom active policies). AI agents can NEVER bypass this logic.
 */
export function evaluatePoliciesDeterministically(params: {
  request: {
    id: string;
    estimatedCost: number;
    currency: string;
    requestType: string;
    preferredVendorId?: string;
    requiredDate?: string;
  };
  department: Department | undefined;
  policies: Policy[];
  vendors: Vendor[];
  actorName: string;
  actorUid: string;
}): DeterministicEvaluationResult {
  const { request, department, policies, vendors, actorName, actorUid } = params;
  const now = new Date().toISOString();
  const cost = Number(request.estimatedCost || 0);
  const evaluations: Array<Omit<PolicyEvaluation, 'id'>> = [];
  const blockingReasons: string[] = [];
  let requiredRoles: UserRole[] = ['department_manager'];

  const activePolicies = policies.filter((p) => p.active);

  // Determine approval chain from budget threshold rules
  if (cost > 100000) {
    requiredRoles = ['department_manager', 'finance_manager', 'director'];
  } else if (cost >= 25000) {
    requiredRoles = ['department_manager', 'finance_manager'];
  } else {
    requiredRoles = ['department_manager'];
  }

  for (const pol of activePolicies) {
    if (pol.ruleType === 'budget_threshold') {
      const min = pol.thresholdMin ?? 0;
      const max = pol.thresholdMax ?? Number.MAX_SAFE_INTEGER;
      if (cost >= min && cost <= max) {
        if (pol.requiredRoles && pol.requiredRoles.length > 0) {
          requiredRoles = pol.requiredRoles;
        }
        evaluations.push({
          requestId: request.id,
          policyId: pol.id,
          policyCode: pol.code,
          policyTitle: pol.title,
          result: 'info',
          reason: `Triggered approval chain: ${requiredRoles.map((r) => r.replace('_', ' ')).join(' → ')}.`,
          evidence: `Estimated cost ${request.currency} ${cost.toLocaleString('en-IN')} falls within threshold (${min.toLocaleString('en-IN')} – ${max >= 1e12 ? 'no upper limit' : max.toLocaleString('en-IN')}).`,
          evaluatedBy: actorName,
          evaluatedByUid: actorUid,
          createdAt: now,
        });
      }
      continue;
    }

    if (pol.ruleType === 'budget_check') {
      const available = department
        ? Math.max(0, department.allocatedBudget - department.reservedBudget - department.spentBudget)
        : 0;
      if (!department) {
        evaluations.push({
          requestId: request.id,
          policyId: pol.id,
          policyCode: pol.code,
          policyTitle: pol.title,
          result: 'warning',
          reason: 'Department budget record could not be located; manual Finance review required.',
          evidence: 'No linked department ledger found.',
          evaluatedBy: actorName,
          evaluatedByUid: actorUid,
          createdAt: now,
        });
      } else if (cost <= available) {
        evaluations.push({
          requestId: request.id,
          policyId: pol.id,
          policyCode: pol.code,
          policyTitle: pol.title,
          result: 'pass',
          reason: `Department ${department.name} has sufficient available budget.`,
          evidence: `Available: ${request.currency} ${available.toLocaleString('en-IN')} · Requested: ${request.currency} ${cost.toLocaleString('en-IN')}`,
          evaluatedBy: actorName,
          evaluatedByUid: actorUid,
          createdAt: now,
        });
      } else {
        const msg = `Requested amount (${request.currency} ${cost.toLocaleString('en-IN')}) exceeds available ${department.name} budget (${request.currency} ${available.toLocaleString('en-IN')}).`;
        blockingReasons.push(msg);
        evaluations.push({
          requestId: request.id,
          policyId: pol.id,
          policyCode: pol.code,
          policyTitle: pol.title,
          result: 'fail',
          reason: msg,
          evidence: `Allocated: ${department.allocatedBudget.toLocaleString('en-IN')}, Reserved: ${department.reservedBudget.toLocaleString('en-IN')}, Spent: ${department.spentBudget.toLocaleString('en-IN')}`,
          evaluatedBy: actorName,
          evaluatedByUid: actorUid,
          createdAt: now,
        });
      }
      continue;
    }

    if (pol.ruleType === 'vendor_verification') {
      if (request.requestType !== 'procurement' && request.requestType !== 'software_license') {
        continue;
      }
      if (request.preferredVendorId) {
        const vendor = vendors.find((v) => v.id === request.preferredVendorId);
        if (!vendor || vendor.verificationStatus !== 'verified' || !vendor.active) {
          const msg = `Preferred vendor "${vendor?.name || request.preferredVendorId}" is not verified and active.`;
          blockingReasons.push(msg);
          evaluations.push({
            requestId: request.id,
            policyId: pol.id,
            policyCode: pol.code,
            policyTitle: pol.title,
            result: 'fail',
            reason: msg,
            evidence: `Status: ${vendor?.verificationStatus || 'unknown'} · Active: ${vendor?.active ? 'yes' : 'no'}`,
            evaluatedBy: actorName,
            evaluatedByUid: actorUid,
            createdAt: now,
          });
        } else {
          evaluations.push({
            requestId: request.id,
            policyId: pol.id,
            policyCode: pol.code,
            policyTitle: pol.title,
            result: 'pass',
            reason: `Vendor ${vendor.name} is registered, verified, and active.`,
            evidence: `Vendor code ${vendor.code} · Rating ${vendor.rating}/5`,
            evaluatedBy: actorName,
            evaluatedByUid: actorUid,
            createdAt: now,
          });
        }
      } else {
        const verifiedCount = vendors.filter((v) => v.verificationStatus === 'verified' && v.active).length;
        evaluations.push({
          requestId: request.id,
          policyId: pol.id,
          policyCode: pol.code,
          policyTitle: pol.title,
          result: verifiedCount > 0 ? 'pass' : 'warning',
          reason:
            verifiedCount > 0
              ? `${verifiedCount} verified active vendors eligible for procurement quotation.`
              : 'No verified active vendors currently available in registry.',
          evidence: `Procurement verification step will validate selected vendor prior to PO issuance.`,
          evaluatedBy: actorName,
          evaluatedByUid: actorUid,
          createdAt: now,
        });
      }
      continue;
    }

    if (pol.ruleType === 'po_approval_gate') {
      if (request.requestType !== 'procurement' && request.requestType !== 'software_license') {
        continue;
      }
      evaluations.push({
        requestId: request.id,
        policyId: pol.id,
        policyCode: pol.code,
        policyTitle: pol.title,
        result: 'info',
        reason: 'Purchase order generation is locked until every mandatory approval gate completes.',
        evidence: `Required gates: ${requiredRoles.map((r) => r.replace('_', ' ')).join(', ')}.`,
        evaluatedBy: actorName,
        evaluatedByUid: actorUid,
        createdAt: now,
      });
      continue;
    }

    if (pol.ruleType === 'sla_escalation') {
      const targetSla = department?.slaHours ?? 48;
      evaluations.push({
        requestId: request.id,
        policyId: pol.id,
        policyCode: pol.code,
        policyTitle: pol.title,
        result: 'pass',
        reason: `SLA escalation rule armed (${targetSla}h department target).`,
        evidence: request.requiredDate
          ? `Target delivery date: ${request.requiredDate}`
          : 'Default SLA deadline assigned automatically.',
        evaluatedBy: actorName,
        evaluatedByUid: actorUid,
        createdAt: now,
      });
    }
  }

  const availableBudget = department
    ? Math.max(0, department.allocatedBudget - department.reservedBudget - department.spentBudget)
    : 0;

  return {
    evaluations,
    requiredApprovalRoles: requiredRoles,
    blocked: blockingReasons.length > 0,
    blockingReasons,
    hasSufficientBudget: department ? cost <= availableBudget : true,
    availableBudget,
  };
}

export interface GeneratedTaskSpec {
  key: string;
  title: string;
  description: string;
  taskType: 'automated' | 'human_approval' | 'department_task';
  departmentId: string;
  assignedRole: UserRole;
  dependencies: string[];
  expectedHours: number;
  policyRefs: string[];
  order: number;
  posX: number;
  posY: number;
  initialStatus: WorkflowTask['status'];
  executionResult?: string;
}

/**
 * Generates an executable DAG workflow with parallel branches where dependencies allow.
 * For high-value procurement (> ₹1,00,000), follows the full TechNova enterprise path:
 * Validate -> Dept Manager Approval -> [Budget Verification || Vendor Verification -> Quotation Collection]
 *   -> Finance Approval -> Director Approval -> PO Generation -> Complete
 */
export function buildWorkflowDag(params: {
  request: Pick<BusinessRequest, 'requestType' | 'departmentId' | 'estimatedCost' | 'currency'>;
  requiredRoles: UserRole[];
  blocked: boolean;
  blockingReasons: string[];
}): GeneratedTaskSpec[] {
  const { request, requiredRoles, blocked, blockingReasons } = params;
  const needsFinance = requiredRoles.includes('finance_manager');
  const needsDirector = requiredRoles.includes('director');
  const isProcurement = request.requestType === 'procurement' || request.requestType === 'software_license';

  const tasks: GeneratedTaskSpec[] = [
    {
      key: 'validate_request',
      title: 'Request & Policy Validation',
      description: 'Automated structured schema check and deterministic policy rule evaluation.',
      taskType: 'automated',
      departmentId: request.departmentId,
      assignedRole: 'administrator',
      dependencies: [],
      expectedHours: 1,
      policyRefs: ['POL-001', 'POL-005'],
      order: 1,
      posX: 40,
      posY: 160,
      initialStatus: blocked ? 'blocked' : 'completed',
      executionResult: blocked
        ? `Blocked by policy engine: ${blockingReasons.join(' ')}`
        : 'All mandatory fields and deterministic policy checks passed.',
    },
    {
      key: 'mgr_approval',
      title: 'Department Manager Approval',
      description: 'Review business justification, specification accuracy, and departmental priority.',
      taskType: 'human_approval',
      departmentId: request.departmentId,
      assignedRole: 'department_manager',
      dependencies: ['validate_request'],
      expectedHours: 6,
      policyRefs: needsDirector ? ['POL-003'] : needsFinance ? ['POL-002'] : ['POL-001'],
      order: 2,
      posX: 290,
      posY: 160,
      initialStatus: blocked ? 'pending' : 'awaiting_approval',
    },
  ];

  if (isProcurement) {
    // Parallel Branch A: Finance Budget Verification
    tasks.push({
      key: 'budget_verify',
      title: 'Budget Availability Verification',
      description: 'Verify and hold available departmental budget allocation in the Finance ledger.',
      taskType: 'department_task',
      departmentId: 'FIN',
      assignedRole: 'finance_manager',
      dependencies: ['mgr_approval'],
      expectedHours: 4,
      policyRefs: ['POL-005'],
      order: 3,
      posX: 560,
      posY: 60,
      initialStatus: 'pending',
    });

    // Parallel Branch B: Vendor Verification -> Quotation Collection
    tasks.push({
      key: 'vendor_verify',
      title: 'Vendor Eligibility Check',
      description: 'Confirm registered, verified, and active vendor status in the vendor registry.',
      taskType: 'department_task',
      departmentId: 'PROC',
      assignedRole: 'procurement_officer',
      dependencies: ['mgr_approval'],
      expectedHours: 3,
      policyRefs: ['POL-004'],
      order: 4,
      posX: 560,
      posY: 260,
      initialStatus: 'pending',
    });

    tasks.push({
      key: 'vendor_quotes',
      title: 'Quotation Collection & Comparison',
      description: 'Collect mock vendor quotations, compare pricing and delivery lead times.',
      taskType: 'department_task',
      departmentId: 'PROC',
      assignedRole: 'procurement_officer',
      dependencies: ['vendor_verify'],
      expectedHours: 6,
      policyRefs: ['POL-004'],
      order: 5,
      posX: 830,
      posY: 260,
      initialStatus: 'pending',
    });

    const prePoDeps: string[] = ['budget_verify', 'vendor_quotes'];

    if (needsFinance) {
      tasks.push({
        key: 'finance_approval',
        title: 'Finance Authorisation',
        description: 'Mandatory financial sign-off for purchases at or above ₹25,000.',
        taskType: 'human_approval',
        departmentId: 'FIN',
        assignedRole: 'finance_manager',
        dependencies: ['budget_verify', 'vendor_quotes'],
        expectedHours: 8,
        policyRefs: needsDirector ? ['POL-003', 'POL-005'] : ['POL-002', 'POL-005'],
        order: 6,
        posX: 1100,
        posY: 160,
        initialStatus: 'pending',
      });
      prePoDeps.splice(0, prePoDeps.length, 'finance_approval');
    }

    if (needsDirector) {
      tasks.push({
        key: 'director_approval',
        title: 'Director Final Authorisation',
        description: 'Executive approval required for high-value requests exceeding ₹1,00,000.',
        taskType: 'human_approval',
        departmentId: 'ADM',
        assignedRole: 'director',
        dependencies: ['finance_approval'],
        expectedHours: 12,
        policyRefs: ['POL-003'],
        order: 7,
        posX: 1360,
        posY: 160,
        initialStatus: 'pending',
      });
      prePoDeps.splice(0, prePoDeps.length, 'director_approval');
    }

    tasks.push({
      key: 'generate_po',
      title: 'Generate Simulated Purchase Order',
      description: 'Issue idempotent purchase order to selected verified vendor and reserve budget.',
      taskType: 'automated',
      departmentId: 'PROC',
      assignedRole: 'procurement_officer',
      dependencies: prePoDeps,
      expectedHours: 2,
      policyRefs: ['POL-006', 'POL-004'],
      order: 8,
      posX: needsDirector ? 1620 : needsFinance ? 1360 : 1100,
      posY: 160,
      initialStatus: 'pending',
    });

    tasks.push({
      key: 'complete_workflow',
      title: 'Fulfilment & Closure',
      description: 'Notify requesting employee, finalize budget commitment, and close workflow.',
      taskType: 'automated',
      departmentId: request.departmentId,
      assignedRole: 'administrator',
      dependencies: ['generate_po'],
      expectedHours: 1,
      policyRefs: ['POL-007'],
      order: 9,
      posX: needsDirector ? 1880 : needsFinance ? 1620 : 1360,
      posY: 160,
      initialStatus: 'pending',
    });
  } else {
    tasks.push({
      key: 'dept_fulfilment',
      title: 'Department Execution',
      description: 'Execute approved request within the responsible operational department.',
      taskType: 'department_task',
      departmentId: request.departmentId === 'IT' ? 'IT' : 'ADM',
      assignedRole: needsFinance ? 'finance_manager' : 'department_manager',
      dependencies: ['mgr_approval'],
      expectedHours: 8,
      policyRefs: ['POL-007'],
      order: 3,
      posX: 560,
      posY: 160,
      initialStatus: 'pending',
    });

    if (needsFinance) {
      tasks.push({
        key: 'finance_approval',
        title: 'Finance Authorisation',
        description: 'Approve associated expenditure against departmental budget.',
        taskType: 'human_approval',
        departmentId: 'FIN',
        assignedRole: 'finance_manager',
        dependencies: ['dept_fulfilment'],
        expectedHours: 6,
        policyRefs: ['POL-002', 'POL-005'],
        order: 4,
        posX: 830,
        posY: 160,
        initialStatus: 'pending',
      });
    }

    tasks.push({
      key: 'complete_workflow',
      title: 'Verification & Closure',
      description: 'Confirm delivery and record final audit completion event.',
      taskType: 'automated',
      departmentId: request.departmentId,
      assignedRole: 'administrator',
      dependencies: [needsFinance ? 'finance_approval' : 'dept_fulfilment'],
      expectedHours: 1,
      policyRefs: ['POL-007'],
      order: 5,
      posX: needsFinance ? 1100 : 830,
      posY: 160,
      initialStatus: 'pending',
    });
  }

  return tasks;
}

/**
 * Valid workflow state machine transitions.
 */
const ALLOWED_TASK_TRANSITIONS: Record<string, string[]> = {
  pending: ['active', 'awaiting_approval', 'blocked', 'rejected'],
  active: ['completed', 'blocked', 'escalated', 'rejected'],
  awaiting_approval: ['completed', 'rejected', 'blocked', 'escalated'],
  blocked: ['active', 'pending', 'rejected'],
  escalated: ['active', 'completed', 'rejected'],
  completed: [],
  rejected: [],
};

export function canTransitionTask(from: string, to: string): boolean {
  return (ALLOWED_TASK_TRANSITIONS[from] || []).includes(to);
}

/**
 * Rule-based bottleneck detection scanning persisted workflow tasks.
 */
export function detectBottlenecksFromTasks(tasks: WorkflowTask[]): {
  bottlenecks: Array<Omit<Bottleneck, 'id'>>;
  recommendations: Array<Omit<Recommendation, 'id'>>;
} {
  const now = new Date().toISOString();
  const bottlenecks: Array<Omit<Bottleneck, 'id'>> = [];
  const taskGroups = new Map<string, { totalDelay: number; count: number; dept: string; expected: number; maxActual: number }>();

  for (const t of tasks) {
    const actual = typeof t.actualHours === 'number' ? t.actualHours : 0;
    const expected = Number(t.expectedHours || 0);
    if (actual > expected && expected > 0) {
      const delay = Number((actual - expected).toFixed(1));
      const ratio = delay / expected;
      const severity: Bottleneck['severity'] =
        ratio >= 1.5 || delay >= 12 ? 'critical' : ratio >= 0.8 || delay >= 6 ? 'high' : delay >= 3 ? 'medium' : 'low';

      bottlenecks.push({
        workflowId: t.workflowId,
        requestId: t.requestId,
        taskId: t.id,
        taskTitle: t.title,
        departmentId: t.departmentId,
        expectedHours: expected,
        actualHours: actual,
        delayHours: delay,
        severity,
        explanation: `Expected ${expected}h processing time, actual recorded time was ${actual}h (delay of ${delay}h, ${Math.round(ratio * 100)}% over SLA target).`,
        status: 'open',
        createdAt: now,
      });

      const key = `${t.departmentId}::${t.title}`;
      const existing = taskGroups.get(key) || {
        totalDelay: 0,
        count: 0,
        dept: t.departmentId,
        expected,
        maxActual: 0,
      };
      existing.totalDelay += delay;
      existing.count += 1;
      existing.maxActual = Math.max(existing.maxActual, actual);
      taskGroups.set(key, existing);
    }
  }

  const recommendations: Array<Omit<Recommendation, 'id'>> = [];
  for (const [key, g] of taskGroups.entries()) {
    const taskTitle = key.split('::')[1];
    const avgDelay = Number((g.totalDelay / g.count).toFixed(1));
    let recText = `Standardize handoff checklist and configure automated SLA reminders at 75% of the ${g.expected}h target for ${taskTitle}.`;
    let impact = `Estimated 25–35% reduction in average delay (${avgDelay}h per occurrence).`;

    if (/vendor/i.test(taskTitle)) {
      recText = `Maintain a pre-verified vendor panel with mandatory compliance documents collected during onboarding so standard orders bypass ad-hoc verification delays.`;
      impact = `Could recover up to ${avgDelay}h per procurement workflow.`;
    } else if (/quotation/i.test(taskTitle)) {
      recText = `Issue parallel RFQs automatically upon manager approval and maintain pre-negotiated rate cards for recurring IT hardware purchases.`;
      impact = `Targets cutting quotation turnaround from ${g.maxActual}h closer to ${g.expected}h.`;
    } else if (/director/i.test(taskTitle) || /approval/i.test(taskTitle)) {
      recText = `Bundle policy evaluation summaries and budget proof directly inside approval notifications, and designate backup delegates for high-value reviews.`;
      impact = `Reduces approval idle time across ${g.count} delayed instance(s).`;
    } else if (/budget/i.test(taskTitle)) {
      recText = `Enable real-time departmental ledger reservation thresholds so low-risk budget checks complete automatically without manual queue wait.`;
      impact = `Eliminates ~${avgDelay}h manual finance queue delay.`;
    }

    recommendations.push({
      departmentId: g.dept,
      title: `Reduce cycle delay in ${taskTitle}`,
      evidence: `${g.count} task execution(s) exceeded expected ${g.expected}h SLA by an average of ${avgDelay}h (peak actual: ${g.maxActual}h).`,
      recommendation: recText,
      impactEstimate: impact,
      source: 'rule_engine',
      status: 'open',
      createdAt: now,
    });
  }

  return { bottlenecks, recommendations };
}
