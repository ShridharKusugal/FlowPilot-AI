import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type UserRole =
  | 'employee'
  | 'department_manager'
  | 'finance_manager'
  | 'procurement_officer'
  | 'director'
  | 'administrator';

export const ALL_ROLES: UserRole[] = [
  'employee',
  'department_manager',
  'finance_manager',
  'procurement_officer',
  'director',
  'administrator',
];

export const ROLE_META: Record<UserRole, { name: string; description: string }> = {
  employee: { name: 'Employee', description: 'Create and track personal requests and notifications.' },
  department_manager: { name: 'Department Manager', description: 'Review department requests, assign tasks, and approve eligible requests.' },
  finance_manager: { name: 'Finance Manager', description: 'Review budgets, authorize financial requests, and inspect records.' },
  procurement_officer: { name: 'Procurement Officer', description: 'Manage vendors, quotations, verification, and purchase orders.' },
  director: { name: 'Director', description: 'Authorize high-value requests and monitor organisation analytics.' },
  administrator: { name: 'Administrator', description: 'Full platform governance, user management, roles, and audit logs.' },
};

export interface AuthUserRecord {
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

export interface SessionContext {
  sessionId: string;
  user: AuthUserRecord;
  isDemoSession: boolean;
  expiresAt: string;
  authMethod: 'cookie' | 'bearer';
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'flowpilot_auth.db');

let dbInstance: DatabaseSync | null = null;

export function getAuthDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  initSchema(db);
  seedDefaults(db);
  dbInstance = db;
  return db;
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      sla_hours INTEGER NOT NULL DEFAULT 48,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT,
      full_name TEXT NOT NULL,
      department_id TEXT NOT NULL,
      phone TEXT,
      title TEXT,
      auth_provider TEXT NOT NULL DEFAULT 'local',
      google_uid TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      terms_accepted_at TEXT,
      last_login_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (department_id) REFERENCES departments(id)
    );

    CREATE TABLE IF NOT EXISTS user_roles (
      user_id TEXT NOT NULL,
      role_id TEXT NOT NULL,
      assigned_by TEXT,
      assigned_at TEXT NOT NULL,
      PRIMARY KEY (user_id, role_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (role_id) REFERENCES roles(id)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      is_demo_session INTEGER NOT NULL DEFAULT 0,
      remember_me INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      user_agent TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_invitations (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL COLLATE NOCASE,
      full_name TEXT NOT NULL,
      department_id TEXT NOT NULL,
      role_code TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      invited_by TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      expires_at TEXT NOT NULL,
      accepted_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (department_id) REFERENCES departments(id),
      FOREIGN KEY (role_code) REFERENCES roles(code)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT,
      actor_email TEXT,
      actor_role TEXT,
      target_user_id TEXT,
      target_email TEXT,
      action TEXT NOT NULL,
      details_json TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_users_department ON users(department_id);
    CREATE INDEX IF NOT EXISTS idx_users_active ON users(is_active);
    CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_reset_tokens_hash ON password_reset_tokens(token_hash);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_target ON audit_logs(target_user_id);
  `);

  // Safe idempotent migrations for existing databases
  ensureTableColumn(db, 'departments', 'budget', 'REAL NOT NULL DEFAULT 0');
  ensureTableColumn(db, 'departments', 'spent', 'REAL NOT NULL DEFAULT 0');
  ensureTableColumn(db, 'departments', 'is_demo', 'INTEGER NOT NULL DEFAULT 0');
}

export function ensureTableColumn(db: DatabaseSync, table: string, column: string, definition: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  const exists = cols.some((c) => c.name === column);
  if (!exists) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function seedDefaults(db: DatabaseSync) {
  const now = new Date().toISOString();

  const insertRole = db.prepare(`
    INSERT OR IGNORE INTO roles (id, code, name, description, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  for (const code of ALL_ROLES) {
    const meta = ROLE_META[code];
    insertRole.run(code, code, meta.name, meta.description, now);
  }

  const depts = [
    { id: 'DEV', code: 'DEV', name: 'Development', sla: 48 },
    { id: 'FIN', code: 'FIN', name: 'Finance', sla: 36 },
    { id: 'PROC', code: 'PROC', name: 'Procurement', sla: 48 },
    { id: 'HR', code: 'HR', name: 'HR', sla: 48 },
    { id: 'IT', code: 'IT', name: 'IT', sla: 24 },
    { id: 'ADM', code: 'ADM', name: 'Administration', sla: 72 },
  ];
  const insertDept = db.prepare(`
    INSERT OR IGNORE INTO departments (id, code, name, sla_hours, active, created_at, updated_at)
    VALUES (?, ?, ?, ?, 1, ?, ?)
  `);
  for (const d of depts) {
    insertDept.run(d.id, d.code, d.name, d.sla, now, now);
  }

  // Seed clearly marked simulation demo accounts (is_demo = 1, no usable login password).
  // They can ONLY be entered via the explicit Demo Mode switcher endpoint.
  const demoUsers: Array<{
    id: string;
    email: string;
    fullName: string;
    dept: string;
    role: UserRole;
    title: string;
    phone: string;
  }> = [
    { id: 'demo-emp-01', email: 'demo.employee@technova.example', fullName: 'Arjun Sharma', dept: 'DEV', role: 'employee', title: 'Senior Software Engineer', phone: '+91 98201 11001' },
    { id: 'demo-mgr-dev', email: 'demo.manager@technova.example', fullName: 'Rohan Kulkarni', dept: 'DEV', role: 'department_manager', title: 'Engineering Manager', phone: '+91 98201 11002' },
    { id: 'demo-fin-01', email: 'demo.finance@technova.example', fullName: 'Meera Nair', dept: 'FIN', role: 'finance_manager', title: 'Head of Finance', phone: '+91 98201 11003' },
    { id: 'demo-proc-01', email: 'demo.procurement@technova.example', fullName: 'Vikram Deshmukh', dept: 'PROC', role: 'procurement_officer', title: 'Lead Procurement Officer', phone: '+91 98201 11004' },
    { id: 'demo-dir-01', email: 'demo.director@technova.example', fullName: 'Priya Menon', dept: 'ADM', role: 'director', title: 'Operations Director', phone: '+91 98201 11005' },
    { id: 'demo-adm-01', email: 'demo.admin@technova.example', fullName: 'Kavita Rao', dept: 'ADM', role: 'administrator', title: 'Demo Platform Admin', phone: '+91 98201 11006' },
  ];

  const insertUser = db.prepare(`
    INSERT OR IGNORE INTO users (id, email, password_hash, full_name, department_id, phone, title, auth_provider, is_active, is_demo, terms_accepted_at, created_at, updated_at)
    VALUES (?, ?, NULL, ?, ?, ?, ?, 'demo', 1, 1, ?, ?, ?)
  `);
  const insertUserRole = db.prepare(`
    INSERT OR IGNORE INTO user_roles (user_id, role_id, assigned_by, assigned_at)
    VALUES (?, ?, 'system-seed', ?)
  `);

  for (const u of demoUsers) {
    insertUser.run(u.id, u.email, u.fullName, u.dept, u.phone, u.title, now, now, now);
    insertUserRole.run(u.id, u.role, now);
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must include at least one number.';
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Password must include at least one special character.';
  }
  return null;
}

const USER_SELECT_SQL = `
  SELECT
    u.id,
    u.email,
    u.full_name,
    u.department_id,
    COALESCE(d.name, u.department_id) AS department_name,
    u.phone,
    u.title,
    COALESCE(ur.role_id, 'employee') AS role_code,
    u.is_active,
    u.is_demo,
    u.auth_provider,
    u.last_login_at,
    u.created_at,
    u.updated_at
  FROM users u
  LEFT JOIN departments d ON d.id = u.department_id
  LEFT JOIN user_roles ur ON ur.user_id = u.id
`;

function mapUserRow(row: Record<string, unknown>): AuthUserRecord {
  const roleCandidate = String(row.role_code || 'employee') as UserRole;
  return {
    id: String(row.id),
    email: String(row.email),
    fullName: String(row.full_name),
    departmentId: String(row.department_id),
    departmentName: String(row.department_name || row.department_id),
    phone: row.phone ? String(row.phone) : null,
    title: row.title ? String(row.title) : null,
    role: ALL_ROLES.includes(roleCandidate) ? roleCandidate : 'employee',
    isActive: Number(row.is_active) === 1,
    isDemo: Number(row.is_demo) === 1,
    authProvider: (String(row.auth_provider || 'local') as 'local' | 'google' | 'demo'),
    lastLoginAt: row.last_login_at ? String(row.last_login_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function getUserById(userId: string): AuthUserRecord | null {
  const db = getAuthDb();
  const row = db.prepare(`${USER_SELECT_SQL} WHERE u.id = ? LIMIT 1`).get(userId) as Record<string, unknown> | undefined;
  return row ? mapUserRow(row) : null;
}

export function getUserWithPasswordByEmail(email: string): { user: AuthUserRecord; passwordHash: string | null } | null {
  const db = getAuthDb();
  const row = db
    .prepare(
      `SELECT
        u.id, u.email, u.password_hash, u.full_name, u.department_id,
        COALESCE(d.name, u.department_id) AS department_name,
        u.phone, u.title, COALESCE(ur.role_id, 'employee') AS role_code,
        u.is_active, u.is_demo, u.auth_provider, u.last_login_at, u.created_at, u.updated_at
      FROM users u
      LEFT JOIN departments d ON d.id = u.department_id
      LEFT JOIN user_roles ur ON ur.user_id = u.id
      WHERE u.email = ? COLLATE NOCASE
      LIMIT 1`
    )
    .get(email.trim()) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    user: mapUserRow(row),
    passwordHash: row.password_hash ? String(row.password_hash) : null,
  };
}

export function departmentExists(deptId: string): boolean {
  const db = getAuthDb();
  const row = db.prepare('SELECT id FROM departments WHERE id = ? AND active = 1').get(deptId);
  return Boolean(row);
}

export function listPublicDepartments(): Array<{ id: string; code: string; name: string }> {
  const db = getAuthDb();
  const rows = db.prepare('SELECT id, code, name FROM departments WHERE active = 1 AND is_demo = 0 ORDER BY name ASC').all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({ id: String(r.id), code: String(r.code), name: String(r.name) }));
}

export function createSession(params: {
  userId: string;
  rememberMe?: boolean;
  isDemoSession?: boolean;
  userAgent?: string;
  ipAddress?: string;
}): { token: string; sessionId: string; expiresAt: string; maxAgeMs: number } {
  const db = getAuthDb();
  const token = generateOpaqueToken();
  const tokenHash = hashToken(token);
  const sessionId = crypto.randomUUID();
  const now = new Date();
  const maxAgeMs = params.isDemoSession
    ? 4 * 60 * 60 * 1000 // 4 hours for Demo Mode
    : params.rememberMe
      ? 30 * 24 * 60 * 60 * 1000 // 30 days
      : 24 * 60 * 60 * 1000; // 24 hours
  const expiresAt = new Date(now.getTime() + maxAgeMs).toISOString();

  db.prepare(`
    INSERT INTO sessions (id, user_id, token_hash, is_demo_session, remember_me, expires_at, user_agent, ip_address, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    sessionId,
    params.userId,
    tokenHash,
    params.isDemoSession ? 1 : 0,
    params.rememberMe ? 1 : 0,
    expiresAt,
    (params.userAgent || '').slice(0, 300),
    (params.ipAddress || '').slice(0, 64),
    now.toISOString()
  );

  return { token, sessionId, expiresAt, maxAgeMs };
}

export function lookupSessionByToken(
  token: string,
  authMethod: 'cookie' | 'bearer'
): { status: 'ok'; session: SessionContext } | { status: 'invalid' } | { status: 'expired' } | { status: 'deactivated' } {
  const db = getAuthDb();
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT id, user_id, is_demo_session, expires_at, revoked_at
       FROM sessions
       WHERE token_hash = ?
       LIMIT 1`
    )
    .get(tokenHash) as Record<string, unknown> | undefined;

  if (!row || row.revoked_at) return { status: 'invalid' };
  const expiresAt = String(row.expires_at);
  if (new Date(expiresAt).getTime() <= Date.now()) {
    return { status: 'expired' };
  }

  const user = getUserById(String(row.user_id));
  if (!user) return { status: 'invalid' };
  if (!user.isActive) return { status: 'deactivated' };

  return {
    status: 'ok',
    session: {
      sessionId: String(row.id),
      user,
      isDemoSession: Number(row.is_demo_session) === 1 || user.isDemo,
      expiresAt,
      authMethod,
    },
  };
}

export function revokeSessionByToken(token: string) {
  const db = getAuthDb();
  db.prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL').run(
    new Date().toISOString(),
    hashToken(token)
  );
}

export function revokeAllUserSessions(userId: string, exceptSessionId?: string) {
  const db = getAuthDb();
  const now = new Date().toISOString();
  if (exceptSessionId) {
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL').run(
      now,
      userId,
      exceptSessionId
    );
  } else {
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, userId);
  }
}

export function setUserRole(userId: string, roleCode: UserRole, assignedBy: string) {
  const db = getAuthDb();
  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM user_roles WHERE user_id = ?').run(userId);
    db.prepare('INSERT INTO user_roles (user_id, role_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?)').run(
      userId,
      roleCode,
      assignedBy,
      now
    );
    db.prepare('UPDATE users SET updated_at = ? WHERE id = ?').run(now, userId);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function logAudit(entry: {
  actorUserId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  targetUserId?: string | null;
  targetEmail?: string | null;
  action: string;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}) {
  const db = getAuthDb();
  db.prepare(`
    INSERT INTO audit_logs (
      id, actor_user_id, actor_email, actor_role, target_user_id, target_email, action, details_json, ip_address, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    entry.actorUserId ?? null,
    entry.actorEmail ?? null,
    entry.actorRole ?? null,
    entry.targetUserId ?? null,
    entry.targetEmail ?? null,
    entry.action,
    entry.details ? JSON.stringify(entry.details) : null,
    entry.ipAddress ? entry.ipAddress.slice(0, 64) : null,
    new Date().toISOString()
  );
}

export function listUsers(filters: {
  search?: string;
  role?: string;
  departmentId?: string;
  includeDemo?: boolean;
}): AuthUserRecord[] {
  const db = getAuthDb();
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (!filters.includeDemo) {
    clauses.push('u.is_demo = 0');
  }
  if (filters.role && ALL_ROLES.includes(filters.role as UserRole)) {
    clauses.push('ur.role_id = ?');
    params.push(filters.role);
  }
  if (filters.departmentId) {
    clauses.push('u.department_id = ?');
    params.push(filters.departmentId);
  }
  if (filters.search && filters.search.trim()) {
    const q = `%${filters.search.trim().toLowerCase()}%`;
    clauses.push('(LOWER(u.full_name) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(COALESCE(u.title, \'\')) LIKE ?)');
    params.push(q, q, q);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`${USER_SELECT_SQL} ${where} ORDER BY u.is_demo ASC, u.created_at DESC`)
    .all(...params) as Array<Record<string, unknown>>;
  return rows.map(mapUserRow);
}

export function countNonDemoAdmins(): number {
  const db = getAuthDb();
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM users u
       INNER JOIN user_roles ur ON ur.user_id = u.id
       WHERE u.is_demo = 0 AND u.is_active = 1 AND ur.role_id = 'administrator'`
    )
    .get() as Record<string, unknown>;
  return Number(row?.cnt || 0);
}

export function getDemoUserByRole(role: UserRole): AuthUserRecord | null {
  const db = getAuthDb();
  const row = db
    .prepare(`${USER_SELECT_SQL} WHERE u.is_demo = 1 AND ur.role_id = ? LIMIT 1`)
    .get(role) as Record<string, unknown> | undefined;
  return row ? mapUserRow(row) : null;
}

export function listAuditLogs(limit = 100) {
  const db = getAuthDb();
  const safeLimit = Math.max(1, Math.min(250, limit));
  const rows = db
    .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?')
    .all(safeLimit) as Array<Record<string, unknown>>;
  return rows.map((r) => {
    let details: Record<string, unknown> | null = null;
    if (r.details_json) {
      try {
        details = JSON.parse(String(r.details_json)) as Record<string, unknown>;
      } catch {
        details = null;
      }
    }
    return {
      id: String(r.id),
      actorUserId: r.actor_user_id ? String(r.actor_user_id) : null,
      actorEmail: r.actor_email ? String(r.actor_email) : null,
      actorRole: r.actor_role ? String(r.actor_role) : null,
      targetUserId: r.target_user_id ? String(r.target_user_id) : null,
      targetEmail: r.target_email ? String(r.target_email) : null,
      action: String(r.action),
      details,
      ipAddress: r.ip_address ? String(r.ip_address) : null,
      createdAt: String(r.created_at),
    };
  });
}

export function listInvitations() {
  const db = getAuthDb();
  const rows = db
    .prepare(
      `SELECT i.id, i.email, i.full_name, i.department_id, COALESCE(d.name, i.department_id) AS department_name,
              i.role_code, i.invited_by, i.status, i.expires_at, i.accepted_at, i.created_at
       FROM user_invitations i
       LEFT JOIN departments d ON d.id = i.department_id
       ORDER BY i.created_at DESC
       LIMIT 100`
    )
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    email: String(r.email),
    fullName: String(r.full_name),
    departmentId: String(r.department_id),
    departmentName: String(r.department_name),
    role: String(r.role_code) as UserRole,
    invitedBy: String(r.invited_by),
    status: String(r.status),
    expiresAt: String(r.expires_at),
    acceptedAt: r.accepted_at ? String(r.accepted_at) : null,
    createdAt: String(r.created_at),
  }));
}
