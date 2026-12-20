import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import {
  ALL_ROLES,
  countNonDemoAdmins,
  createSession,
  departmentExists,
  generateOpaqueToken,
  getAuthDb,
  getDemoUserByRole,
  getUserById,
  getUserWithPasswordByEmail,
  hashPassword,
  hashToken,
  listAuditLogs,
  listInvitations,
  listPublicDepartments,
  listUsers,
  logAudit,
  lookupSessionByToken,
  revokeAllUserSessions,
  revokeSessionByToken,
  ROLE_META,
  setUserRole,
  validateEmail,
  validatePasswordStrength,
  verifyPassword,
  type SessionContext,
  type UserRole,
} from './authDb.ts';

const COOKIE_NAME = 'fp_session';
const BOOTSTRAPPED_ADMIN_EMAIL = 'shridharkusugal0@gmail.com';

// Augment Express Request type locally
export interface AuthedRequest extends Request {
  auth?: SessionContext;
  rawToken?: string;
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      out[key] = decodeURIComponent(val);
    }
  }
  return out;
}

function extractToken(req: Request): { token: string | null; method: 'cookie' | 'bearer' | null } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const tok = authHeader.slice(7).trim();
    if (tok) return { token: tok, method: 'bearer' };
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[COOKIE_NAME]) {
    return { token: cookies[COOKIE_NAME], method: 'cookie' };
  }
  return { token: null, method: null };
}

function setSessionCookie(req: Request, res: Response, token: string, maxAgeMs: number) {
  const maxAgeSec = Math.max(60, Math.floor(maxAgeMs / 1000));
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '');
  const isSecure = proto.includes('https') || req.secure || process.env.NODE_ENV === 'production';
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isSecure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response) {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '');
  const isSecure = proto.includes('https') || req.secure || process.env.NODE_ENV === 'production';
  const parts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isSecure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function verifyCsrfIfCookieAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (req.auth?.authMethod !== 'cookie') return next();
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  const customHeader = req.headers['x-requested-with'];
  if (customHeader === 'FlowPilot') return next();

  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  if (origin && host) {
    try {
      const originHost = new URL(String(origin)).host;
      if (originHost === host) return next();
    } catch {
      // fall through to reject
    }
  }
  return res.status(403).json({ error: 'Cross-site request validation failed.' });
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const { token, method } = extractToken(req);
  if (!token || !method) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.', code: 'UNAUTHENTICATED' });
  }
  const result = lookupSessionByToken(token, method);
  if (result.status === 'expired') {
    clearSessionCookie(req, res);
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.', code: 'TOKEN_EXPIRED' });
  }
  if (result.status === 'deactivated') {
    clearSessionCookie(req, res);
    return res.status(403).json({ error: 'This account has been deactivated. Contact an administrator.', code: 'ACCOUNT_DEACTIVATED' });
  }
  if (result.status !== 'ok') {
    clearSessionCookie(req, res);
    return res.status(401).json({ error: 'Invalid or revoked session. Please sign in again.', code: 'INVALID_SESSION' });
  }
  req.auth = result.session;
  req.rawToken = token;
  return verifyCsrfIfCookieAuth(req, res, next);
}

export function requireRoles(allowed: UserRole[], options?: { blockDemoWrite?: boolean }) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHENTICATED' });
    }
    if (options?.blockDemoWrite && req.auth.isDemoSession) {
      return res.status(403).json({
        error: 'Demo Mode simulation cannot modify production user accounts, roles, or security settings.',
        code: 'DEMO_MODE_RESTRICTED',
      });
    }
    if (!allowed.includes(req.auth.user.role)) {
      return res.status(403).json({
        error: 'You do not have permission to perform this action.',
        code: 'FORBIDDEN',
      });
    }
    return next();
  };
}

function getClientIp(req: Request): string {
  return String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
}

