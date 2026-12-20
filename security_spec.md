# FlowPilot AI — Firestore Security Specification

## 1. Data Invariants
1. **Identity & Privilege Isolation**: Users cannot self-assign privileged roles (`administrator`, `director`, `finance_manager`, `procurement_officer`, `department_manager`) on signup. Only the bootstrapped administrator (`shridharkusugal0@gmail.com`, verified email) or an existing administrator can assign or change roles.
2. **PII Separation**: Private user emails live strictly inside `/users/{uid}`, readable only by the owner or an administrator. Supplier contact details live in `/vendors/{id}`, restricted to `procurement_officer`, `finance_manager`, `director`, and `administrator`. The non-PII team directory lives in `/user_directory/{uid}`.
3. **Owner-Scoped Operational Reads**: Operational collections (`requests`, `workflows`, `workflow_tasks`, `approvals`, `purchase_orders`, `vendor_quotations`, `policy_evaluations`, `execution_logs`, `notifications`) strictly scope `get`/`list` access to the record owner (`ownerUid` / `requesterUid` / `assigneeUid` / `recipientUid`) or authorized privileged roles.
4. **Immutable Audit Trail**: `/execution_logs`, `/policy_evaluations`, and `/policy_versions` cannot be updated or deleted once created.
5. **Approval Enforcement & No Self-Approval**: Approval decisions in `/approvals/{approvalId}` require an authenticated, email-verified user whose server-verified role matches `requiredRole` (or an administrator), and non-admins cannot approve their own request (`requesterUid != auth.uid`).
6. **Purchase Order Gate**: Purchase orders in `/purchase_orders/{poId}` can only be created by `procurement_officer`, `finance_manager`, `director`, or `administrator`, lock immutable link fields (`requestId`, `workflowId`, `issuedByUid`, `idempotencyKey`, `createdAt`), and block edits once `fulfilled` or `cancelled`.
7. **Parent Integrity & Anti-Spoofing**: Creating child records (`policy_evaluations`, `workflow_tasks`, `approvals`, `execution_logs`) verifies parent ownership for non-privileged callers, and `notifications` blocks non-privileged users from sending notifications addressed to someone else.
8. **Input Size & Shape Enforcement**: Every document ID matches `^[a-zA-Z0-9_\-]+$` (length `<= 128`). Every string field has strict `.size()` bounds, optional lists verify element types, and strict key allowlists (`hasAll` / `hasOnly`) prevent shadow field injection.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Be Denied)
1. **Self-Admin Escalation**: `POST /users/{attackerUid}` with `{ role: "administrator" }` by non-admin user -> `PERMISSION_DENIED`.
2. **Cross-User PII Read**: `GET /users/{victimUid}` or `GET /vendors/{id}` by employee -> `PERMISSION_DENIED`.
3. **Shadow Field Injection on Request**: `POST /requests/{id}` containing extra field `isAutoApproved: true` -> `PERMISSION_DENIED`.
4. **Employee Self-Approval / Manager Self-Approval**: `PATCH /approvals/{id}` by `employee` or by `requesterUid` (non-admin) -> `PERMISSION_DENIED`.
5. **Audit Log Tampering**: `PATCH /execution_logs/{id}` or `DELETE /execution_logs/{id}` -> `PERMISSION_DENIED`.
6. **Policy Evaluation Rewrite**: `PATCH /policy_evaluations/{id}` changing `result: "fail"` to `"pass"` -> `PERMISSION_DENIED`.
7. **Unauthorized Policy Modification**: `POST /policies/{id}` by `employee` or `procurement_officer` -> `PERMISSION_DENIED`.
8. **Unauthorized Purchase Order Creation**: `POST /purchase_orders/{id}` by `employee` -> `PERMISSION_DENIED`.
9. **ID Poisoning Attack**: `POST /requests/{1500-char-invalid-id}` -> `PERMISSION_DENIED`.
10. **Unverified Admin Email Spoof**: Request with `token.email == "shridharkusugal0@gmail.com"` and `email_verified == false` -> `PERMISSION_DENIED`.
11. **Terminal State Mutation**: `PATCH` on a `completed`/`rejected` request, workflow, task, approval, or `fulfilled`/`cancelled` PO by non-admin -> `PERMISSION_DENIED`.
12. **Blanket Read / Forged Notification**: Listing `workflow_tasks` / `execution_logs` across other users, or creating a notification for another `recipientUid` as an employee -> `PERMISSION_DENIED`.

## 3. Master Collection Ownership Map
- `/users/{uid}` -> Owner read/create (role=`employee` unless bootstrapped admin); Admin full control.
- `/user_directory/{uid}` -> Signed-in org read (non-PII); Owner/Admin create; Admin update/delete.
- `/org_settings/{id}` -> Signed-in read; Admin write.
- `/departments/{id}` -> Signed-in read; Admin/Finance write (budget updates only).
- `/policies/{id}` -> Signed-in read; Admin write.
- `/policy_versions/{id}` -> Signed-in read; Admin create; Immutable.
- `/policy_evaluations/{id}` -> Owner (`ownerUid`/`evaluatedByUid`) or Privileged read; Parent-checked create; Immutable.
- `/vendors/{id}` -> Procurement/Finance/Director/Admin read (contact PII); Admin/Procurement Officer write.
- `/vendor_quotations/{id}` -> Owner (`ownerUid`) or Privileged read; Admin/Procurement Officer/Finance write.
- `/requests/{id}` -> Requester or Privileged read; Verified requester create; Action-scoped update with terminal-state lock.
- `/workflows/{id}` -> Owner or Privileged read; Verified create; Action-scoped Privileged update with terminal-state lock.
- `/workflow_tasks/{id}` -> Owner (`ownerUid`), Assignee (`assigneeUid`), or Privileged read; Parent-checked create; Terminal-state lock.
- `/approvals/{id}` -> Requester or Privileged read; Parent-checked create; Role-matched non-self decision update.
- `/purchase_orders/{id}` -> Owner (`ownerUid`) or Privileged read; Procurement/Finance/Director/Admin create; Immutable link keys.
- `/notifications/{id}` -> Recipient or Admin read/update (`read` only); Privileged or self create.
- `/execution_logs/{id}` -> Owner (`ownerUid`), Actor (`actorUid`), or Privileged read; Parent-checked create; Immutable.
- `/bottlenecks/{id}` -> Privileged read/create/update; Admin delete.
- `/recommendations/{id}` -> Privileged read/create/update; Admin delete.
- `/workflow_templates/{id}` -> Signed-in read; Admin create/update/delete.
