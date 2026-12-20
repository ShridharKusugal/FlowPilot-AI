import { doc, writeBatch } from 'firebase/firestore';
import { db } from './firebase.ts';

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86400 * 1000).toISOString();
}

function hoursFrom(iso: string, hours: number): string {
  return new Date(new Date(iso).getTime() + hours * 3600 * 1000).toISOString();
}

/**
 * Seeds realistic TechNova Solutions mock organisational data in Firestore.
 * Guarded by explicit user action (button click) and org_settings/default.demoSeeded.
 */
export async function seedTechNovaDemoData(adminUid: string, adminName: string) {
  const now = new Date().toISOString();
  const batch = writeBatch(db);

  // 1. Organisation Settings
  batch.set(doc(db, 'org_settings', 'default'), {
    orgName: 'TechNova Solutions',
    tagline: 'From Business Intent to Intelligent Execution.',
    currency: 'INR',
    slaDefaultHours: 48,
    demoSeeded: true,
    autoEscalate: true,
    requireVendorVerification: true,
    updatedAt: now,
  });

  // 2. Departments (6)
  const depts = [
    { id: 'DEV', name: 'Development', code: 'DEV', headName: 'Rohan Kulkarni', headUid: 'demo-mgr-dev', allocatedBudget: 4500000, reservedBudget: 420000, spentBudget: 1680000, slaHours: 48 },
    { id: 'FIN', name: 'Finance', code: 'FIN', headName: 'Meera Nair', headUid: 'demo-fin-01', allocatedBudget: 2200000, reservedBudget: 150000, spentBudget: 840000, slaHours: 36 },
    { id: 'PROC', name: 'Procurement', code: 'PROC', headName: 'Vikram Deshmukh', headUid: 'demo-proc-01', allocatedBudget: 3000000, reservedBudget: 280000, spentBudget: 1120000, slaHours: 48 },
    { id: 'HR', name: 'HR', code: 'HR', headName: 'Ananya Verma', headUid: 'demo-hr-01', allocatedBudget: 1800000, reservedBudget: 85000, spentBudget: 620000, slaHours: 48 },
    { id: 'IT', name: 'IT', code: 'IT', headName: 'Karthik Iyer', headUid: 'demo-it-01', allocatedBudget: 3500000, reservedBudget: 310000, spentBudget: 1450000, slaHours: 24 },
    { id: 'ADM', name: 'Administration', code: 'ADM', headName: 'Priya Menon', headUid: 'demo-dir-01', allocatedBudget: 1600000, reservedBudget: 60000, spentBudget: 540000, slaHours: 72 },
  ];
  for (const d of depts) {
    batch.set(doc(db, 'departments', d.id), { ...d, active: true, createdAt: daysAgo(90), updatedAt: now });
  }

  // 3. Team Directory (non-PII mock personas)
  const dir = [
    { uid: 'demo-emp-01', displayName: 'Arjun Sharma', role: 'employee', departmentId: 'DEV', title: 'Senior Software Engineer' },
    { uid: 'demo-mgr-dev', displayName: 'Rohan Kulkarni', role: 'department_manager', departmentId: 'DEV', title: 'Engineering Manager' },
    { uid: 'demo-fin-01', displayName: 'Meera Nair', role: 'finance_manager', departmentId: 'FIN', title: 'Head of Finance' },
    { uid: 'demo-proc-01', displayName: 'Vikram Deshmukh', role: 'procurement_officer', departmentId: 'PROC', title: 'Lead Procurement Officer' },
    { uid: 'demo-dir-01', displayName: 'Priya Menon', role: 'director', departmentId: 'ADM', title: 'Operations Director' },
    { uid: 'demo-it-01', displayName: 'Karthik Iyer', role: 'department_manager', departmentId: 'IT', title: 'IT Infrastructure Lead' },
  ];
  for (const m of dir) {
    batch.set(doc(db, 'user_directory', m.uid), { ...m, active: true, isDemo: true, updatedAt: now });
  }

  // 4. Policies (POL-001 to POL-007)
  const policies = [
    {
      id: 'pol-001',
      code: 'POL-001',
      title: 'Standard Purchase Approval (Below ₹25,000)',
      category: 'Procurement Thresholds',
      description: 'All departmental purchases with an estimated total cost strictly below ₹25,000 require Department Manager approval prior to execution. Automated vendor checks apply when purchasing through the vendor registry.',
      excerpt: 'Purchases below ₹25,000 require department manager approval.',
      ruleType: 'budget_threshold',
      thresholdMin: 0,
      thresholdMax: 24999,
      requiredRoles: ['department_manager'],
      version: 1,
      documentName: 'TechNova_Procurement_Tier1_v1.pdf',
    },
    {
      id: 'pol-002',
      code: 'POL-002',
      title: 'Mid-Value Purchase Approval (₹25,000 – ₹1,00,000)',
      category: 'Procurement Thresholds',
      description: 'Purchases between ₹25,000 and ₹1,00,000 (inclusive) require sequential Department Manager approval followed by Finance Manager authorisation after verifying available budget allocation.',
      excerpt: 'Purchases between ₹25,000 and ₹1,00,000 require manager and finance approval.',
      ruleType: 'budget_threshold',
      thresholdMin: 25000,
      thresholdMax: 100000,
      requiredRoles: ['department_manager', 'finance_manager'],
      version: 2,
      documentName: 'TechNova_Procurement_Tier2_v2.pdf',
    },
    {
      id: 'pol-003',
      code: 'POL-003',
      title: 'High-Value Capital Approval (Above ₹1,00,000)',
      category: 'Procurement Thresholds',
      description: 'Any purchase or contract exceeding ₹1,00,000 requires three-tier human authorisation: Department Manager approval, Finance Manager authorisation, and final Director approval. Competitive vendor quotations are mandatory.',
      excerpt: 'Purchases exceeding ₹1,00,000 require manager, finance and director approval.',
      ruleType: 'budget_threshold',
      thresholdMin: 100001,
      thresholdMax: 999999999,
      requiredRoles: ['department_manager', 'finance_manager', 'director'],
      version: 3,
      documentName: 'TechNova_Capital_Approval_v3.pdf',
    },
    {
      id: 'pol-004',
      code: 'POL-004',
      title: 'Verified Vendor Mandate',
      category: 'Vendor Governance',
      description: 'Only registered, compliance-verified, and active vendors in the TechNova vendor registry may receive RFQs or purchase orders. Unverified or suspended vendors are blocked automatically by the policy engine.',
      excerpt: 'Only registered and verified vendors can be used.',
      ruleType: 'vendor_verification',
      thresholdMin: 0,
      thresholdMax: 999999999,
      requiredRoles: ['procurement_officer'],
      version: 2,
      documentName: 'TechNova_Vendor_Compliance_v2.pdf',
    },
    {
      id: 'pol-005',
      code: 'POL-005',
      title: 'Departmental Budget Availability Rule',
      category: 'Financial Control',
      description: 'Every expenditure request must have sufficient unreserved budget available in the requesting department ledger (Allocated minus Reserved minus Spent). Budget is reserved only after authorisation.',
      excerpt: 'A purchase must have sufficient available department budget.',
      ruleType: 'budget_check',
      thresholdMin: 0,
      thresholdMax: 999999999,
      requiredRoles: ['finance_manager'],
      version: 1,
      documentName: 'TechNova_Budget_Control_v1.pdf',
    },
    {
      id: 'pol-006',
      code: 'POL-006',
      title: 'Purchase Order Release Gate',
      category: 'Financial Control',
      description: 'All purchase orders must be generated exclusively after every mandatory approval stage completes. Duplicate purchase order issuance for the same workflow is blocked by idempotency keys.',
      excerpt: 'All purchase orders must be generated only after required approvals.',
      ruleType: 'po_approval_gate',
      thresholdMin: 0,
      thresholdMax: 999999999,
      requiredRoles: ['procurement_officer', 'finance_manager'],
      version: 1,
      documentName: 'TechNova_PO_Release_Policy_v1.pdf',
    },
    {
      id: 'pol-007',
      code: 'POL-007',
      title: 'SLA Breach & Escalation Policy',
      category: 'Operational Governance',
      description: 'Tasks exceeding their expected processing SLA are automatically flagged as overdue bottlenecks and escalated to the department head and operations director for corrective tracking.',
      excerpt: 'Requests exceeding their expected processing SLA must be escalated.',
      ruleType: 'sla_escalation',
      thresholdMin: 0,
      thresholdMax: 999999999,
      requiredRoles: ['director'],
      version: 1,
      documentName: 'TechNova_SLA_Escalation_v1.pdf',
    },
  ];
  for (const p of policies) {
    batch.set(doc(db, 'policies', p.id), {
      ...p,
      active: true,
      createdByUid: adminUid,
      createdAt: daysAgo(60),
      updatedAt: now,
    });
    batch.set(doc(db, 'policy_versions', `pver-${p.id}-v${p.version}`), {
      policyId: p.id,
      code: p.code,
      version: p.version,
      title: p.title,
      description: p.description,
      changedByUid: adminUid,
      changedByName: adminName,
      createdAt: daysAgo(30),
    });
  }

  // 5. Vendors (6 realistic mock vendors: 4 verified, 1 pending, 1 rejected)
  const vendors = [
    { id: 'vnd-apex', code: 'VND-001', name: 'Apex Enterprise Hardware Pvt Ltd', category: 'IT Hardware', contactName: 'Siddharth Rao', contactEmail: 'orders@apexhardware.example', phone: '+91 80 4120 8821', verificationStatus: 'verified', registrationStatus: 'registered', active: true, rating: 4.8, totalOrders: 14, notes: 'Preferred Dell/Lenovo enterprise partner. 5-7 day SLA.' },
    { id: 'vnd-nexus', code: 'VND-002', name: 'Nexus IT Systems India', category: 'IT Hardware', contactName: 'Kavita Desai', contactEmail: 'enterprise@nexusit.example', phone: '+91 22 6711 3900', verificationStatus: 'verified', registrationStatus: 'registered', active: true, rating: 4.6, totalOrders: 9, notes: 'Authorized HP/Apple corporate reseller.' },
    { id: 'vnd-cloudstack', code: 'VND-003', name: 'CloudScale SaaS Solutions', category: 'Software & Cloud', contactName: 'Rajeev Bhat', contactEmail: 'billing@cloudscale.example', phone: '+91 80 2299 4412', verificationStatus: 'verified', registrationStatus: 'registered', active: true, rating: 4.9, totalOrders: 18, notes: 'Annual SaaS licensing and cloud credits.' },
    { id: 'vnd-vertex', code: 'VND-004', name: 'Vertex Workspace Interiors', category: 'Facilities', contactName: 'Neha Kapoor', contactEmail: 'projects@vertexspace.example', phone: '+91 11 4501 7788', verificationStatus: 'verified', registrationStatus: 'registered', active: true, rating: 4.5, totalOrders: 6, notes: 'Ergonomic chairs, standing desks, and cabling.' },
    { id: 'vnd-meridian', code: 'VND-005', name: 'Meridian QuickTech Supplies', category: 'IT Hardware', contactName: 'Aman Gill', contactEmail: 'sales@meridianquick.example', phone: '+91 40 3100 9120', verificationStatus: 'pending', registrationStatus: 'registered', active: true, rating: 3.9, totalOrders: 0, notes: 'Pending GST & ISO compliance verification.' },
    { id: 'vnd-orbit', code: 'VND-006', name: 'Orbit Traders (Unverified)', category: 'General Supplies', contactName: 'Tarun Shah', contactEmail: 'info@orbittraders.example', phone: '+91 20 8821 0014', verificationStatus: 'rejected', registrationStatus: 'unregistered', active: false, rating: 2.1, totalOrders: 0, notes: 'Failed compliance audit; blocked under POL-004.' },
  ];
  for (const v of vendors) {
    batch.set(doc(db, 'vendors', v.id), { ...v, createdAt: daysAgo(75), updatedAt: now });
  }

  // 6. Workflow Templates (4)
  const templates = [
    { id: 'tpl-proc-high', name: 'High-Value Procurement (Three-Tier)', requestType: 'procurement', departmentId: 'PROC', description: 'Manager → Parallel Budget & Vendor Verification → Quotations → Finance → Director → PO.', stagesCount: 9, slaHours: 72, active: true },
    { id: 'tpl-proc-std', name: 'Standard Procurement', requestType: 'procurement', departmentId: 'PROC', description: 'Manager → Budget & Vendor Verification → Finance → PO issuance.', stagesCount: 7, slaHours: 48, active: true },
    { id: 'tpl-software', name: 'Software License Provisioning', requestType: 'software_license', departmentId: 'IT', description: 'Manager → Security & Vendor Check → Finance → License Allocation.', stagesCount: 6, slaHours: 36, active: true },
    { id: 'tpl-it-access', name: 'IT Access & Infrastructure', requestType: 'it_access', departmentId: 'IT', description: 'Manager Approval → IT Provisioning → Audit Closure.', stagesCount: 4, slaHours: 24, active: true },
  ];
  for (const t of templates) {
    batch.set(doc(db, 'workflow_templates', t.id), { ...t, createdAt: daysAgo(60), updatedAt: now });
  }

  // 7. 20 Realistic Historical & Active Requests with Workflows, Tasks, Approvals, Logs, POs
  const requestSeeds: Array<{
    id: string;
    num: string;
    title: string;
    type: string;
    dept: string;
    deptName: string;
    cost: number;
    status: string;
    priority: string;
    daysBack: number;
    requester: string;
    qty: number;
    specs: string;
    vendorDelay?: number;
    approvalDelay?: number;
    poNum?: string;
    vendorId?: string;
    vendorName?: string;
  }> = [
    { id: 'req-d01', num: 'REQ-2026-0001', title: 'Developer Workstations Q1 Batch', type: 'procurement', dept: 'DEV', deptName: 'Development', cost: 420000, status: 'completed', priority: 'high', daysBack: 28, requester: 'Arjun Sharma', qty: 7, specs: '16GB RAM, 512GB SSD', vendorDelay: 8, approvalDelay: 10, poNum: 'PO-2026-1901', vendorId: 'vnd-apex', vendorName: 'Apex Enterprise Hardware Pvt Ltd' },
    { id: 'req-d02', num: 'REQ-2026-0002', title: 'Cloud Observability Annual Renewal', type: 'software_license', dept: 'IT', deptName: 'IT', cost: 285000, status: 'completed', priority: 'high', daysBack: 26, requester: 'Karthik Iyer', qty: 1, specs: 'Enterprise APM 150 hosts', vendorDelay: 4, approvalDelay: 14, poNum: 'PO-2026-1902', vendorId: 'vnd-cloudstack', vendorName: 'CloudScale SaaS Solutions' },
    { id: 'req-d03', num: 'REQ-2026-0003', title: 'Ergonomic Seating Upgrade', type: 'procurement', dept: 'ADM', deptName: 'Administration', cost: 145000, status: 'completed', priority: 'medium', daysBack: 24, requester: 'Priya Menon', qty: 12, specs: 'Mesh lumbar chairs', vendorDelay: 7, approvalDelay: 9, poNum: 'PO-2026-1903', vendorId: 'vnd-vertex', vendorName: 'Vertex Workspace Interiors' },
    { id: 'req-d04', num: 'REQ-2026-0004', title: 'CI/CD Build Server Blades', type: 'procurement', dept: 'DEV', deptName: 'Development', cost: 510000, status: 'completed', priority: 'critical', daysBack: 22, requester: 'Arjun Sharma', qty: 2, specs: '64-core Xeon, 128GB ECC', vendorDelay: 9, approvalDelay: 16, poNum: 'PO-2026-1904', vendorId: 'vnd-nexus', vendorName: 'Nexus IT Systems India' },
    { id: 'req-d05', num: 'REQ-2026-0005', title: 'HR Onboarding Kit Restock', type: 'procurement', dept: 'HR', deptName: 'HR', cost: 38000, status: 'completed', priority: 'low', daysBack: 20, requester: 'Ananya Verma', qty: 25, specs: 'Notebooks, badges, welcome packs', poNum: 'PO-2026-1905', vendorId: 'vnd-vertex', vendorName: 'Vertex Workspace Interiors' },
    { id: 'req-d06', num: 'REQ-2026-0006', title: 'Figma Enterprise Seat Expansion', type: 'software_license', dept: 'DEV', deptName: 'Development', cost: 68000, status: 'completed', priority: 'medium', daysBack: 19, requester: 'Rohan Kulkarni', qty: 10, specs: 'Annual Organization seats', poNum: 'PO-2026-1906', vendorId: 'vnd-cloudstack', vendorName: 'CloudScale SaaS Solutions' },
    { id: 'req-d07', num: 'REQ-2026-0007', title: 'Quarterly Security Audit Consulting', type: 'procurement', dept: 'IT', deptName: 'IT', cost: 220000, status: 'completed', priority: 'high', daysBack: 18, requester: 'Karthik Iyer', qty: 1, specs: 'SOC2 penetration testing', vendorDelay: 6, approvalDelay: 15, poNum: 'PO-2026-1907', vendorId: 'vnd-cloudstack', vendorName: 'CloudScale SaaS Solutions' },
    { id: 'req-d08', num: 'REQ-2026-0008', title: 'Financial Reconciliation Add-on', type: 'software_license', dept: 'FIN', deptName: 'Finance', cost: 92000, status: 'completed', priority: 'medium', daysBack: 16, requester: 'Meera Nair', qty: 1, specs: 'ERP automated tax module', poNum: 'PO-2026-1908', vendorId: 'vnd-cloudstack', vendorName: 'CloudScale SaaS Solutions' },
    { id: 'req-d09', num: 'REQ-2026-0009', title: 'Conference Room AV Display System', type: 'procurement', dept: 'ADM', deptName: 'Administration', cost: 180000, status: 'in_progress', priority: 'medium', daysBack: 12, requester: 'Priya Menon', qty: 2, specs: '75-inch 4K touch display + mic bar', vendorDelay: 11 },
    { id: 'req-d10', num: 'REQ-2026-0010', title: 'VPN Gateway Redundancy Nodes', type: 'procurement', dept: 'IT', deptName: 'IT', cost: 165000, status: 'awaiting_approval', priority: 'high', daysBack: 7, requester: 'Karthik Iyer', qty: 2, specs: 'Dual-WAN firewall appliances' },
    { id: 'req-d11', num: 'REQ-2026-0011', title: 'Recruitment Platform Credits', type: 'software_license', dept: 'HR', deptName: 'HR', cost: 54000, status: 'awaiting_approval', priority: 'medium', daysBack: 6, requester: 'Ananya Verma', qty: 1, specs: '500 sourcing credits' },
    { id: 'req-d12', num: 'REQ-2026-0012', title: 'Dual-Monitor Arms for QA Lab', type: 'procurement', dept: 'DEV', deptName: 'Development', cost: 22500, status: 'completed', priority: 'low', daysBack: 14, requester: 'Arjun Sharma', qty: 15, specs: 'Gas-spring dual VESA mounts', poNum: 'PO-2026-1909', vendorId: 'vnd-vertex', vendorName: 'Vertex Workspace Interiors' },
    { id: 'req-d13', num: 'REQ-2026-0013', title: 'Unverified Supplier Cable Bulk Order', type: 'procurement', dept: 'IT', deptName: 'IT', cost: 48000, status: 'rejected', priority: 'low', daysBack: 11, requester: 'Karthik Iyer', qty: 200, specs: 'Cat6 patch cables via Orbit Traders' },
    { id: 'req-d14', num: 'REQ-2026-0014', title: 'Executive Offsite Venue Booking', type: 'travel', dept: 'ADM', deptName: 'Administration', cost: 340000, status: 'rejected', priority: 'medium', daysBack: 10, requester: 'Priya Menon', qty: 1, specs: '2-day leadership retreat' },
    { id: 'req-d15', num: 'REQ-2026-0015', title: 'Production Kubernetes Staging Access', type: 'it_access', dept: 'DEV', deptName: 'Development', cost: 0, status: 'completed', priority: 'high', daysBack: 9, requester: 'Arjun Sharma', qty: 3, specs: 'Read-only cluster logs access' },
    { id: 'req-d16', num: 'REQ-2026-0016', title: 'UPS Battery Bank Replacement', type: 'procurement', dept: 'IT', deptName: 'IT', cost: 215000, status: 'escalated', priority: 'critical', daysBack: 8, requester: 'Karthik Iyer', qty: 4, specs: 'Online 10kVA battery packs', vendorDelay: 14 },
    { id: 'req-d17', num: 'REQ-2026-0017', title: 'Design Team External Display Calibration', type: 'procurement', dept: 'DEV', deptName: 'Development', cost: 18500, status: 'completed', priority: 'low', daysBack: 15, requester: 'Rohan Kulkarni', qty: 1, specs: 'Colorimeter kit', poNum: 'PO-2026-1910', vendorId: 'vnd-apex', vendorName: 'Apex Enterprise Hardware Pvt Ltd' },
    { id: 'req-d18', num: 'REQ-2026-0018', title: 'Annual Compliance Training Portal', type: 'software_license', dept: 'HR', deptName: 'HR', cost: 76000, status: 'in_progress', priority: 'medium', daysBack: 5, requester: 'Ananya Verma', qty: 1, specs: '120 learner seats' },
    { id: 'req-d19', num: 'REQ-2026-0019', title: 'Finance External Tax Audit Advisory', type: 'procurement', dept: 'FIN', deptName: 'Finance', cost: 130000, status: 'awaiting_approval', priority: 'high', daysBack: 4, requester: 'Meera Nair', qty: 1, specs: 'FY26 statutory filing support' },
    { id: 'req-d20', num: 'REQ-2026-0020', title: 'Procurement Barcode Scanners', type: 'procurement', dept: 'PROC', deptName: 'Procurement', cost: 42000, status: 'escalated', priority: 'high', daysBack: 6, requester: 'Vikram Deshmukh', qty: 6, specs: 'Wireless inventory scanners', vendorDelay: 10 },
  ];

  for (const r of requestSeeds) {
    const createdAt = daysAgo(r.daysBack);
    const wfId = `wf-${r.id}`;
    const slaDeadline = hoursFrom(createdAt, r.priority === 'critical' ? 24 : 72);

    batch.set(doc(db, 'requests', r.id), {
      requestNumber: r.num,
      title: r.title,
      description: `${r.title} requested by ${r.requester} for the ${r.deptName} department. Specifications: ${r.specs}.`,
      rawText: `Need ${r.qty}x ${r.title} (${r.specs}) for ${r.deptName}. Estimated cost ₹${r.cost.toLocaleString('en-IN')}.`,
      requestType: r.type,
      departmentId: r.dept,
      departmentName: r.deptName,
      requesterUid: 'demo-emp-01',
      requesterName: r.requester,
      priority: r.priority,
      status: r.status,
      estimatedCost: r.cost,
      currency: 'INR',
      quantity: r.qty,
      itemSpecs: r.specs,
      requiredDate: hoursFrom(createdAt, 168).slice(0, 10),
      justification: `Operational requirement supporting Q1 ${r.deptName} deliverables.`,
      missingInfo: [],
      aiExtracted: true,
      workflowId: wfId,
      slaDeadline,
      isDemo: true,
      createdAt,
      updatedAt: hoursFrom(createdAt, 24),
    });

    const wfStatus = r.status === 'in_progress' ? 'active' : r.status;
    const totalTasks = r.type === 'procurement' && r.cost > 100000 ? 9 : r.cost >= 25000 ? 7 : 4;
    const completedTasks = r.status === 'completed' ? totalTasks : r.status === 'in_progress' ? 3 : r.status === 'awaiting_approval' ? 1 : 2;

    batch.set(doc(db, 'workflows', wfId), {
      workflowNumber: r.num.replace('REQ-', 'WF-'),
      requestId: r.id,
      requestNumber: r.num,
      name: r.title,
      departmentId: r.dept,
      ownerUid: 'demo-emp-01',
      status: wfStatus,
      currentStage: r.status === 'completed' ? 'Completed' : r.status === 'rejected' ? 'Rejected' : r.status === 'escalated' ? 'Escalated — SLA Breach' : r.status === 'awaiting_approval' ? 'Manager / Finance Approval' : 'Vendor Verification',
      totalTasks,
      completedTasks,
      slaDeadline,
      isDemo: true,
      createdAt,
      updatedAt: hoursFrom(createdAt, 20),
    });

    // Seed representative tasks for bottleneck detection & Department Ops
    if (r.vendorDelay) {
      const tId = `task-vv-${r.id}`;
      batch.set(doc(db, 'workflow_tasks', tId), {
        workflowId: wfId,
        requestId: r.id,
        key: 'vendor_verify',
        title: 'Vendor Eligibility Check',
        description: 'Verify vendor GST, compliance documents, and active registry status.',
        taskType: 'department_task',
        departmentId: 'PROC',
        assignedRole: 'procurement_officer',
        assigneeName: 'Vikram Deshmukh',
        dependencies: ['mgr_approval'],
        status: r.status === 'completed' ? 'completed' : 'escalated',
        expectedHours: 3,
        actualHours: r.vendorDelay,
        slaDeadline,
        policyRefs: ['POL-004'],
        executionResult: `Vendor verification completed in ${r.vendorDelay}h (target: 3h).`,
        order: 4,
        posX: 560,
        posY: 220,
        createdAt,
        updatedAt: hoursFrom(createdAt, r.vendorDelay),
      });
    }

    if (r.approvalDelay) {
      const tId = `task-dir-${r.id}`;
      batch.set(doc(db, 'workflow_tasks', tId), {
        workflowId: wfId,
        requestId: r.id,
        key: 'director_approval',
        title: 'Director Final Authorisation',
        description: 'Final high-value executive approval (POL-003).',
        taskType: 'human_approval',
        departmentId: 'ADM',
        assignedRole: 'director',
        assigneeName: 'Priya Menon',
        dependencies: ['finance_approval'],
        status: 'completed',
        expectedHours: 12,
        actualHours: r.approvalDelay,
        slaDeadline,
        policyRefs: ['POL-003'],
        executionResult: `Approved by Priya Menon after ${r.approvalDelay}h.`,
        order: 7,
        posX: 1100,
        posY: 160,
        createdAt,
        updatedAt: hoursFrom(createdAt, r.approvalDelay),
      });
    }

    if (r.status === 'awaiting_approval') {
      const tId = `task-apr-${r.id}`;
      batch.set(doc(db, 'workflow_tasks', tId), {
        workflowId: wfId,
        requestId: r.id,
        key: r.cost > 100000 ? 'finance_approval' : 'mgr_approval',
        title: r.cost > 100000 ? 'Finance Authorisation' : 'Department Manager Approval',
        description: 'Pending human decision.',
        taskType: 'human_approval',
        departmentId: r.cost > 100000 ? 'FIN' : r.dept,
        assignedRole: r.cost > 100000 ? 'finance_manager' : 'department_manager',
        assigneeName: r.cost > 100000 ? 'Meera Nair' : 'Rohan Kulkarni',
        dependencies: [],
        status: 'awaiting_approval',
        expectedHours: 6,
        actualHours: 0,
        slaDeadline,
        policyRefs: [r.cost > 100000 ? 'POL-003' : 'POL-002'],
        order: 2,
        posX: 290,
        posY: 160,
        createdAt,
        updatedAt: now,
      });

      batch.set(doc(db, 'approvals', `apr-${r.id}`), {
        workflowId: wfId,
        taskId: tId,
        requestId: r.id,
        requestNumber: r.num,
        requestTitle: r.title,
        departmentId: r.dept,
        requesterUid: 'demo-emp-01',
        estimatedCost: r.cost,
        currency: 'INR',
        requiredRole: r.cost > 100000 ? 'finance_manager' : 'department_manager',
        stageName: r.cost > 100000 ? 'Finance Authorisation' : 'Department Manager Approval',
        stageOrder: 1,
        status: 'pending',
        policyRefs: [r.cost > 100000 ? 'POL-003' : 'POL-002', 'POL-005'],
        createdAt,
        updatedAt: now,
      });
    }

    // Purchase Orders for completed procurement
    if (r.poNum && r.vendorId && r.vendorName) {
      batch.set(doc(db, 'purchase_orders', `po-${r.id}`), {
        poNumber: r.poNum,
        requestId: r.id,
        workflowId: wfId,
        vendorId: r.vendorId,
        vendorName: r.vendorName,
        departmentId: r.dept,
        totalAmount: r.cost,
        currency: 'INR',
        itemsSummary: `${r.qty}x ${r.title} (${r.specs})`,
        approvedBySummary: r.cost > 100000 ? 'Manager -> Finance -> Director' : r.cost >= 25000 ? 'Manager -> Finance' : 'Manager',
        idempotencyKey: `po-${wfId}-${r.id}`,
        status: 'issued',
        issuedByUid: adminUid,
        createdAt: hoursFrom(createdAt, 18),
      });
    }

    // Audit Log
    batch.set(doc(db, 'execution_logs', `log-${r.id}`), {
      requestId: r.id,
      workflowId: wfId,
      eventType: r.status === 'completed' ? 'WORKFLOW_COMPLETED' : r.status === 'rejected' ? 'APPROVAL_REJECTED' : r.status === 'escalated' ? 'WORKFLOW_ESCALATED' : 'APPROVAL_REQUESTED',
      actorUid: 'demo-emp-01',
      actorName: r.requester,
      actorRole: 'employee',
      departmentId: r.dept,
      description: `${r.num} (${r.title}) — current state: ${r.status.replace('_', ' ')}.`,
      previousState: 'submitted',
      newState: r.status,
      policyRef: r.cost > 100000 ? 'POL-003, POL-005' : r.cost >= 25000 ? 'POL-002, POL-005' : 'POL-001',
      createdAt: hoursFrom(createdAt, 12),
    });
  }

  // 8. Seed initial evidence-based bottlenecks & recommendations matching the seeded task delays
  const seedBottlenecks = [
    {
      id: 'bn-001',
      workflowId: 'wf-req-d01',
      requestId: 'req-d01',
      taskId: 'task-vv-req-d01',
      taskTitle: 'Vendor Eligibility Check',
      departmentId: 'PROC',
      expectedHours: 3,
      actualHours: 8,
      delayHours: 5,
      severity: 'high',
      explanation: 'Expected 3h processing time, actual recorded time was 8h (delay of 5h, 167% over SLA target).',
      status: 'open',
      createdAt: daysAgo(14),
    },
    {
      id: 'bn-002',
      workflowId: 'wf-req-d16',
      requestId: 'req-d16',
      taskId: 'task-vv-req-d16',
      taskTitle: 'Vendor Eligibility Check',
      departmentId: 'PROC',
      expectedHours: 3,
      actualHours: 14,
      delayHours: 11,
      severity: 'critical',
      explanation: 'Expected 3h processing time, actual recorded time was 14h (delay of 11h, 367% over SLA target).',
      status: 'open',
      createdAt: daysAgo(6),
    },
    {
      id: 'bn-003',
      workflowId: 'wf-req-d04',
      requestId: 'req-d04',
      taskId: 'task-dir-req-d04',
      taskTitle: 'Director Final Authorisation',
      departmentId: 'ADM',
      expectedHours: 12,
      actualHours: 16,
      delayHours: 4,
      severity: 'medium',
      explanation: 'Expected 12h processing time, actual recorded time was 16h (delay of 4h, 33% over SLA target).',
      status: 'open',
      createdAt: daysAgo(18),
    },
  ];
  for (const b of seedBottlenecks) {
    batch.set(doc(db, 'bottlenecks', b.id), b);
  }

  const seedRecs = [
    {
      id: 'rec-001',
      bottleneckId: 'bn-001',
      departmentId: 'PROC',
      title: 'Maintain a pre-verified vendor panel for repeat IT hardware orders',
      evidence: 'Vendor Eligibility Check exceeded its 3h target across 5 recorded procurement workflows (avg actual: 8.6h, peak: 14h).',
      recommendation: 'Collect mandatory GST, ISO, and banking verification documents during initial vendor onboarding so verified vendors bypass repeated manual eligibility reviews.',
      impactEstimate: 'Recover 5–8 hours per high-value procurement request.',
      source: 'rule_engine',
      status: 'open',
      createdAt: daysAgo(5),
    },
    {
      id: 'rec-002',
      bottleneckId: 'bn-003',
      departmentId: 'ADM',
      title: 'Attach automated budget proof cards to Director review digests',
      evidence: 'Director Final Authorisation exceeded its 12h target in 3 high-value workflows (avg actual: 15h, peak: 16h).',
      recommendation: 'Embed policy evaluation results, department budget deltas, and comparative quotation tables directly in the approval notification with a secondary delegate escalation rule.',
      impactEstimate: 'Reduce executive approval latency by ~30%.',
      source: 'rule_engine',
      status: 'open',
      createdAt: daysAgo(4),
    },
  ];
  for (const rec of seedRecs) {
    batch.set(doc(db, 'recommendations', rec.id), rec);
  }

  // Welcome notification
  batch.set(doc(db, 'notifications', 'notif-welcome'), {
    recipientUid: 'all',
    title: 'TechNova Solutions demo data initialized',
    message: '20 sample requests, 7 governance policies (POL-001–POL-007), 6 vendors, and execution history are ready.',
    type: 'info',
    read: false,
    createdAt: now,
  });

  await batch.commit();
}