export function createAuthRouter() {
  // Ensure database schema and seed exist on startup
  getAuthDb();

  const router = express.Router();

  // Public departments list for registration form
  router.get('/departments-public', (_req, res) => {
    res.json({ departments: listPublicDepartments() });
  });

  // Public roles metadata (display only; never grants privileges)
  router.get('/roles-public', (_req, res) => {
    res.json({
      roles: ALL_ROLES.map((code) => ({
        code,
        name: ROLE_META[code].name,
        description: ROLE_META[code].description,
      })),
    });
  });

  // POST /api/auth/register — Always assigns `employee` role regardless of payload
  router.post('/auth/register', (req, res) => {
    try {
      const body = req.body as {
        fullName?: string;
        email?: string;
        password?: string;
        confirmPassword?: string;
        departmentId?: string;
        phone?: string;
        acceptTerms?: boolean;
      };

      const fullName = String(body.fullName || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const confirmPassword = String(body.confirmPassword || '');
      const departmentId = String(body.departmentId || 'DEV').trim().toUpperCase();
      const phone = body.phone ? String(body.phone).trim().slice(0, 32) : null;

      if (fullName.length < 2 || fullName.length > 100) {
        return res.status(400).json({ error: 'Please enter your full name (2–100 characters).' });
      }
      if (!validateEmail(email)) {
        return res.status(400).json({ error: 'Please enter a valid work email address.' });
      }
      const pwError = validatePasswordStrength(password);
      if (pwError) {
        return res.status(400).json({ error: pwError });
      }
      if (password !== confirmPassword) {
        return res.status(400).json({ error: 'Passwords do not match.' });
      }
      if (!departmentExists(departmentId)) {
        return res.status(400).json({ error: 'Please select a valid department.' });
      }
      if (!body.acceptTerms) {
        return res.status(400).json({ error: 'You must accept the terms and conditions to register.' });
      }

      const existing = getUserWithPasswordByEmail(email);
      if (existing) {
        return res.status(409).json({ error: 'An account with this email address already exists.' });
      }

      const db = getAuthDb();
      const userId = `usr-${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      const passwordHash = hashPassword(password);

      // Strictly assign default role `employee` — never honor role fields from public registration payloads.
      const assignedRole: UserRole = 'employee';

      db.exec('BEGIN');
      try {
        db.prepare(`
          INSERT INTO users (id, email, password_hash, full_name, department_id, phone, title, auth_provider, is_active, is_demo, terms_accepted_at, last_login_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 'Team Member', 'local', 1, 0, ?, ?, ?, ?)
        `).run(userId, email, passwordHash, fullName, departmentId, phone, now, now, now, now);

        db.prepare(`
          INSERT INTO user_roles (user_id, role_id, assigned_by, assigned_at)
          VALUES (?, ?, 'self-registration', ?)
        `).run(userId, assignedRole, now);

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      const session = createSession({
        userId,
        rememberMe: false,
        isDemoSession: false,
        userAgent: req.headers['user-agent'],
        ipAddress: getClientIp(req),
      });
      setSessionCookie(req, res, session.token, session.maxAgeMs);

      const user = getUserById(userId)!;
      logAudit({
        actorUserId: userId,
        actorEmail: email,
        actorRole: assignedRole,
        targetUserId: userId,
        targetEmail: email,
        action: 'USER_REGISTERED',
        details: { departmentId, assignedRole },
        ipAddress: getClientIp(req),
      });

      return res.status(201).json({
        user,
        token: session.token,
        expiresAt: session.expiresAt,
        isDemoSession: false,
      });
    } catch (err) {
      console.error('Register error:', err);
      return res.status(500).json({ error: 'Unable to complete registration. Please try again.' });
    }
  });

  // POST /api/auth/login
  router.post('/auth/login', (req, res) => {
    try {
      const body = req.body as { email?: string; password?: string; rememberMe?: boolean };
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const rememberMe = Boolean(body.rememberMe);

      if (!validateEmail(email) || !password) {
        return res.status(400).json({ error: 'Please enter both a valid email address and password.' });
      }

      const found = getUserWithPasswordByEmail(email);
      if (!found || found.user.isDemo || !verifyPassword(password, found.passwordHash)) {
        return res.status(401).json({ error: 'Invalid email address or password.' });
      }
      if (!found.user.isActive) {
        return res.status(403).json({ error: 'Your account has been deactivated. Contact an administrator.' });
      }

      const db = getAuthDb();
      const now = new Date().toISOString();
      db.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?').run(now, now, found.user.id);

      const session = createSession({
        userId: found.user.id,
        rememberMe,
        isDemoSession: false,
        userAgent: req.headers['user-agent'],
        ipAddress: getClientIp(req),
      });
      setSessionCookie(req, res, session.token, session.maxAgeMs);

      const updatedUser = getUserById(found.user.id)!;
      logAudit({
        actorUserId: updatedUser.id,
        actorEmail: updatedUser.email,
        actorRole: updatedUser.role,
        targetUserId: updatedUser.id,
        targetEmail: updatedUser.email,
        action: 'USER_LOGIN',
        details: { rememberMe },
        ipAddress: getClientIp(req),
      });

      return res.json({
        user: updatedUser,
        token: session.token,
        expiresAt: session.expiresAt,
        isDemoSession: false,
      });
    } catch (err) {
      console.error('Login error:', err);
      return res.status(500).json({ error: 'Sign-in failed. Please try again.' });
    }
  });

  // POST /api/auth/google-sync — Bridges Firebase Google Sign-In into SQLite session
  router.post('/auth/google-sync', async (req, res) => {
    try {
      const { idToken, email, displayName, googleUid, emailVerified } = req.body as {
        idToken?: string;
        email?: string;
        displayName?: string;
        googleUid?: string;
        emailVerified?: boolean;
      };

      let verifiedEmail = '';
      let verifiedName = String(displayName || '').trim();
      let verifiedUid = String(googleUid || '').trim();
      let isVerified = false;

      if (idToken) {
        try {
          // Verify Firebase ID token via Google Identity Toolkit lookup
          const firebaseConfigPath = pathResolveConfig();
          const apiKey = firebaseConfigPath?.apiKey;
          if (apiKey) {
            const lookupResp = await fetch(
              `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ idToken }),
              }
            );
            if (lookupResp.ok) {
              const payload = (await lookupResp.json()) as {
                users?: Array<{ localId?: string; email?: string; displayName?: string; emailVerified?: boolean }>;
              };
              const u = payload.users?.[0];
              if (u?.email) {
                verifiedEmail = u.email.toLowerCase();
                verifiedUid = u.localId || verifiedUid;
                verifiedName = u.displayName || verifiedName || verifiedEmail.split('@')[0];
                isVerified = Boolean(u.emailVerified);
              }
            } else {
              return res.status(401).json({ error: 'Invalid Google authentication token.' });
            }
          }
        } catch (verifyErr) {
          console.error('Google token verify error:', verifyErr);
          return res.status(401).json({ error: 'Could not verify Google authentication token.' });
        }
      } else {
        return res.status(401).json({ error: 'Google ID token is required.' });
      }

      if (!verifiedEmail) {
        return res.status(400).json({ error: 'Could not determine email from Google account.' });
      }

      const db = getAuthDb();
      const now = new Date().toISOString();
      const existing = getUserWithPasswordByEmail(verifiedEmail);

      let userId: string;
      if (existing) {
        if (existing.user.isDemo) {
          return res.status(403).json({ error: 'Reserved demo email cannot be used for sign-in.' });
        }
        if (!existing.user.isActive) {
          return res.status(403).json({ error: 'Your account has been deactivated. Contact an administrator.' });
        }
        userId = existing.user.id;
        db.prepare('UPDATE users SET last_login_at = ?, updated_at = ?, google_uid = COALESCE(google_uid, ?) WHERE id = ?').run(
          now,
          now,
          verifiedUid || null,
          userId
        );
      } else {
        const isBootAdmin = verifiedEmail === BOOTSTRAPPED_ADMIN_EMAIL && isVerified;
        const assignedRole: UserRole = isBootAdmin ? 'administrator' : 'employee';
        userId = verifiedUid ? `g-${verifiedUid}` : `usr-${crypto.randomUUID()}`;
        db.exec('BEGIN');
        try {
          db.prepare(`
            INSERT INTO users (id, email, password_hash, full_name, department_id, title, auth_provider, google_uid, is_active, is_demo, terms_accepted_at, last_login_at, created_at, updated_at)
            VALUES (?, ?, NULL, ?, ?, ?, 'google', ?, 1, 0, ?, ?, ?, ?)
          `).run(
            userId,
            verifiedEmail,
            verifiedName || verifiedEmail.split('@')[0],
            isBootAdmin ? 'ADM' : 'DEV',
            isBootAdmin ? 'Platform Administrator' : 'Team Member',
            verifiedUid || null,
            now,
            now,
            now,
            now
          );
          db.prepare('INSERT INTO user_roles (user_id, role_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?)').run(
            userId,
            assignedRole,
            isBootAdmin ? 'bootstrap-admin' : 'google-sso',
            now
          );
          db.exec('COMMIT');
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }
      }

      // Silence unused parameter warnings cleanly
      void email;
      void emailVerified;

      const session = createSession({
        userId,
        rememberMe: true,
        isDemoSession: false,
        userAgent: req.headers['user-agent'],
        ipAddress: getClientIp(req),
      });
      setSessionCookie(req, res, session.token, session.maxAgeMs);

      const user = getUserById(userId)!;
      logAudit({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        targetUserId: user.id,
        targetEmail: user.email,
        action: 'GOOGLE_LOGIN',
        details: { emailVerified: isVerified },
        ipAddress: getClientIp(req),
      });

      return res.json({
        user,
        token: session.token,
        expiresAt: session.expiresAt,
        isDemoSession: false,
      });
    } catch (err) {
      console.error('Google sync error:', err);
      return res.status(500).json({ error: 'Unable to synchronize Google account.' });
    }
  });

  // POST /api/auth/setup-admin — Locked once any real administrator exists
  router.post('/auth/setup-admin', (req, res) => {
    try {
      if (countNonDemoAdmins() > 0) {
        return res.status(403).json({ error: 'Initial administrator has already been configured.' });
      }
      const { fullName, email, password, confirmPassword } = req.body as {
        fullName?: string;
        email?: string;
        password?: string;
        confirmPassword?: string;
      };
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!fullName || !validateEmail(cleanEmail)) {
        return res.status(400).json({ error: 'Valid full name and email are required.' });
      }
      const pwError = validatePasswordStrength(String(password || ''));
      if (pwError) return res.status(400).json({ error: pwError });
      if (password !== confirmPassword) return res.status(400).json({ error: 'Passwords do not match.' });

      const db = getAuthDb();
      const now = new Date().toISOString();
      const userId = `adm-${crypto.randomUUID()}`;
      db.exec('BEGIN');
      try {
        db.prepare(`
          INSERT INTO users (id, email, password_hash, full_name, department_id, title, auth_provider, is_active, is_demo, terms_accepted_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'ADM', 'Platform Administrator', 'local', 1, 0, ?, ?, ?)
        `).run(userId, cleanEmail, hashPassword(String(password)), String(fullName).trim(), now, now, now);
        db.prepare("INSERT INTO user_roles (user_id, role_id, assigned_by, assigned_at) VALUES (?, 'administrator', 'first-run-setup', ?)").run(
          userId,
          now
        );
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      const user = getUserById(userId)!;
      logAudit({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: 'administrator',
        targetUserId: user.id,
        targetEmail: user.email,
        action: 'FIRST_ADMIN_BOOTSTRAPPED',
        ipAddress: getClientIp(req),
      });
      return res.status(201).json({ user });
    } catch (err) {
      console.error('Setup admin error:', err);
      return res.status(500).json({ error: 'Failed to configure initial administrator.' });
    }
  });

  // POST /api/auth/demo-session — Dedicated Demo Mode role switcher (isolated simulation accounts)
  router.post('/auth/demo-session', (req, res) => {
    try {
      const { role } = req.body as { role?: string };
      const targetRole = String(role || 'employee') as UserRole;
      if (!ALL_ROLES.includes(targetRole)) {
        return res.status(400).json({ error: 'Invalid demo role selected.' });
      }
      const demoUser = getDemoUserByRole(targetRole);
      if (!demoUser) {
        return res.status(404).json({ error: 'Demo simulation account not found for that role.' });
      }

      const session = createSession({
        userId: demoUser.id,
        rememberMe: false,
        isDemoSession: true,
        userAgent: req.headers['user-agent'],
        ipAddress: getClientIp(req),
      });

      // Note: Do NOT overwrite real user's HttpOnly cookie when switching inside Demo Mode
      // if client sends an explicit header or just wants Bearer demo token; if unauthenticated, set demo cookie.
      const { token: existingToken } = extractToken(req);
      const existing = existingToken ? lookupSessionByToken(existingToken, 'cookie') : null;
      const shouldSetCookie = !existing || existing.status !== 'ok' || existing.session.isDemoSession;
      if (shouldSetCookie) {
        setSessionCookie(req, res, session.token, session.maxAgeMs);
      }

      return res.json({
        user: demoUser,
        token: session.token,
        expiresAt: session.expiresAt,
        isDemoSession: true,
        simulationNotice: 'Demo Mode active — viewing a simulated account. Real permissions are unchanged.',
      });
    } catch (err) {
      console.error('Demo session error:', err);
      return res.status(500).json({ error: 'Could not start Demo Mode session.' });
    }
  });

  // POST /api/auth/logout
  router.post('/auth/logout', (req, res) => {
    const { token } = extractToken(req);
    if (token) {
      const found = lookupSessionByToken(token, 'cookie');
      revokeSessionByToken(token);
      if (found.status === 'ok') {
        logAudit({
          actorUserId: found.session.user.id,
          actorEmail: found.session.user.email,
          actorRole: found.session.user.role,
          action: found.session.isDemoSession ? 'DEMO_LOGOUT' : 'USER_LOGOUT',
          ipAddress: getClientIp(req),
        });
      }
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // GET /api/auth/me
  router.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({
      user: req.auth!.user,
      isDemoSession: req.auth!.isDemoSession,
      expiresAt: req.auth!.expiresAt,
    });
  });

  // PUT /api/auth/profile
  router.put('/auth/profile', requireAuth, (req: AuthedRequest, res) => {
    if (req.auth!.isDemoSession) {
      return res.status(403).json({ error: 'Profile editing is disabled during Demo Mode simulation.' });
    }
    const { fullName, phone, title } = req.body as { fullName?: string; phone?: string; title?: string };
    const cleanName = String(fullName || '').trim();
    if (cleanName.length < 2 || cleanName.length > 100) {
      return res.status(400).json({ error: 'Full name must be between 2 and 100 characters.' });
    }
    const cleanPhone = phone ? String(phone).trim().slice(0, 32) : null;
    const cleanTitle = title ? String(title).trim().slice(0, 80) : null;
    const now = new Date().toISOString();

    const db = getAuthDb();
    db.prepare('UPDATE users SET full_name = ?, phone = ?, title = ?, updated_at = ? WHERE id = ?').run(
      cleanName,
      cleanPhone,
      cleanTitle,
      now,
      req.auth!.user.id
    );

    const updated = getUserById(req.auth!.user.id)!;
    logAudit({
      actorUserId: updated.id,
      actorEmail: updated.email,
      actorRole: updated.role,
      targetUserId: updated.id,
      targetEmail: updated.email,
      action: 'PROFILE_UPDATED',
      details: { fullName: cleanName, phone: cleanPhone, title: cleanTitle },
      ipAddress: getClientIp(req),
    });
    res.json({ user: updated });
  });

  // POST /api/auth/change-password
  router.post('/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
    if (req.auth!.isDemoSession) {
      return res.status(403).json({ error: 'Password changes are disabled during Demo Mode simulation.' });
    }
    const { currentPassword, newPassword, confirmPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
      confirmPassword?: string;
    };
    const found = getUserWithPasswordByEmail(req.auth!.user.email);
    if (!found || found.user.authProvider !== 'local') {
      return res.status(400).json({ error: 'Password change is only available for email/password accounts.' });
    }
    if (!verifyPassword(String(currentPassword || ''), found.passwordHash)) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    const pwError = validatePasswordStrength(String(newPassword || ''));
    if (pwError) return res.status(400).json({ error: pwError });
    if (newPassword !== confirmPassword) return res.status(400).json({ error: 'New passwords do not match.' });

    const db = getAuthDb();
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      hashPassword(String(newPassword)),
      new Date().toISOString(),
      found.user.id
    );
    revokeAllUserSessions(found.user.id, req.auth!.sessionId);

    logAudit({
      actorUserId: found.user.id,
      actorEmail: found.user.email,
      actorRole: found.user.role,
      targetUserId: found.user.id,
      targetEmail: found.user.email,
      action: 'PASSWORD_CHANGED',
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true, message: 'Password updated and other active sessions revoked.' });
  });

  // POST /api/auth/forgot-password — Non-enumerating reset flow
  router.post('/auth/forgot-password', (req, res) => {
    const email = String((req.body as { email?: string }).email || '').trim().toLowerCase();
    if (!validateEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const found = getUserWithPasswordByEmail(email);
    let resetPreviewUrl: string | undefined;
    let expiresAt: string | undefined;

    if (found && !found.user.isDemo && found.user.isActive && found.user.authProvider === 'local') {
      const db = getAuthDb();
      const rawToken = generateOpaqueToken();
      const tokenHash = hashToken(rawToken);
      const now = new Date();
      expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();

      // Invalidate any previous unused reset tokens for this user
      db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(
        now.toISOString(),
        found.user.id
      );

      db.prepare(`
        INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(crypto.randomUUID(), found.user.id, tokenHash, expiresAt, now.toISOString());

      logAudit({
        actorUserId: found.user.id,
        actorEmail: found.user.email,
        actorRole: found.user.role,
        targetUserId: found.user.id,
        targetEmail: found.user.email,
        action: 'PASSWORD_RESET_REQUESTED',
        ipAddress: getClientIp(req),
      });

      // Because no SMTP provider is configured in this environment, provide a preview link in non-production.
      if (process.env.NODE_ENV !== 'production') {
        resetPreviewUrl = `/reset-password?token=${encodeURIComponent(rawToken)}`;
      }
    }

    return res.json({
      ok: true,
      message: 'If an eligible account exists for that email address, a password reset link has been generated.',
      ...(resetPreviewUrl ? { resetPreviewUrl, expiresAt, emailDeliveryMode: 'preview_only' } : {}),
    });
  });

  // POST /api/auth/reset-password
  router.post('/auth/reset-password', (req, res) => {
    const { token, password, confirmPassword } = req.body as {
      token?: string;
      password?: string;
      confirmPassword?: string;
    };
    const rawToken = String(token || '').trim();
    if (!rawToken) {
      return res.status(400).json({ error: 'Password reset token is missing.' });
    }
    const pwError = validatePasswordStrength(String(password || ''));
    if (pwError) return res.status(400).json({ error: pwError });
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const db = getAuthDb();
    const tokenHash = hashToken(rawToken);
    const row = db
      .prepare('SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ? LIMIT 1')
      .get(tokenHash) as Record<string, unknown> | undefined;

    if (!row) {
      return res.status(400).json({ error: 'This password reset link is invalid.' });
    }
    if (row.used_at) {
      return res.status(400).json({ error: 'This password reset link has already been used.' });
    }
    if (new Date(String(row.expires_at)).getTime() <= Date.now()) {
      return res.status(400).json({ error: 'This password reset link has expired. Please request a new one.' });
    }

    const user = getUserById(String(row.user_id));
    if (!user || !user.isActive) {
      return res.status(403).json({ error: 'Account is inactive or unavailable.' });
    }

    const now = new Date().toISOString();
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
        hashPassword(String(password)),
        now,
        user.id
      );
      db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?').run(now, String(row.id));
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    revokeAllUserSessions(user.id);
    logAudit({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      targetUserId: user.id,
      targetEmail: user.email,
      action: 'PASSWORD_RESET_COMPLETED',
      ipAddress: getClientIp(req),
    });

    return res.json({ ok: true, message: 'Password has been reset successfully. You can now sign in.' });
  });

  // ── User Management Endpoints (Administrator Only) ───────────────────────
  const adminRead = [requireAuth, requireRoles(['administrator'])];
  const adminWrite = [requireAuth, requireRoles(['administrator'], { blockDemoWrite: true })];

  // GET /api/users/audit-logs (registered before /:userId)
  router.get('/users/audit-logs', ...adminRead, (req: AuthedRequest, res) => {
    const limit = Number(req.query.limit || 100);
    res.json({ logs: listAuditLogs(Number.isFinite(limit) ? limit : 100) });
  });

  // GET /api/users/invitations (registered before /:userId)
  router.get('/users/invitations', ...adminRead, (_req: AuthedRequest, res) => {
    res.json({ invitations: listInvitations() });
  });

  // POST /api/users/invitations
  router.post('/users/invitations', ...adminWrite, (req: AuthedRequest, res) => {
    const { email, fullName, departmentId, role } = req.body as {
      email?: string;
      fullName?: string;
      departmentId?: string;
      role?: string;
    };
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(fullName || '').trim();
    const cleanDept = String(departmentId || 'DEV').trim().toUpperCase();
    const cleanRole = String(role || 'employee') as UserRole;

    if (!validateEmail(cleanEmail)) return res.status(400).json({ error: 'Valid email address is required.' });
    if (cleanName.length < 2) return res.status(400).json({ error: 'Full name is required.' });
    if (!departmentExists(cleanDept)) return res.status(400).json({ error: 'Invalid department.' });
    if (!ALL_ROLES.includes(cleanRole)) return res.status(400).json({ error: 'Invalid role selected.' });

    const existing = getUserWithPasswordByEmail(cleanEmail);
    if (existing) return res.status(409).json({ error: 'A user with this email already exists.' });

    const db = getAuthDb();
    const id = crypto.randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const tokenHash = hashToken(generateOpaqueToken());

    db.prepare(`
      INSERT INTO user_invitations (id, email, full_name, department_id, role_code, token_hash, invited_by, status, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
    `).run(id, cleanEmail, cleanName, cleanDept, cleanRole, tokenHash, req.auth!.user.email, expiresAt, now.toISOString());

    logAudit({
      actorUserId: req.auth!.user.id,
      actorEmail: req.auth!.user.email,
      actorRole: req.auth!.user.role,
      targetEmail: cleanEmail,
      action: 'USER_INVITED',
      details: { fullName: cleanName, departmentId: cleanDept, role: cleanRole },
      ipAddress: getClientIp(req),
    });

    res.status(201).json({
      invitation: {
        id,
        email: cleanEmail,
        fullName: cleanName,
        departmentId: cleanDept,
        role: cleanRole,
        status: 'pending',
        expiresAt,
        createdAt: now.toISOString(),
      },
      notice: 'Invitation recorded in database. Email delivery requires SMTP configuration.',
    });
  });

  // GET /api/users
  router.get('/users', ...adminRead, (req: AuthedRequest, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const role = typeof req.query.role === 'string' ? req.query.role : undefined;
    const departmentId = typeof req.query.department === 'string' ? req.query.department : undefined;
    const includeDemo = req.query.includeDemo === 'true';

    const users = listUsers({ search, role, departmentId, includeDemo });
    res.json({ users });
  });

  // GET /api/users/:userId
  router.get('/users/:userId', ...adminRead, (req: AuthedRequest, res) => {
    const user = getUserById(String(req.params.userId));
    if (!user) return res.status(404).json({ error: 'User not found.' });
    const logs = listAuditLogs(50).filter((l) => l.targetUserId === user.id || l.targetEmail === user.email);
    res.json({ user, history: logs });
  });

  // PUT /api/users/:userId
  router.put('/users/:userId', ...adminWrite, (req: AuthedRequest, res) => {
    const target = getUserById(String(req.params.userId));
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (target.isDemo) return res.status(403).json({ error: 'Built-in simulation accounts cannot be modified.' });

    const { fullName, departmentId, title, phone } = req.body as {
      fullName?: string;
      departmentId?: string;
      title?: string;
      phone?: string;
    };
    const nextName = fullName !== undefined ? String(fullName).trim() : target.fullName;
    const nextDept = departmentId !== undefined ? String(departmentId).trim().toUpperCase() : target.departmentId;
    const nextTitle = title !== undefined ? String(title).trim().slice(0, 80) : target.title;
    const nextPhone = phone !== undefined ? String(phone).trim().slice(0, 32) : target.phone;

    if (nextName.length < 2) return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    if (!departmentExists(nextDept)) return res.status(400).json({ error: 'Invalid department.' });

    const db = getAuthDb();
    db.prepare('UPDATE users SET full_name = ?, department_id = ?, title = ?, phone = ?, updated_at = ? WHERE id = ?').run(
      nextName,
      nextDept,
      nextTitle || null,
      nextPhone || null,
      new Date().toISOString(),
      target.id
    );

    const updated = getUserById(target.id)!;
    logAudit({
      actorUserId: req.auth!.user.id,
      actorEmail: req.auth!.user.email,
      actorRole: req.auth!.user.role,
      targetUserId: updated.id,
      targetEmail: updated.email,
      action: 'USER_UPDATED',
      details: { previousDept: target.departmentId, nextDept, nextName, nextTitle },
      ipAddress: getClientIp(req),
    });
    res.json({ user: updated });
  });

  // PATCH /api/users/:userId/role
  router.patch('/users/:userId/role', ...adminWrite, (req: AuthedRequest, res) => {
    const target = getUserById(String(req.params.userId));
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (target.isDemo) return res.status(403).json({ error: 'Built-in simulation accounts cannot be modified.' });

    const { role } = req.body as { role?: string };
    const nextRole = String(role || '') as UserRole;
    if (!ALL_ROLES.includes(nextRole)) {
      return res.status(400).json({ error: 'Invalid role specified.' });
    }
    if (target.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL && nextRole !== 'administrator') {
      return res.status(403).json({ error: 'The primary bootstrapped administrator cannot be demoted.' });
    }
    if (target.role === 'administrator' && nextRole !== 'administrator' && countNonDemoAdmins() <= 1) {
      return res.status(400).json({ error: 'At least one active administrator account must remain.' });
    }

    const previousRole = target.role;
    setUserRole(target.id, nextRole, req.auth!.user.email);
    const updated = getUserById(target.id)!;

    logAudit({
      actorUserId: req.auth!.user.id,
      actorEmail: req.auth!.user.email,
      actorRole: req.auth!.user.role,
      targetUserId: updated.id,
      targetEmail: updated.email,
      action: 'ROLE_CHANGED',
      details: { previousRole, newRole: nextRole },
      ipAddress: getClientIp(req),
    });
    res.json({ user: updated });
  });

  // PATCH /api/users/:userId/status
  router.patch('/users/:userId/status', ...adminWrite, (req: AuthedRequest, res) => {
    const target = getUserById(String(req.params.userId));
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (target.isDemo) return res.status(403).json({ error: 'Built-in simulation accounts cannot be modified.' });

    const { isActive } = req.body as { isActive?: boolean };
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ error: 'isActive boolean is required.' });
    }
    if (!isActive && target.id === req.auth!.user.id) {
      return res.status(400).json({ error: 'You cannot deactivate your own active administrator account.' });
    }
    if (!isActive && target.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
      return res.status(403).json({ error: 'The primary bootstrapped administrator cannot be deactivated.' });
    }
    if (!isActive && target.role === 'administrator' && countNonDemoAdmins() <= 1) {
      return res.status(400).json({ error: 'At least one active administrator account must remain.' });
    }

    const db = getAuthDb();
    db.prepare('UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?').run(
      isActive ? 1 : 0,
      new Date().toISOString(),
      target.id
    );

    if (!isActive) {
      revokeAllUserSessions(target.id);
    }

    const updated = getUserById(target.id)!;
    logAudit({
      actorUserId: req.auth!.user.id,
      actorEmail: req.auth!.user.email,
      actorRole: req.auth!.user.role,
      targetUserId: updated.id,
      targetEmail: updated.email,
      action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
      details: { previousActive: target.isActive, isActive },
      ipAddress: getClientIp(req),
    });
    res.json({ user: updated });
  });

  // Simple RBAC verification probe endpoint for role-protected modules
  router.get('/rbac/check', requireAuth, (req: AuthedRequest, res) => {
    const role = req.auth!.user.role;
    res.json({
      role,
      isDemoSession: req.auth!.isDemoSession,
      permissions: {
        canManageUsers: role === 'administrator' && !req.auth!.isDemoSession,
        canViewUsers: role === 'administrator',
        canManagePolicies: ['administrator', 'director'].includes(role),
        canManageVendors: ['administrator', 'procurement_officer', 'director'].includes(role),
        canApproveDepartment: ['administrator', 'department_manager', 'director'].includes(role),
        canApproveFinance: ['administrator', 'finance_manager', 'director'].includes(role),
        canApproveDirector: ['administrator', 'director'].includes(role),
        canViewReports: ['administrator', 'director', 'finance_manager', 'department_manager', 'procurement_officer'].includes(role),
      },
    });
  });

  return router;
}

// Helper to read public Firebase config apiKey for server-side ID token verification
function pathResolveConfig(): { apiKey?: string } | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    return JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { apiKey?: string };
  } catch {
    return null;
  }
}
