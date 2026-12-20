import type { WorkspaceData } from '../context/DataContext.tsx';
import type { UserProfile } from '../types/domain.ts';

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86400 * 1000).toISOString();
}

function hoursFrom(iso: string, hours: number): string {
  return new Date(new Date(iso).getTime() + hours * 3600 * 1000).toISOString();
}

/**
 * Provides an isolated in-memory TechNova Solutions workspace snapshot
 * for email/password backend sessions and Demo Mode simulation sessions
 * when a Firebase client credential is not active.
 */
export function buildLocalWorkspaceSnapshot(currentUser: UserProfile): WorkspaceData {
  const now = new Date().toISOString();

  const departments = [
    { id: 'DEV', name: 'Development', code: 'DEV', headName: 'Rohan Kulkarni', headUid: 'demo-mgr-dev', allocatedBudget: 4500000, reservedBudget: 420000, spentBudget: 1680000, slaHours: 48, active: true, createdAt: daysAgo(90), updatedAt: now },
    { id: 'FIN', name: 'Finance', code: 'FIN', headName: 'Meera Nair', headUid: 'demo-fin-01', allocatedBudget: 2200000, reservedBudget: 150000, spentBudget: 840000, slaHours: 36, active: true, createdAt: daysAgo(90), updatedAt: now },
    { id: 'PROC', name: 'Procurement', code: 'PROC', headName: 'Vikram Deshmukh', headUid: 'demo-proc-01', allocatedBudget: 3000000, reservedBudget: 280000, spentBudget: 1120000, slaHours: 48, active: true, createdAt: daysAgo(90), updatedAt: now },
    { id: 'HR', name: 'HR', code: 'HR', headName: 'Ananya Verma', headUid: 'demo-hr-01', allocatedBudget: 1800000, reservedBudget: 85000, spentBudget: 620000, slaHours: 48, active: true, createdAt: daysAgo(90), updatedAt: now },
    { id: 'IT', name: 'IT', code: 'IT', headName: 'Karthik Iyer', headUid: 'demo-it-01', allocatedBudget: 3500000, reservedBudget: 310000, spentBudget: 1450000, slaHours: 24, active: true, createdAt: daysAgo(90), updatedAt: now },
    { id: 'ADM', name: 'Administration', code: 'ADM', headName: 'Priya Menon', headUid: 'demo-dir-01', allocatedBudget: 1600000, reservedBudget: 60000, spentBudget: 540000, slaHours: 72, active: true, createdAt: daysAgo(90), updatedAt: now },
  ];

  const directory = [
    { uid: 'demo-emp-01', displayName: 'Arjun Sharma', role: 'employee' as const, departmentId: 'DEV', title: 'Senior Software Engineer', active: true, isDemo: true, updatedAt: now },
    { uid: 'demo-mgr-dev', displayName: 'Rohan Kulkarni', role: 'department_manager' as const, departmentId: 'DEV', title: 'Engineering Manager', active: true, isDemo: true, updatedAt: now },
    { uid: 'demo-fin-01', displayName: 'Meera Nair', role: 'finance_manager' as const, departmentId: 'FIN', title: 'Head of Finance', active: true, isDemo: true, updatedAt: now },
    { uid: 'demo-proc-01', displayName: 'Vikram Deshmukh', role: 'procurement_officer' as const, departmentId: 'PROC', title: 'Lead Procurement Officer', active: true, isDemo: true, updatedAt: now },
    { uid: 'demo-dir-01', displayName: 'Priya Menon', role: 'director' as const, departmentId: 'ADM', title: 'Operations Director', active: true, isDemo: true, updatedAt: now },
    { uid: 'demo-it-01', displayName: 'Karthik Iyer', role: 'department_manager' as const, departmentId: 'IT', title: 'IT Infrastructure Lead', active: true, isDemo: true, updatedAt: now },
  ];

  const policies = [
    { id: 'pol-001', code: 'POL-001', title: 'Standard Purchase Approval (Below ₹25,000)', category: 'Procurement Thresholds', description: 'All departmental purchases strictly below ₹25,000 require Department Manager approval prior to execution.', excerpt: 'Purchases below ₹25,000 require department manager approval.', ruleType: 'budget_threshold' as const, thresholdMin: 0, thresholdMax: 24999, requiredRoles: ['department_manager' as const], version: 1, active: true, documentName: 'TechNova_Procurement_Tier1_v1.pdf', createdByUid: 'system', createdAt: daysAgo(60), updatedAt: now },
    { id: 'pol-002', code: 'POL-002', title: 'Mid-Value Purchase Approval (₹25,000 – ₹1,00,000)', category: 'Procurement Thresholds', description: 'Purchases between ₹25,000 and ₹1,00,000 require sequential Department Manager and Finance Manager authorisation.', excerpt: 'Purchases between ₹25,000 and ₹1,00,000 require manager and finance approval.', ruleType: 'budget_threshold' as const, thresholdMin: 25000, thresholdMax: 100000, requiredRoles: ['department_manager' as const, 'finance_manager' as const], version: 2, active: true, documentName: 'TechNova_Procurement_Tier2_v2.pdf', createdByUid: 'system', createdAt: daysAgo(60), updatedAt: now },
    { id: 'pol-003', code: 'POL-003', title: 'High-Value Capital Approval (Above ₹1,00,000)', category: 'Procurement Thresholds', description: 'Purchases exceeding ₹1,00,000 require three-tier authorisation: Department Manager, Finance Manager, and Director approval.', excerpt: 'Purchases exceeding ₹1,00,000 require manager, finance and director approval.', ruleType: 'budget_threshold' as const, thresholdMin: 100001, thresholdMax: 999999999, requiredRoles: ['department_manager' as const, 'finance_manager' as const, 'director' as const], version: 3, active: true, documentName: 'TechNova_Capital_Approval_v3.pdf', createdByUid: 'system', createdAt: daysAgo(60), updatedAt: now },
    { id: 'pol-004', code: 'POL-004', title: 'Verified Vendor Mandate', category: 'Vendor Governance', description: 'Only registered, compliance-verified, and active vendors may receive RFQs or purchase orders.', excerpt: 'Only registered and verified vendors can be used.', ruleType: 'vendor_verification' as const, thresholdMin: 0, thresholdMax: 999999999, requiredRoles: ['procurement_officer' as const], version: 2, active: true, documentName: 'TechNova_Vendor_Compliance_v2.pdf', createdByUid: 'system', createdAt: daysAgo(60), updatedAt: now },
    { id: 'pol-005', code: 'POL-005', title: 'Departmental Budget Availability Rule', category: 'Financial Control', description: 'Every expenditure request must have sufficient unreserved budget available in the requesting department ledger.', excerpt: 'A purchase must have sufficient available department budget.', ruleType: 'budget_check' as const, thresholdMin: 0, thresholdMax: 999999999, requiredRoles: ['finance_manager' as const], version: 1, active: true, documentName: 'TechNova_Budget_Control_v1.pdf', createdByUid: 'system', createdAt: daysAgo(60), updatedAt: now },
    { id: 'pol-006', code: 'POL-006', title: 'Purchase Order Release Gate', category: 'Financial Control', description: 'All purchase orders must be generated exclusively after every mandatory approval stage completes.', excerpt: 'All purchase orders must be generated only after required approvals.', ruleType: 'po_approval_gate' as const, thresholdMin: 0, thresholdMax: 999999999, requiredRoles: ['procurement_officer' as const, 'finance_manager' as const], version: 1, active: true, documentName: 'TechNova_PO_Release_Policy_v1.pdf', createdByUid: 'system', createdAt: daysAgo(60), updatedAt: now },
    { id: 'pol-007', code: 'POL-007', title: 'SLA Breach & Escalation Policy', category: 'Operational Governance', description: 'Tasks exceeding their expected processing SLA are automatically flagged as overdue bottlenecks and escalated.', excerpt: 'Requests exceeding their expected processing SLA must be escalated.', ruleType: 'sla_escalation' as const, thresholdMin: 0, thresholdMax: 999999999, requiredRoles: ['director' as const], version: 1, active: true, documentName: 'TechNova_SLA_Escalation_v1.pdf', createdByUid: 'system', createdAt: daysAgo(60), updatedAt: now },
  ];

  const vendors = [
    { id: 'vnd-apex', code: 'VND-001', name: 'Apex Enterprise Hardware Pvt Ltd', category: 'IT Hardware', contactName: 'Siddharth Rao', contactEmail: 'orders@apexhardware.example', phone: '+91 80 4120 8821', verificationStatus: 'verified' as const, registrationStatus: 'registered' as const, active: true, rating: 4.8, totalOrders: 14, notes: 'Preferred Dell/Lenovo enterprise partner.', createdAt: daysAgo(75), updatedAt: now },
    { id: 'vnd-nexus', code: 'VND-002', name: 'Nexus IT Systems India', category: 'IT Hardware', contactName: 'Kavita Desai', contactEmail: 'enterprise@nexusit.example', phone: '+91 22 6711 3900', verificationStatus: 'verified' as const, registrationStatus: 'registered' as const, active: true, rating: 4.6, totalOrders: 9, notes: 'Authorized HP/Apple corporate reseller.', createdAt: daysAgo(75), updatedAt: now },
    { id: 'vnd-cloudstack', code: 'VND-003', name: 'CloudScale SaaS Solutions', category: 'Software & Cloud', contactName: 'Rajeev Bhat', contactEmail: 'billing@cloudscale.example', phone: '+91 80 2299 4412', verificationStatus: 'verified' as const, registrationStatus: 'registered' as const, active: true, rating: 4.9, totalOrders: 18, notes: 'Annual SaaS licensing and cloud credits.', createdAt: daysAgo(75), updatedAt: now },
    { id: 'vnd-vertex', code: 'VND-004', name: 'Vertex Workspace Interiors', category: 'Facilities', contactName: 'Neha Kapoor', contactEmail: 'projects@vertexspace.example', phone: '+91 11 4501 7788', verificationStatus: 'verified' as const, registrationStatus: 'registered' as const, active: true, rating: 4.5, totalOrders: 6, notes: 'Ergonomic seating and workspace cabling.', createdAt: daysAgo(75), updatedAt: now },
    { id: 'vnd-meridian', code: 'VND-005', name: 'Meridian QuickTech Supplies', category: 'IT Hardware', contactName: 'Aman Gill', contactEmail: 'sales@meridianquick.example', phone: '+91 40 3100 9120', verificationStatus: 'pending' as const, registrationStatus: 'registered' as const, active: true, rating: 3.9, totalOrders: 0, notes: 'Pending GST & ISO compliance verification.', createdAt: daysAgo(75), updatedAt: now },
    { id: 'vnd-orbit', code: 'VND-006', name: 'Orbit Traders (Unverified)', category: 'General Supplies', contactName: 'Tarun Shah', contactEmail: 'info@orbittraders.example', phone: '+91 20 8821 0014', verificationStatus: 'rejected' as const, registrationStatus: 'unregistered' as const, active: false, rating: 2.1, totalOrders: 0, notes: 'Blocked under POL-004.', createdAt: daysAgo(75), updatedAt: now },
  ];

  const seeds = [
    { id: 'req-d01', num: 'REQ-2026-0001', title: 'Developer Workstations Q1 Batch', type: 'procurement' as const, dept: 'DEV', deptName: 'Development', cost: 420000, status: 'completed' as const, priority: 'high' as const, daysBack: 28, requester: 'Arjun Sharma', requesterUid: 'demo-emp-01', qty: 7, specs: '16GB RAM, 512GB SSD', vendorDelay: 8, approvalDelay: 10 },
    { id: 'req-d02', num: 'REQ-2026-0002', title: 'Cloud Observability Annual Renewal', type: 'software_license' as const, dept: 'IT', deptName: 'IT', cost: 285000, status: 'completed' as const, priority: 'high' as const, daysBack: 26, requester: 'Karthik Iyer', requesterUid: 'demo-it-01', qty: 1, specs: 'Enterprise APM 150 hosts', vendorDelay: 4, approvalDelay: 14 },
    { id: 'req-d03', num: 'REQ-2026-0003', title: 'Ergonomic Seating Upgrade', type: 'procurement' as const, dept: 'ADM', deptName: 'Administration', cost: 145000, status: 'completed' as const, priority: 'medium' as const, daysBack: 24, requester: 'Priya Menon', requesterUid: 'demo-dir-01', qty: 12, specs: 'Mesh lumbar chairs', vendorDelay: 7, approvalDelay: 9 },
    { id: 'req-d04', num: 'REQ-2026-0004', title: 'CI/CD Build Server Blades', type: 'procurement' as const, dept: 'DEV', deptName: 'Development', cost: 510000, status: 'completed' as const, priority: 'critical' as const, daysBack: 22, requester: 'Arjun Sharma', requesterUid: 'demo-emp-01', qty: 2, specs: '64-core Xeon, 128GB ECC', vendorDelay: 9, approvalDelay: 16 },
    { id: 'req-d05', num: 'REQ-2026-0005', title: 'VPN Gateway Redundancy Nodes', type: 'procurement' as const, dept: 'IT', deptName: 'IT', cost: 165000, status: 'awaiting_approval' as const, priority: 'high' as const, daysBack: 7, requester: 'Karthik Iyer', requesterUid: 'demo-it-01', qty: 2, specs: 'Dual-WAN firewall appliances' },
    { id: 'req-d06', num: 'REQ-2026-0006', title: 'Recruitment Platform Credits', type: 'software_license' as const, dept: 'HR', deptName: 'HR', cost: 54000, status: 'awaiting_approval' as const, priority: 'medium' as const, daysBack: 6, requester: 'Ananya Verma', requesterUid: 'demo-hr-01', qty: 1, specs: '500 sourcing credits' },
    { id: 'req-d07', num: 'REQ-2026-0007', title: 'Finance External Tax Audit Advisory', type: 'procurement' as const, dept: 'FIN', deptName: 'Finance', cost: 130000, status: 'awaiting_approval' as const, priority: 'high' as const, daysBack: 4, requester: 'Meera Nair', requesterUid: 'demo-fin-01', qty: 1, specs: 'FY26 statutory filing support' },
    { id: 'req-d08', num: 'REQ-2026-0008', title: 'UPS Battery Bank Replacement', type: 'procurement' as const, dept: 'IT', deptName: 'IT', cost: 215000, status: 'escalated' as const, priority: 'critical' as const, daysBack: 8, requester: 'Karthik Iyer', requesterUid: 'demo-it-01', qty: 4, specs: 'Online 10kVA battery packs', vendorDelay: 14 },
    { id: 'req-d09', num: 'REQ-2026-0009', title: 'Annual Compliance Training Portal', type: 'software_license' as const, dept: 'HR', deptName: 'HR', cost: 76000, status: 'in_progress' as const, priority: 'medium' as const, daysBack: 5, requester: 'Ananya Verma', requesterUid: 'demo-hr-01', qty: 1, specs: '120 learner seats' },
    { id: 'req-d10', num: 'REQ-2026-0010', title: 'Dual-Monitor Arms for QA Lab', type: 'procurement' as const, dept: 'DEV', deptName: 'Development', cost: 22500, status: 'completed' as const, priority: 'low' as const, daysBack: 14, requester: 'Arjun Sharma', requesterUid: 'demo-emp-01', qty: 15, specs: 'Gas-spring dual VESA mounts' },
  ];

  // Role-scope visibility cleanly mirrors backend RBAC rules
  const isGlobal = ['administrator', 'director', 'finance_manager', 'procurement_officer'].includes(currentUser.role);
  const visibleSeeds = isGlobal
    ? seeds
    : currentUser.role === 'department_manager'
      ? seeds.filter((s) => s.dept === currentUser.departmentId || s.requesterUid === currentUser.uid)
      : seeds.filter((s) => s.requesterUid === currentUser.uid || s.dept === currentUser.departmentId);

  const requests = visibleSeeds.map((r) => {
    const createdAt = daysAgo(r.daysBack);
    return {
      id: r.id,
      requestNumber: r.num,
      title: r.title,
      description: `${r.title} requested by ${r.requester} for the ${r.deptName} department.`,
      requestType: r.type,
      departmentId: r.dept,
      departmentName: r.deptName,
      requesterUid: r.requesterUid,
      requesterName: r.requester,
      priority: r.priority,
      status: r.status,
      estimatedCost: r.cost,
      currency: 'INR',
      quantity: r.qty,
      itemSpecs: r.specs,
      requiredDate: hoursFrom(createdAt, 168).slice(0, 10),
      workflowId: `wf-${r.id}`,
      slaDeadline: hoursFrom(createdAt, 72),
      isDemo: true,
      createdAt,
      updatedAt: hoursFrom(createdAt, 12),
    };
  });

  const workflows = requests.map((r) => ({
    id: `wf-${r.id}`,
    workflowNumber: r.requestNumber.replace('REQ-', 'WF-'),
    requestId: r.id,
    requestNumber: r.requestNumber,
    name: r.title,
    departmentId: r.departmentId,
    ownerUid: r.requesterUid,
    status: (r.status === 'in_progress' ? 'active' : r.status) as WorkspaceData['workflows'][number]['status'],
    currentStage: r.status === 'completed' ? 'Completed' : r.status === 'awaiting_approval' ? 'Pending Approval' : r.status === 'escalated' ? 'Escalated — SLA Breach' : 'Vendor Verification',
    totalTasks: r.estimatedCost > 100000 ? 9 : 7,
    completedTasks: r.status === 'completed' ? (r.estimatedCost > 100000 ? 9 : 7) : 2,
    slaDeadline: r.slaDeadline,
    isDemo: true,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));

  const approvals = requests
    .filter((r) => r.status === 'awaiting_approval')
    .map((r) => ({
      id: `apr-${r.id}`,
      workflowId: `wf-${r.id}`,
      taskId: `task-apr-${r.id}`,
      requestId: r.id,
      requestNumber: r.requestNumber,
      requestTitle: r.title,
      departmentId: r.departmentId,
      requesterUid: r.requesterUid,
      estimatedCost: r.estimatedCost,
      currency: 'INR',
      requiredRole: (r.estimatedCost > 100000 ? 'finance_manager' : 'department_manager') as UserProfile['role'],
      stageName: r.estimatedCost > 100000 ? 'Finance Authorisation' : 'Department Manager Approval',
      stageOrder: 1,
      status: 'pending' as const,
      policyRefs: [r.estimatedCost > 100000 ? 'POL-003' : 'POL-002', 'POL-005'],
      createdAt: r.createdAt,
      updatedAt: now,
    }));

  const workflowTasks = requests.map((r, idx) => ({
    id: `task-vv-${r.id}`,
    workflowId: `wf-${r.id}`,
    requestId: r.id,
    key: r.status === 'awaiting_approval' ? 'finance_approval' : 'vendor_verify',
    title: r.status === 'awaiting_approval' ? 'Finance Authorisation' : 'Vendor Eligibility Check',
    description: 'Review compliance status and SLA target.',
    taskType: (r.status === 'awaiting_approval' ? 'human_approval' : 'department_task') as 'human_approval' | 'department_task',
    departmentId: r.status === 'awaiting_approval' ? 'FIN' : 'PROC',
    assignedRole: (r.status === 'awaiting_approval' ? 'finance_manager' : 'procurement_officer') as UserProfile['role'],
    assigneeName: r.status === 'awaiting_approval' ? 'Meera Nair' : 'Vikram Deshmukh',
    dependencies: [],
    status: (r.status === 'completed' ? 'completed' : r.status === 'escalated' ? 'escalated' : 'awaiting_approval') as WorkspaceData['workflowTasks'][number]['status'],
    expectedHours: 3,
    actualHours: idx % 2 === 0 ? 8 : 3,
    slaDeadline: r.slaDeadline,
    policyRefs: ['POL-004'],
    order: 2,
    posX: 290,
    posY: 160,
    createdAt: r.createdAt,
    updatedAt: now,
  }));

  const executionLogs = requests.map((r) => ({
    id: `log-${r.id}`,
    requestId: r.id,
    workflowId: `wf-${r.id}`,
    eventType: r.status === 'completed' ? 'WORKFLOW_COMPLETED' : r.status === 'escalated' ? 'WORKFLOW_ESCALATED' : 'APPROVAL_REQUESTED',
    actorUid: r.requesterUid,
    actorName: r.requesterName,
    actorRole: 'employee',
    departmentId: r.departmentId,
    description: `${r.requestNumber} (${r.title}) — current state: ${r.status.replace('_', ' ')}.`,
    previousState: 'submitted',
    newState: r.status,
    policyRef: r.estimatedCost > 100000 ? 'POL-003, POL-005' : 'POL-002',
    createdAt: r.updatedAt,
  }));

  const bottlenecks = [
    { id: 'bn-001', workflowId: 'wf-req-d01', requestId: 'req-d01', taskId: 'task-vv-req-d01', taskTitle: 'Vendor Eligibility Check', departmentId: 'PROC', expectedHours: 3, actualHours: 8, delayHours: 5, severity: 'high' as const, explanation: 'Expected 3h processing time, actual recorded time was 8h (delay of 5h).', status: 'open' as const, createdAt: daysAgo(14) },
    { id: 'bn-002', workflowId: 'wf-req-d08', requestId: 'req-d08', taskId: 'task-vv-req-d08', taskTitle: 'Vendor Eligibility Check', departmentId: 'PROC', expectedHours: 3, actualHours: 14, delayHours: 11, severity: 'critical' as const, explanation: 'Expected 3h processing time, actual recorded time was 14h (delay of 11h).', status: 'open' as const, createdAt: daysAgo(6) },
  ];

  const recommendations = [
    { id: 'rec-001', bottleneckId: 'bn-001', departmentId: 'PROC', title: 'Maintain a pre-verified vendor panel for repeat IT hardware orders', evidence: 'Vendor Eligibility Check exceeded its 3h target across recorded procurement workflows.', recommendation: 'Verify GST and ISO docs during onboarding so verified vendors skip manual re-checks.', impactEstimate: 'Recover 5–8 hours per high-value procurement request.', source: 'rule_engine' as const, status: 'open' as const, createdAt: daysAgo(5) },
  ];

  return {
    settings: {
      orgName: 'TechNova Solutions',
      tagline: 'From Business Intent to Intelligent Execution.',
      currency: 'INR',
      slaDefaultHours: 48,
      demoSeeded: true,
      autoEscalate: true,
      requireVendorVerification: true,
      updatedAt: now,
    },
    departments,
    policies,
    policyVersions: [],
    policyEvaluations: [],
    vendors,
    quotations: [],
    requests,
    workflows,
    workflowTasks,
    approvals,
    purchaseOrders: [],
    notifications: [
      {
        id: 'notif-local-welcome',
        recipientUid: currentUser.uid,
        title: `Signed in as ${currentUser.displayName}`,
        message: `Role active: ${currentUser.role.replace(/_/g, ' ')}. Workspace views are scoped to your authenticated session.`,
        type: 'info',
        read: false,
        createdAt: now,
      },
    ],
    executionLogs,
    bottlenecks,
    recommendations,
    templates: [
      { id: 'tpl-proc-high', name: 'High-Value Procurement (Three-Tier)', requestType: 'procurement', departmentId: 'PROC', description: 'Manager → Budget & Vendor Checks → Quotations → Finance → Director → PO.', stagesCount: 9, slaHours: 72, active: true, createdAt: daysAgo(60), updatedAt: now },
      { id: 'tpl-proc-std', name: 'Standard Procurement', requestType: 'procurement', departmentId: 'PROC', description: 'Manager → Budget & Vendor Verification → Finance → PO.', stagesCount: 7, slaHours: 48, active: true, createdAt: daysAgo(60), updatedAt: now },
    ],
    directory,
    usersPrivate: [],
  };
}
