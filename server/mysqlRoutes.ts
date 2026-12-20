import express from 'express';
import { getAuthDb } from './authDb.ts';
import { ensureWorkflowDb } from './workflowDb.ts';
import { requireAuth, requireRoles } from './authRoutes.ts';
import {
  initMysqlSchema,
  isMysqlConfigured,
  testMysqlConnection,
  withMysqlTransaction,
} from './mysqlDb.ts';

interface TableSyncSpec {
  table: string;
  columns: string[];
  /** Exclude sensitive columns that should never be blindly copied */
  exclude?: string[];
}

const SYNC_SPECS: TableSyncSpec[] = [
  { table: 'roles', columns: ['id', 'code', 'name', 'description', 'created_at'] },
  { table: 'departments', columns: ['id', 'code', 'name', 'sla_hours', 'budget', 'spent', 'active', 'is_demo', 'created_at', 'updated_at'] },
  {
    table: 'users',
    columns: [
      'id', 'email', 'password_hash', 'full_name', 'department_id', 'phone', 'title',
      'auth_provider', 'google_uid', 'is_active', 'is_demo', 'terms_accepted_at',
      'last_login_at', 'created_at', 'updated_at',
    ],
  },
  { table: 'user_roles', columns: ['user_id', 'role_id', 'assigned_by', 'assigned_at'] },
  { table: 'wf_policies', columns: ['id', 'code', 'title', 'version', 'category', 'rule_type', 'description', 'excerpt', 'threshold_min', 'threshold_max', 'required_roles_json', 'status', 'active', 'is_demo', 'created_at', 'updated_at'] },
  { table: 'wf_vendors', columns: ['id', 'code', 'name', 'verification_status', 'registration_status', 'categories_json', 'category', 'rating', 'active', 'is_demo', 'created_at', 'updated_at'] },
  { table: 'wf_workflow_templates', columns: ['id', 'name', 'request_type', 'description', 'stages_json', 'stages_count', 'sla_hours', 'active', 'is_demo', 'created_at', 'updated_at'] },
  { table: 'wf_requests', columns: ['id', 'request_number', 'title', 'description', 'request_type', 'department_id', 'department_name', 'requester_uid', 'requester_name', 'priority', 'status', 'estimated_cost', 'currency', 'quantity', 'item_specs', 'required_date', 'sla_deadline', 'is_demo', 'created_at', 'updated_at'] },
  { table: 'wf_workflows', columns: ['id', 'workflow_number', 'request_id', 'request_number', 'name', 'department_id', 'owner_uid', 'status', 'current_stage', 'sla_deadline', 'is_demo', 'created_at', 'updated_at'] },
  { table: 'wf_tasks', columns: ['id', 'workflow_id', 'request_id', 'task_key', 'title', 'description', 'task_type', 'department_id', 'assigned_role', 'assignee_uid', 'assignee_name', 'dependencies_json', 'status', 'expected_hours', 'actual_hours', 'started_at', 'expected_completion_at', 'actual_completion_at', 'sla_deadline', 'policy_refs_json', 'execution_result', 'stage_order', 'pos_x', 'pos_y', 'is_demo', 'created_at', 'updated_at'] },
  { table: 'wf_approvals', columns: ['id', 'workflow_id', 'task_id', 'request_id', 'required_role', 'stage_name', 'stage_order', 'status', 'approver_uid', 'approver_name', 'approver_role', 'decision_comment', 'decided_at', 'is_demo', 'created_at', 'updated_at'] },
  { table: 'wf_approval_history', columns: ['id', 'approval_id', 'task_id', 'workflow_id', 'actor_uid', 'actor_name', 'actor_role', 'action', 'comment', 'previous_status', 'new_status', 'is_demo', 'created_at'] },
  { table: 'wf_policy_evaluations', columns: ['id', 'request_id', 'policy_id', 'policy_code', 'policy_title', 'result', 'reason', 'evidence', 'evaluated_by', 'evaluated_by_uid', 'is_demo', 'created_at'] },
  { table: 'wf_quotations', columns: ['id', 'request_id', 'vendor_id', 'vendor_code', 'vendor_name', 'vendor_verification_status', 'vendor_rating', 'item_summary', 'amount', 'currency', 'delivery_days', 'warranty_months', 'selected', 'status', 'is_demo', 'submitted_at'] },
  { table: 'wf_purchase_orders', columns: ['id', 'po_number', 'request_id', 'workflow_id', 'vendor_id', 'vendor_name', 'total_amount', 'currency', 'items_summary', 'approved_by_summary', 'status', 'issued_by_uid', 'is_demo', 'issued_at'] },
  { table: 'wf_execution_logs', columns: ['id', 'request_id', 'workflow_id', 'task_id', 'event_type', 'actor_uid', 'actor_name', 'actor_role', 'department_id', 'description', 'previous_state', 'new_state', 'policy_ref', 'is_demo', 'created_at'] },
  { table: 'wf_notifications', columns: ['id', 'user_id', 'workflow_id', 'request_id', 'type', 'title', 'message', 'read', 'is_demo', 'created_at'] },
  { table: 'wf_demo_seed_runs', columns: ['id', 'dataset_name', 'version', 'action', 'actor_user_id', 'summary_json', 'created_at'] },
];

function quoteIdent(ident: string): string {
  // Static allowlisted identifiers only; guard against unexpected characters anyway
  if (!/^[a-zA-Z0-9_]+$/.test(ident)) {
    throw new Error(`Invalid SQL identifier: ${ident}`);
  }
  return `\`${ident}\``;
}

export function createMysqlRouter() {
  const router = express.Router();
  const adminRead = [requireAuth, requireRoles(['administrator'])];
  const adminWrite = [requireAuth, requireRoles(['administrator'], { blockDemoWrite: true })];

  // Administrator-only MySQL configuration & live connectivity check (never leaks secrets)
  router.get('/database/mysql/status', ...adminRead, async (_req, res) => {
    try {
      const status = await testMysqlConnection();
      res.json({
        activeDefaultStore: 'sqlite',
        mysql: status,
      });
    } catch {
      res.status(500).json({ error: 'Failed to inspect MySQL connection status.' });
    }
  });

  // Idempotently initialize all 22 FlowPilot AI tables in the configured MySQL database
  router.post('/database/mysql/init-schema', ...adminWrite, async (_req, res) => {
    if (!isMysqlConfigured()) {
      return res.status(400).json({
        error: 'MySQL is not configured. Set MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD, and MYSQL_DATABASE in your .env file.',
      });
    }
    try {
      const result = await initMysqlSchema();
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to initialize MySQL schema.';
      res.status(502).json({ error: msg.replace(/using password:\s*\w+/i, 'authentication failed').slice(0, 220) });
    }
  });

  // Copy local SQLite records into the configured self-hosted MySQL database using parameterized upserts
  router.post('/database/mysql/sync-from-local', ...adminWrite, async (_req, res) => {
    if (!isMysqlConfigured()) {
      return res.status(400).json({
        error: 'MySQL is not configured. Set MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD, and MYSQL_DATABASE in your .env file.',
      });
    }
    try {
      await initMysqlSchema();
      ensureWorkflowDb();
      const sqlite = getAuthDb();

      const counts = await withMysqlTransaction(async (conn) => {
        const synced: Record<string, number> = {};

        for (const spec of SYNC_SPECS) {
          const cols = spec.columns.filter((c) => !spec.exclude?.includes(c));
          const selectSql = `SELECT ${cols.map((c) => `"${c}"`).join(', ')} FROM "${spec.table}"`;
          const rows = sqlite.prepare(selectSql).all() as Array<Record<string, unknown>>;

          if (rows.length === 0) {
            synced[spec.table] = 0;
            continue;
          }

          const colList = cols.map(quoteIdent).join(', ');
          const placeholders = cols.map(() => '?').join(', ');
          const updates = cols
            .filter((c) => c !== 'id')
            .map((c) => `${quoteIdent(c)} = VALUES(${quoteIdent(c)})`)
            .join(', ');

          const upsertSql = updates
            ? `INSERT INTO ${quoteIdent(spec.table)} (${colList}) VALUES (${placeholders}) ON DUPLICATE KEY UPDATE ${updates}`
            : `INSERT IGNORE INTO ${quoteIdent(spec.table)} (${colList}) VALUES (${placeholders})`;

          for (const row of rows) {
            const values = cols.map((c) => {
              const val = row[c];
              if (val === undefined || val === null) return null;
              if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') return val;
              return String(val);
            });
            await conn.execute(upsertSql, values);
          }

          synced[spec.table] = rows.length;
        }

        return synced;
      });

      const totalRows = Object.values(counts).reduce((sum, n) => sum + n, 0);
      res.json({ ok: true, totalRows, tables: counts });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to sync records to MySQL.';
      res.status(502).json({ error: msg.replace(/using password:\s*\w+/i, 'authentication failed').slice(0, 220) });
    }
  });

  return router;
}
