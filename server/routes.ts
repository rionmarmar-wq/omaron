import crypto from 'crypto';
import { Router } from 'express';
import {
  AuthenticatedRequest,
  loadAuthUserByProfileId,
  requireAuth,
  requireRole,
  signAuthToken,
} from './auth.ts';
import { db, generateQrToken, hashPassword, verifyPassword, writeAuditLog } from './db.ts';
import { broadcastToProfile, broadcastToRoles } from './ws.ts';
import type {
  AdminOverviewData,
  AuditLogEntry,
  NotificationItem,
  OfficerSummary,
  StudentDashboardData,
  StudentSummary,
  ViolationCategory,
  ViolationRecord,
  ViolationSeverity,
  ViolationStatus,
} from '../src/types.ts';

export const apiRouter = Router();

function mapStudentRow(row: any): StudentSummary {
  return {
    id: row.id,
    profileId: row.profile_id,
    username: row.username,
    email: row.email,
    fullName: row.full_name,
    avatarUrl: row.avatar_url,
    isActive: row.is_active === 1,
    hasPassword: Boolean(row.password_hash),
    studentNumber: row.student_number,
    qrToken: row.qr_token,
    gradeLevel: row.grade_level,
    section: row.section,
    accumulatedRs: row.accumulated_rs,
    guardianContact: row.guardian_contact,
    createdAt: row.created_at,
  };
}

function mapOfficerRow(row: any): OfficerSummary {
  return {
    id: row.id,
    profileId: row.profile_id,
    username: row.username,
    email: row.email,
    fullName: row.full_name,
    avatarUrl: row.avatar_url,
    isActive: row.is_active === 1,
    hasPassword: Boolean(row.password_hash),
    badgeNumber: row.badge_number,
    department: row.department,
    canMultiSelect: row.can_multi_select === 1,
    createdAt: row.created_at,
  };
}

function mapCategoryRow(row: any): ViolationCategory {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    rsValue: row.rs_value,
    severity: row.severity,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapViolationRow(row: any): ViolationRecord {
  return {
    id: row.id,
    idempotencyKey: row.idempotency_key,
    studentId: row.student_id,
    studentName: row.student_name,
    studentNumber: row.student_number,
    gradeLevel: row.grade_level,
    section: row.section,
    officerId: row.officer_id,
    officerName: row.officer_name,
    badgeNumber: row.badge_number,
    categoryId: row.category_id,
    categoryName: row.category_name_snapshot,
    rsPoints: row.rs_points,
    notes: row.notes,
    location: row.location,
    status: row.status,
    recordedAt: row.recorded_at,
    correctedByName: row.corrected_by_name ?? null,
    correctedAt: row.corrected_at ?? null,
  };
}

const VIOLATION_SELECT_BASE = `
  SELECT
    v.id,
    v.idempotency_key,
    v.student_id,
    sp.full_name AS student_name,
    s.student_number,
    s.grade_level,
    s.section,
    v.officer_id,
    op.full_name AS officer_name,
    o.badge_number,
    v.category_id,
    v.category_name_snapshot,
    v.rs_points,
    v.notes,
    v.location,
    v.status,
    v.recorded_at,
    cp.full_name AS corrected_by_name,
    v.corrected_at
  FROM violations v
  JOIN students s ON s.id = v.student_id
  JOIN profiles sp ON sp.id = s.profile_id
  JOIN officers o ON o.id = v.officer_id
  JOIN profiles op ON op.id = o.profile_id
  LEFT JOIN profiles cp ON cp.id = v.corrected_by
`;

function recomputeStudentRs(studentId: string): number {
  const row = db.prepare(`
    SELECT COALESCE(SUM(rs_points), 0) AS total
    FROM violations
    WHERE student_id = ? AND status = 'recorded'
  `).get(studentId) as { total: number };
  const total = Number(row?.total ?? 0);
  db.prepare('UPDATE students SET accumulated_rs = ? WHERE id = ?').run(total, studentId);
  return total;
}

// ============================================================================
// AUTH & BOOTSTRAP
// ============================================================================

apiRouter.get('/auth/bootstrap-status', (_req, res) => {
  const row = db.prepare("SELECT COUNT(*) AS count FROM profiles WHERE role = 'admin'").get() as { count: number };
  res.json({ initialized: row.count > 0 });
});

apiRouter.post('/auth/bootstrap-admin', (req, res) => {
  const { fullName, username, email, password } = req.body ?? {};
  if (typeof fullName !== 'string' || fullName.trim().length < 2) {
    res.status(400).json({ error: 'Administrator full name is required.' });
    return;
  }
  if (typeof username !== 'string' || username.trim().length < 3) {
    res.status(400).json({ error: 'Username must be at least 3 characters.' });
    return;
  }
  if (typeof password !== 'string' || password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  try {
    const profileId = crypto.randomUUID();
    const createTx = db.transaction(() => {
      const existing = db.prepare("SELECT COUNT(*) AS count FROM profiles WHERE role = 'admin'").get() as { count: number };
      if (existing.count > 0) {
        throw new Error('ALREADY_INITIALIZED');
      }
      db.prepare(`
        INSERT INTO profiles (id, username, email, full_name, role, password_hash, is_active)
        VALUES (?, ?, ?, ?, 'admin', ?, 1)
      `).run(
        profileId,
        username.trim(),
        typeof email === 'string' && email.trim() ? email.trim() : null,
        fullName.trim(),
        hashPassword(password)
      );

      writeAuditLog({
        actorProfileId: profileId,
        actorName: fullName.trim(),
        actorRole: 'admin',
        action: 'ADMIN_BOOTSTRAP',
        entityType: 'profile',
        entityId: profileId,
        details: `Initial system administrator account (${username.trim()}) initialized.`,
      });
    });

    createTx.immediate();
    const user = loadAuthUserByProfileId(profileId);
    if (!user) {
      res.status(500).json({ error: 'Failed to load initialized administrator.' });
      return;
    }
    const token = signAuthToken(user.id, user.role);
    res.status(201).json({ token, user });
  } catch (err: any) {
    if (err?.message === 'ALREADY_INITIALIZED') {
      res.status(409).json({ error: 'System administrator has already been initialized.' });
      return;
    }
    if (err?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).json({ error: 'Username or email is already in use.' });
      return;
    }
    console.error('Bootstrap error:', err);
    res.status(500).json({ error: 'Failed to initialize administrator account.' });
  }
});

apiRouter.post('/auth/login', (req, res) => {
  const { identifier, password } = req.body ?? {};
  if (typeof identifier !== 'string' || !identifier.trim() || typeof password !== 'string' || !password) {
    res.status(400).json({ error: 'Please enter your username/ID and password.' });
    return;
  }

  const trimmed = identifier.trim();
  const profile = db.prepare(`
    SELECT p.id, p.username, p.email, p.full_name, p.role, p.password_hash, p.is_active
    FROM profiles p
    LEFT JOIN students s ON s.profile_id = p.id
    LEFT JOIN officers o ON o.profile_id = p.id
    WHERE p.username = ? OR p.email = ? OR s.student_number = ? OR o.badge_number = ?
    LIMIT 1
  `).get(trimmed, trimmed, trimmed, trimmed) as
    | {
        id: string;
        username: string;
        email: string | null;
        full_name: string;
        role: 'admin' | 'officer' | 'student';
        password_hash: string | null;
        is_active: number;
      }
    | undefined;

  if (!profile) {
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }
  if (profile.is_active !== 1) {
    res.status(403).json({ error: 'This account has been deactivated. Contact an administrator.' });
    return;
  }
  if (!profile.password_hash) {
    res.status(403).json({
      error: 'This account has not been assigned a password yet. Ask an administrator to set a password in Account Management.',
    });
    return;
  }
  if (!verifyPassword(password, profile.password_hash)) {
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }

  const user = loadAuthUserByProfileId(profile.id);
  if (!user) {
    res.status(403).json({ error: 'Associated role profile is incomplete.' });
    return;
  }

  const token = signAuthToken(user.id, user.role);
  res.json({ token, user });
});

apiRouter.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.authUser });
});

// ============================================================================
// SHARED CATEGORIES
// ============================================================================

apiRouter.get('/public-config', (_req, res) => {
  const configured = process.env.APP_URL?.trim();
  const appUrl = configured && configured !== 'MY_APP_URL' ? configured.replace(/\/+$/, '') : null;
  res.json({ appUrl });
});

apiRouter.get('/categories', requireAuth, (req: AuthenticatedRequest, res) => {
  const includeInactive = req.query.includeInactive === 'true' && req.authUser?.role === 'admin';
  const rows = includeInactive
    ? db.prepare('SELECT * FROM violation_categories ORDER BY is_active DESC, name ASC').all()
    : db.prepare('SELECT * FROM violation_categories WHERE is_active = 1 ORDER BY name ASC').all();
  res.json({ categories: rows.map(mapCategoryRow) });
});

// ============================================================================
// OFFICER / GUARD ROUTES
// ============================================================================

function parseScannedToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const url = new URL(trimmed);
      const match = url.pathname.match(/\/scan\/([^/?#]+)/i);
      if (match?.[1]) return decodeURIComponent(match[1]).trim();
    }
  } catch {
    // Fall through
  }
  const match = trimmed.match(/\/scan\/([^/?#\s]+)/i);
  if (match?.[1]) return decodeURIComponent(match[1]).trim();
  return trimmed;
}

apiRouter.get('/officer/lookup-qr', requireAuth, requireRole('officer'), (req: AuthenticatedRequest, res) => {
  const rawToken = typeof req.query.token === 'string' ? req.query.token : '';
  const token = parseScannedToken(rawToken);
  if (!token) {
    res.status(400).json({ error: 'QR token or student number is required.' });
    return;
  }

  const row = db.prepare(`
    SELECT s.*, p.username, p.email, p.full_name, p.avatar_url, p.is_active, p.password_hash
    FROM students s
    JOIN profiles p ON p.id = s.profile_id
    WHERE s.qr_token = ? OR s.student_number = ?
    LIMIT 1
  `).get(token, token) as any;

  if (!row) {
    res.status(404).json({ error: 'Unrecognized QR code. No matching student exists in the registry.' });
    return;
  }
  if (row.is_active !== 1) {
    res.status(403).json({ error: 'Student account is currently deactivated.' });
    return;
  }

  res.json({ student: mapStudentRow(row) });
});

apiRouter.get('/officer/search-students', requireAuth, requireRole('officer'), (req: AuthenticatedRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) {
    const rows = db.prepare(`
      SELECT s.*, p.username, p.email, p.full_name, p.avatar_url, p.is_active, p.password_hash
      FROM students s
      JOIN profiles p ON p.id = s.profile_id
      WHERE p.is_active = 1
      ORDER BY p.full_name ASC
      LIMIT 15
    `).all();
    res.json({ students: rows.map(mapStudentRow) });
    return;
  }

  const pattern = `%${q}%`;
  const rows = db.prepare(`
    SELECT s.*, p.username, p.email, p.full_name, p.avatar_url, p.is_active, p.password_hash
    FROM students s
    JOIN profiles p ON p.id = s.profile_id
    WHERE p.is_active = 1 AND (s.student_number LIKE ? OR p.full_name LIKE ?)
    ORDER BY p.full_name ASC
    LIMIT 20
  `).all(pattern, pattern);
  res.json({ students: rows.map(mapStudentRow) });
});

apiRouter.post('/officer/violations', requireAuth, requireRole('officer'), (req: AuthenticatedRequest, res) => {
  const officerProfile = req.authUser!;
  if (!officerProfile.officerId) {
    res.status(403).json({ error: 'Officer profile is missing.' });
    return;
  }

  const { studentId, categoryIds, idempotencyKey, location, notes } = req.body ?? {};
  if (typeof studentId !== 'string' || !studentId.trim()) {
    res.status(400).json({ error: 'Student ID is required.' });
    return;
  }
  if (!Array.isArray(categoryIds) || categoryIds.length === 0) {
    res.status(400).json({ error: 'Select at least one violation category.' });
    return;
  }
  const uniqueCategoryIds = Array.from(new Set(categoryIds.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)));
  if (uniqueCategoryIds.length === 0) {
    res.status(400).json({ error: 'Valid violation categories are required.' });
    return;
  }
  if (uniqueCategoryIds.length > 1 && !officerProfile.canMultiSelect) {
    res.status(403).json({ error: 'Your officer account is configured for single-violation recording only.' });
    return;
  }
  if (typeof idempotencyKey !== 'string' || idempotencyKey.trim().length < 8) {
    res.status(400).json({ error: 'Valid submission idempotency key is required.' });
    return;
  }

  const cleanNotes = typeof notes === 'string' && notes.trim() ? notes.trim().slice(0, 500) : null;
  const cleanLocation = typeof location === 'string' && location.trim() ? location.trim().slice(0, 120) : null;

  try {
    const result = db.transaction(() => {
      const studentRow = db.prepare(`
        SELECT s.id, s.profile_id, s.student_number, p.full_name, p.is_active
        FROM students s
        JOIN profiles p ON p.id = s.profile_id
        WHERE s.id = ?
      `).get(studentId.trim()) as
        | { id: string; profile_id: string; student_number: string; full_name: string; is_active: number }
        | undefined;

      if (!studentRow || studentRow.is_active !== 1) {
        throw new Error('STUDENT_NOT_FOUND');
      }

      // Check idempotency across the batch
      const firstKey = `${idempotencyKey.trim()}:${uniqueCategoryIds[0]}`;
      const existingBatch = db.prepare('SELECT id FROM violations WHERE idempotency_key = ?').get(firstKey) as
        | { id: string }
        | undefined;

      if (existingBatch) {
        const currentRs = (db.prepare('SELECT accumulated_rs FROM students WHERE id = ?').get(studentRow.id) as { accumulated_rs: number }).accumulated_rs;
        return {
          duplicate: true,
          studentProfileId: studentRow.profile_id,
          accumulatedRs: currentRs,
          createdIds: [] as string[],
          addedRs: 0,
        };
      }

      const categories: Array<{ id: string; name: string; rs_value: number }> = [];
      for (const catId of uniqueCategoryIds) {
        const cat = db.prepare(`
          SELECT id, name, rs_value
          FROM violation_categories
          WHERE id = ? AND is_active = 1
        `).get(catId) as { id: string; name: string; rs_value: number } | undefined;
        if (!cat) {
          throw new Error(`INVALID_CATEGORY:${catId}`);
        }
        categories.push(cat);
      }

      const createdIds: string[] = [];
      let addedRs = 0;

      for (const cat of categories) {
        const violationId = crypto.randomUUID();
        const key = `${idempotencyKey.trim()}:${cat.id}`;
        db.prepare(`
          INSERT INTO violations (
            id, idempotency_key, student_id, officer_id, category_id,
            category_name_snapshot, rs_points, notes, location, status
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'recorded')
        `).run(
          violationId,
          key,
          studentRow.id,
          officerProfile.officerId,
          cat.id,
          cat.name,
          cat.rs_value,
          cleanNotes,
          cleanLocation
        );
        createdIds.push(violationId);
        addedRs += cat.rs_value;
      }

      const newAccumulatedRs = recomputeStudentRs(studentRow.id);

      const categoryNames = categories.map((c) => `${c.name} (${c.rs_value} Rs)`).join(', ');
      const notifId = crypto.randomUUID();
      db.prepare(`
        INSERT INTO notifications (id, recipient_profile_id, title, message, violation_id)
        VALUES (?, ?, ?, ?, ?)
      `).run(
        notifId,
        studentRow.profile_id,
        'New Violation Recorded',
        `${categoryNames} recorded by ${officerProfile.fullName}${cleanLocation ? ` at ${cleanLocation}` : ''}. Total accumulated Rs is now ${newAccumulatedRs} Rs.`,
        createdIds[0]
      );

      writeAuditLog({
        actorProfileId: officerProfile.id,
        actorName: officerProfile.fullName,
        actorRole: 'officer',
        action: 'VIOLATION_RECORDED',
        entityType: 'student',
        entityId: studentRow.id,
        details: `Recorded ${categoryNames} (+${addedRs} Rs) for ${studentRow.full_name} (${studentRow.student_number}). New total: ${newAccumulatedRs} Rs.`,
      });

      return {
        duplicate: false,
        studentProfileId: studentRow.profile_id,
        studentName: studentRow.full_name,
        studentNumber: studentRow.student_number,
        accumulatedRs: newAccumulatedRs,
        createdIds,
        addedRs,
        categoryNames,
      };
    }).immediate();

    const createdRecords =
      result.createdIds.length > 0
        ? db
            .prepare(`${VIOLATION_SELECT_BASE} WHERE v.id IN (${result.createdIds.map(() => '?').join(',')}) ORDER BY v.recorded_at DESC`)
            .all(...result.createdIds)
            .map(mapViolationRow)
        : [];

    if (!result.duplicate) {
      broadcastToProfile(result.studentProfileId, 'violation:recorded', {
        accumulatedRs: result.accumulatedRs,
        violations: createdRecords,
      });
      broadcastToRoles(['admin'], 'violation:recorded', {
        violations: createdRecords,
      });
    }

    res.status(result.duplicate ? 200 : 201).json({
      duplicate: result.duplicate,
      accumulatedRs: result.accumulatedRs,
      addedRs: result.addedRs,
      violations: createdRecords,
    });
  } catch (err: any) {
    if (err?.message === 'STUDENT_NOT_FOUND') {
      res.status(404).json({ error: 'Student record not found or inactive.' });
      return;
    }
    if (typeof err?.message === 'string' && err.message.startsWith('INVALID_CATEGORY:')) {
      res.status(400).json({ error: 'One or more selected violation categories are inactive or unavailable.' });
      return;
    }
    console.error('Record violation error:', err);
    res.status(500).json({ error: 'Failed to save violation record.' });
  }
});

apiRouter.get('/officer/history', requireAuth, requireRole('officer'), (req: AuthenticatedRequest, res) => {
  const officerId = req.authUser?.officerId;
  if (!officerId) {
    res.status(403).json({ error: 'Officer profile missing.' });
    return;
  }
  const rows = db.prepare(`
    ${VIOLATION_SELECT_BASE}
    WHERE v.officer_id = ?
    ORDER BY v.recorded_at DESC
    LIMIT 100
  `).all(officerId);
  res.json({ violations: rows.map(mapViolationRow) });
});

// ============================================================================
// STUDENT ROUTES (STRICTLY SELF-SCOPED)
// ============================================================================

apiRouter.get('/student/dashboard', requireAuth, requireRole('student'), (req: AuthenticatedRequest, res) => {
  const profileId = req.authUser!.id;
  const studentRow = db.prepare(`
    SELECT s.*, p.username, p.email, p.full_name, p.avatar_url, p.is_active, p.password_hash
    FROM students s
    JOIN profiles p ON p.id = s.profile_id
    WHERE s.profile_id = ?
    LIMIT 1
  `).get(profileId) as any;

  if (!studentRow) {
    res.status(404).json({ error: 'Student profile not found.' });
    return;
  }

  const violationRows = db.prepare(`
    ${VIOLATION_SELECT_BASE}
    WHERE v.student_id = ?
    ORDER BY v.recorded_at DESC
  `).all(studentRow.id);

  const notificationRows = db.prepare(`
    SELECT id, recipient_profile_id, title, message, violation_id, is_read, created_at
    FROM notifications
    WHERE recipient_profile_id = ?
    ORDER BY created_at DESC
    LIMIT 50
  `).all(profileId) as any[];

  const notifications: NotificationItem[] = notificationRows.map((n) => ({
    id: n.id,
    recipientProfileId: n.recipient_profile_id,
    title: n.title,
    message: n.message,
    violationId: n.violation_id,
    isRead: n.is_read === 1,
    createdAt: n.created_at,
  }));

  const payload: StudentDashboardData = {
    student: mapStudentRow(studentRow),
    violations: violationRows.map(mapViolationRow),
    notifications,
    unreadCount: notifications.filter((n) => !n.isRead).length,
  };

  res.json(payload);
});

apiRouter.post('/student/notifications/read', requireAuth, requireRole('student'), (req: AuthenticatedRequest, res) => {
  const profileId = req.authUser!.id;
  db.prepare('UPDATE notifications SET is_read = 1 WHERE recipient_profile_id = ? AND is_read = 0').run(profileId);
  res.json({ ok: true });
});

// ============================================================================
// ADMINISTRATOR ROUTES
// ============================================================================

apiRouter.get('/admin/overview', requireAuth, requireRole('admin'), (_req, res) => {
  const totalStudents = (db.prepare('SELECT COUNT(*) AS c FROM students').get() as { c: number }).c;
  const activeStudents = (
    db.prepare('SELECT COUNT(*) AS c FROM students s JOIN profiles p ON p.id = s.profile_id WHERE p.is_active = 1').get() as {
      c: number;
    }
  ).c;
  const totalOfficers = (db.prepare('SELECT COUNT(*) AS c FROM officers').get() as { c: number }).c;
  const totalViolations = (
    db.prepare("SELECT COUNT(*) AS c FROM violations WHERE status = 'recorded'").get() as { c: number }
  ).c;
  const totalActiveRs = (
    db.prepare("SELECT COALESCE(SUM(rs_points), 0) AS s FROM violations WHERE status = 'recorded'").get() as { s: number }
  ).s;

  const topCategories = db.prepare(`
    SELECT
      v.category_id AS categoryId,
      v.category_name_snapshot AS categoryName,
      COUNT(*) AS count,
      SUM(v.rs_points) AS totalRs
    FROM violations v
    WHERE v.status = 'recorded'
    GROUP BY v.category_id, v.category_name_snapshot
    ORDER BY count DESC, totalRs DESC
    LIMIT 6
  `).all() as AdminOverviewData['topCategories'];

  const recentRows = db.prepare(`
    ${VIOLATION_SELECT_BASE}
    ORDER BY v.recorded_at DESC
    LIMIT 12
  `).all();

  const overview: AdminOverviewData = {
    totalStudents,
    activeStudents,
    totalOfficers,
    totalViolations,
    totalActiveRs,
    topCategories,
    recentViolations: recentRows.map(mapViolationRow),
  };

  res.json(overview);
});

apiRouter.get('/admin/students', requireAuth, requireRole('admin'), (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const rows = q
    ? db
        .prepare(`
          SELECT s.*, p.username, p.email, p.full_name, p.avatar_url, p.is_active, p.password_hash
          FROM students s
          JOIN profiles p ON p.id = s.profile_id
          WHERE s.student_number LIKE ? OR p.full_name LIKE ? OR s.grade_level LIKE ? OR s.section LIKE ?
          ORDER BY p.full_name ASC
        `)
        .all(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`)
    : db
        .prepare(`
          SELECT s.*, p.username, p.email, p.full_name, p.avatar_url, p.is_active, p.password_hash
          FROM students s
          JOIN profiles p ON p.id = s.profile_id
          ORDER BY p.full_name ASC
        `)
        .all();

  res.json({ students: rows.map(mapStudentRow) });
});

apiRouter.post('/admin/students', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const admin = req.authUser!;
  const { fullName, studentNumber, gradeLevel, section, email, guardianContact, password } = req.body ?? {};

  if (typeof fullName !== 'string' || fullName.trim().length < 2) {
    res.status(400).json({ error: 'Student full name is required.' });
    return;
  }
  if (typeof studentNumber !== 'string' || studentNumber.trim().length < 3) {
    res.status(400).json({ error: 'Student number is required.' });
    return;
  }
  if (typeof gradeLevel !== 'string' || !gradeLevel.trim() || typeof section !== 'string' || !section.trim()) {
    res.status(400).json({ error: 'Grade level and section are required.' });
    return;
  }
  if (typeof password !== 'string' || password.length < 6) {
    res.status(400).json({ error: 'Initial password must be at least 6 characters.' });
    return;
  }

  try {
    const profileId = crypto.randomUUID();
    const studentId = crypto.randomUUID();
    const qrToken = generateQrToken();
    const cleanNum = studentNumber.trim();
    const cleanEmail = typeof email === 'string' && email.trim() ? email.trim() : null;

    db.transaction(() => {
      db.prepare(`
        INSERT INTO profiles (id, username, email, full_name, role, password_hash, is_active)
        VALUES (?, ?, ?, ?, 'student', ?, 1)
      `).run(profileId, cleanNum, cleanEmail, fullName.trim(), hashPassword(password));

      db.prepare(`
        INSERT INTO students (id, profile_id, student_number, qr_token, grade_level, section, accumulated_rs, guardian_contact)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?)
      `).run(
        studentId,
        profileId,
        cleanNum,
        qrToken,
        gradeLevel.trim(),
        section.trim(),
        typeof guardianContact === 'string' && guardianContact.trim() ? guardianContact.trim() : null
      );

      writeAuditLog({
        actorProfileId: admin.id,
        actorName: admin.fullName,
        actorRole: 'admin',
        action: 'STUDENT_CREATED',
        entityType: 'student',
        entityId: studentId,
        details: `Created student account for ${fullName.trim()} (${cleanNum}, ${gradeLevel.trim()} - ${section.trim()}).`,
      });
    })();

    const row = db.prepare(`
      SELECT s.*, p.username, p.email, p.full_name, p.avatar_url, p.is_active, p.password_hash
      FROM students s JOIN profiles p ON p.id = s.profile_id WHERE s.id = ?
    `).get(studentId);
    res.status(201).json({ student: mapStudentRow(row) });
  } catch (err: any) {
    if (err?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).json({ error: 'A user with this student number or email already exists.' });
      return;
    }
    console.error('Create student error:', err);
    res.status(500).json({ error: 'Failed to create student account.' });
  }
});

apiRouter.post('/admin/students/import', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const admin = req.authUser!;
  const rows = req.body?.students;
  if (!Array.isArray(rows) || rows.length === 0) {
    res.status(400).json({ error: 'Provide at least one student row to import.' });
    return;
  }
  if (rows.length > 500) {
    res.status(400).json({ error: 'Maximum 500 students per import batch.' });
    return;
  }

  let imported = 0;
  let skipped = 0;
  const errors: string[] = [];

  try {
    db.transaction(() => {
      const insertProfile = db.prepare(`
        INSERT INTO profiles (id, username, email, full_name, role, password_hash, is_active)
        VALUES (?, ?, ?, ?, 'student', ?, 1)
      `);
      const insertStudent = db.prepare(`
        INSERT INTO students (id, profile_id, student_number, qr_token, grade_level, section, accumulated_rs, guardian_contact)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?)
      `);
      const checkExists = db.prepare(`
        SELECT 1 FROM profiles p LEFT JOIN students s ON s.profile_id = p.id
        WHERE p.username = ? OR s.student_number = ? LIMIT 1
      `);

      for (let i = 0; i < rows.length; i++) {
        const item = rows[i] ?? {};
        const fullName = typeof item.fullName === 'string' ? item.fullName.trim() : '';
        const studentNumber = typeof item.studentNumber === 'string' ? item.studentNumber.trim() : '';
        const gradeLevel = typeof item.gradeLevel === 'string' ? item.gradeLevel.trim() : '';
        const section = typeof item.section === 'string' ? item.section.trim() : '';
        const email = typeof item.email === 'string' && item.email.trim() ? item.email.trim() : null;
        const guardianContact =
          typeof item.guardianContact === 'string' && item.guardianContact.trim() ? item.guardianContact.trim() : null;
        const password = typeof item.password === 'string' && item.password.length >= 6 ? item.password : null;

        if (!fullName || !studentNumber || !gradeLevel || !section) {
          skipped += 1;
          errors.push(`Row ${i + 1}: missing required fullName, studentNumber, gradeLevel, or section.`);
          continue;
        }

        if (checkExists.get(studentNumber, studentNumber)) {
          skipped += 1;
          errors.push(`Row ${i + 1} (${studentNumber}): student number already exists.`);
          continue;
        }

        const profileId = crypto.randomUUID();
        const studentId = crypto.randomUUID();
        insertProfile.run(profileId, studentNumber, email, fullName, password ? hashPassword(password) : null);
        insertStudent.run(studentId, profileId, studentNumber, generateQrToken(), gradeLevel, section, guardianContact);
        imported += 1;
      }

      if (imported > 0) {
        writeAuditLog({
          actorProfileId: admin.id,
          actorName: admin.fullName,
          actorRole: 'admin',
          action: 'STUDENTS_BULK_IMPORTED',
          entityType: 'student',
          entityId: 'batch',
          details: `Imported ${imported} student account(s) via spreadsheet (${skipped} skipped).`,
        });
      }
    })();

    res.status(201).json({ imported, skipped, errors: errors.slice(0, 20) });
  } catch (err: any) {
    if (err?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).json({ error: 'Duplicate email encountered during import.' });
      return;
    }
    console.error('Bulk import error:', err);
    res.status(500).json({ error: 'Failed to import student batch.' });
  }
});

apiRouter.patch('/admin/students/:id', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const admin = req.authUser!;
  const studentId = String(req.params.id);
  const { fullName, studentNumber, gradeLevel, section, email, guardianContact, isActive, password, regenerateQr } = req.body ?? {};

  const existing = db.prepare(`
    SELECT s.*, p.username, p.email, p.full_name, p.is_active
    FROM students s JOIN profiles p ON p.id = s.profile_id
    WHERE s.id = ?
  `).get(studentId) as any;

  if (!existing) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }

  try {
    db.transaction(() => {
      if (typeof fullName === 'string' && fullName.trim()) {
        db.prepare("UPDATE profiles SET full_name = ?, updated_at = datetime('now') WHERE id = ?").run(
          fullName.trim(),
          existing.profile_id
        );
      }
      if (typeof studentNumber === 'string' && studentNumber.trim().length >= 3) {
        const cleanNum = studentNumber.trim();
        db.prepare("UPDATE profiles SET username = ?, updated_at = datetime('now') WHERE id = ?").run(
          cleanNum,
          existing.profile_id
        );
        db.prepare('UPDATE students SET student_number = ? WHERE id = ?').run(cleanNum, studentId);
      }
      if (email !== undefined) {
        db.prepare("UPDATE profiles SET email = ?, updated_at = datetime('now') WHERE id = ?").run(
          typeof email === 'string' && email.trim() ? email.trim() : null,
          existing.profile_id
        );
      }
      if (typeof isActive === 'boolean') {
        db.prepare("UPDATE profiles SET is_active = ?, updated_at = datetime('now') WHERE id = ?").run(
          isActive ? 1 : 0,
          existing.profile_id
        );
      }
      if (typeof password === 'string' && password.length > 0) {
        if (password.length < 6) {
          throw new Error('PASSWORD_TOO_SHORT');
        }
        db.prepare("UPDATE profiles SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
          hashPassword(password),
          existing.profile_id
        );
      }
      if (typeof gradeLevel === 'string' && gradeLevel.trim()) {
        db.prepare('UPDATE students SET grade_level = ? WHERE id = ?').run(gradeLevel.trim(), studentId);
      }
      if (typeof section === 'string' && section.trim()) {
        db.prepare('UPDATE students SET section = ? WHERE id = ?').run(section.trim(), studentId);
      }
      if (guardianContact !== undefined) {
        db.prepare('UPDATE students SET guardian_contact = ? WHERE id = ?').run(
          typeof guardianContact === 'string' && guardianContact.trim() ? guardianContact.trim() : null,
          studentId
        );
      }
      if (regenerateQr === true) {
        db.prepare('UPDATE students SET qr_token = ? WHERE id = ?').run(generateQrToken(), studentId);
      }

      writeAuditLog({
        actorProfileId: admin.id,
        actorName: admin.fullName,
        actorRole: 'admin',
        action: 'STUDENT_UPDATED',
        entityType: 'student',
        entityId: studentId,
        details: `Updated student ${typeof studentNumber === 'string' && studentNumber.trim() ? studentNumber.trim() : existing.student_number}${password ? ' (password updated)' : ''}${regenerateQr ? ' (QR rotated)' : ''}.`,
      });
    })();

    const updated = db.prepare(`
      SELECT s.*, p.username, p.email, p.full_name, p.avatar_url, p.is_active, p.password_hash
      FROM students s JOIN profiles p ON p.id = s.profile_id WHERE s.id = ?
    `).get(studentId);
    res.json({ student: mapStudentRow(updated) });
  } catch (err: any) {
    if (err?.message === 'PASSWORD_TOO_SHORT') {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    if (err?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).json({ error: 'Student number or email already belongs to another user.' });
      return;
    }
    console.error('Update student error:', err);
    res.status(500).json({ error: 'Failed to update student.' });
  }
});

apiRouter.get('/admin/officers', requireAuth, requireRole('admin'), (_req, res) => {
  const rows = db.prepare(`
    SELECT o.*, p.username, p.email, p.full_name, p.avatar_url, p.is_active, p.password_hash
    FROM officers o
    JOIN profiles p ON p.id = o.profile_id
    ORDER BY p.full_name ASC
  `).all();
  res.json({ officers: rows.map(mapOfficerRow) });
});

apiRouter.post('/admin/officers', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const admin = req.authUser!;
  const { fullName, badgeNumber, department, email, canMultiSelect, password } = req.body ?? {};

  if (typeof fullName !== 'string' || fullName.trim().length < 2) {
    res.status(400).json({ error: 'Officer full name is required.' });
    return;
  }
  if (typeof badgeNumber !== 'string' || badgeNumber.trim().length < 3) {
    res.status(400).json({ error: 'Badge / ID number is required.' });
    return;
  }
  if (typeof department !== 'string' || !department.trim()) {
    res.status(400).json({ error: 'Department or post assignment is required.' });
    return;
  }
  if (typeof password !== 'string' || password.length < 6) {
    res.status(400).json({ error: 'Initial password must be at least 6 characters.' });
    return;
  }

  try {
    const profileId = crypto.randomUUID();
    const officerId = crypto.randomUUID();
    const cleanBadge = badgeNumber.trim();
    const cleanEmail = typeof email === 'string' && email.trim() ? email.trim() : null;

    db.transaction(() => {
      db.prepare(`
        INSERT INTO profiles (id, username, email, full_name, role, password_hash, is_active)
        VALUES (?, ?, ?, ?, 'officer', ?, 1)
      `).run(profileId, cleanBadge, cleanEmail, fullName.trim(), hashPassword(password));

      db.prepare(`
        INSERT INTO officers (id, profile_id, badge_number, department, can_multi_select)
        VALUES (?, ?, ?, ?, ?)
      `).run(officerId, profileId, cleanBadge, department.trim(), canMultiSelect === false ? 0 : 1);

      writeAuditLog({
        actorProfileId: admin.id,
        actorName: admin.fullName,
        actorRole: 'admin',
        action: 'OFFICER_CREATED',
        entityType: 'officer',
        entityId: officerId,
        details: `Created officer account for ${fullName.trim()} (${cleanBadge}, ${department.trim()}).`,
      });
    })();

    const row = db.prepare(`
      SELECT o.*, p.username, p.email, p.full_name, p.avatar_url, p.is_active, p.password_hash
      FROM officers o JOIN profiles p ON p.id = o.profile_id WHERE o.id = ?
    `).get(officerId);
    res.status(201).json({ officer: mapOfficerRow(row) });
  } catch (err: any) {
    if (err?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).json({ error: 'Badge number or email is already registered.' });
      return;
    }
    console.error('Create officer error:', err);
    res.status(500).json({ error: 'Failed to create officer account.' });
  }
});

apiRouter.patch('/admin/officers/:id', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const admin = req.authUser!;
  const officerId = String(req.params.id);
  const { fullName, department, email, canMultiSelect, isActive, password } = req.body ?? {};

  const existing = db.prepare(`
    SELECT o.*, p.username, p.email, p.full_name, p.is_active
    FROM officers o JOIN profiles p ON p.id = o.profile_id
    WHERE o.id = ?
  `).get(officerId) as any;

  if (!existing) {
    res.status(404).json({ error: 'Officer not found.' });
    return;
  }

  try {
    db.transaction(() => {
      if (typeof fullName === 'string' && fullName.trim()) {
        db.prepare("UPDATE profiles SET full_name = ?, updated_at = datetime('now') WHERE id = ?").run(
          fullName.trim(),
          existing.profile_id
        );
      }
      if (email !== undefined) {
        db.prepare("UPDATE profiles SET email = ?, updated_at = datetime('now') WHERE id = ?").run(
          typeof email === 'string' && email.trim() ? email.trim() : null,
          existing.profile_id
        );
      }
      if (typeof isActive === 'boolean') {
        db.prepare("UPDATE profiles SET is_active = ?, updated_at = datetime('now') WHERE id = ?").run(
          isActive ? 1 : 0,
          existing.profile_id
        );
      }
      if (typeof password === 'string' && password.length > 0) {
        if (password.length < 6) {
          throw new Error('PASSWORD_TOO_SHORT');
        }
        db.prepare("UPDATE profiles SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
          hashPassword(password),
          existing.profile_id
        );
      }
      if (typeof department === 'string' && department.trim()) {
        db.prepare('UPDATE officers SET department = ? WHERE id = ?').run(department.trim(), officerId);
      }
      if (typeof canMultiSelect === 'boolean') {
        db.prepare('UPDATE officers SET can_multi_select = ? WHERE id = ?').run(canMultiSelect ? 1 : 0, officerId);
      }

      writeAuditLog({
        actorProfileId: admin.id,
        actorName: admin.fullName,
        actorRole: 'admin',
        action: 'OFFICER_UPDATED',
        entityType: 'officer',
        entityId: officerId,
        details: `Updated officer ${existing.badge_number}${password ? ' (password updated)' : ''}.`,
      });
    })();

    const updated = db.prepare(`
      SELECT o.*, p.username, p.email, p.full_name, p.avatar_url, p.is_active, p.password_hash
      FROM officers o JOIN profiles p ON p.id = o.profile_id WHERE o.id = ?
    `).get(officerId);
    res.json({ officer: mapOfficerRow(updated) });
  } catch (err: any) {
    if (err?.message === 'PASSWORD_TOO_SHORT') {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    if (err?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).json({ error: 'Email already belongs to another user.' });
      return;
    }
    console.error('Update officer error:', err);
    res.status(500).json({ error: 'Failed to update officer.' });
  }
});

apiRouter.get('/admin/categories', requireAuth, requireRole('admin'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM violation_categories ORDER BY is_active DESC, name ASC').all();
  res.json({ categories: rows.map(mapCategoryRow) });
});

apiRouter.post('/admin/categories', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const admin = req.authUser!;
  const { name, description, rsValue, severity } = req.body ?? {};
  const parsedRs = Number(rsValue);
  const allowedSeverities: ViolationSeverity[] = ['minor', 'moderate', 'major'];

  if (typeof name !== 'string' || name.trim().length < 2) {
    res.status(400).json({ error: 'Category name is required.' });
    return;
  }
  if (!Number.isInteger(parsedRs) || parsedRs <= 0 || parsedRs > 100) {
    res.status(400).json({ error: 'Rs value must be a whole number between 1 and 100.' });
    return;
  }
  if (!allowedSeverities.includes(severity)) {
    res.status(400).json({ error: 'Valid severity (minor, moderate, major) is required.' });
    return;
  }

  try {
    const id = crypto.randomUUID();
    db.transaction(() => {
      db.prepare(`
        INSERT INTO violation_categories (id, name, description, rs_value, severity, is_active)
        VALUES (?, ?, ?, ?, ?, 1)
      `).run(id, name.trim(), typeof description === 'string' && description.trim() ? description.trim() : name.trim(), parsedRs, severity);

      writeAuditLog({
        actorProfileId: admin.id,
        actorName: admin.fullName,
        actorRole: 'admin',
        action: 'CATEGORY_CREATED',
        entityType: 'violation_category',
        entityId: id,
        details: `Created violation category "${name.trim()}" (${parsedRs} Rs, ${severity}).`,
      });
    })();

    const row = db.prepare('SELECT * FROM violation_categories WHERE id = ?').get(id);
    const category = mapCategoryRow(row);
    broadcastToRoles(['officer', 'admin'], 'category:updated', { category });
    res.status(201).json({ category });
  } catch (err: any) {
    if (err?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).json({ error: 'A violation category with this name already exists.' });
      return;
    }
    console.error('Create category error:', err);
    res.status(500).json({ error: 'Failed to create violation category.' });
  }
});

apiRouter.patch('/admin/categories/:id', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const admin = req.authUser!;
  const id = String(req.params.id);
  const { name, description, rsValue, severity, isActive } = req.body ?? {};

  const existing = db.prepare('SELECT * FROM violation_categories WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Violation category not found.' });
    return;
  }

  const nextName = typeof name === 'string' && name.trim() ? name.trim() : existing.name;
  const nextDesc = typeof description === 'string' && description.trim() ? description.trim() : existing.description;
  const nextRs = rsValue !== undefined ? Number(rsValue) : existing.rs_value;
  const nextSev = severity !== undefined ? severity : existing.severity;
  const nextActive = typeof isActive === 'boolean' ? (isActive ? 1 : 0) : existing.is_active;

  if (!Number.isInteger(nextRs) || nextRs <= 0 || nextRs > 100) {
    res.status(400).json({ error: 'Rs value must be an integer between 1 and 100.' });
    return;
  }
  if (!['minor', 'moderate', 'major'].includes(nextSev)) {
    res.status(400).json({ error: 'Invalid severity value.' });
    return;
  }

  try {
    db.transaction(() => {
      db.prepare(`
        UPDATE violation_categories
        SET name = ?, description = ?, rs_value = ?, severity = ?, is_active = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(nextName, nextDesc, nextRs, nextSev, nextActive, id);

      writeAuditLog({
        actorProfileId: admin.id,
        actorName: admin.fullName,
        actorRole: 'admin',
        action: 'CATEGORY_UPDATED',
        entityType: 'violation_category',
        entityId: id,
        details: `Updated category "${nextName}" (${nextRs} Rs, ${nextSev}, active=${nextActive === 1}).`,
      });
    })();

    const row = db.prepare('SELECT * FROM violation_categories WHERE id = ?').get(id);
    const category = mapCategoryRow(row);
    broadcastToRoles(['officer', 'admin'], 'category:updated', { category });
    res.json({ category });
  } catch (err: any) {
    if (err?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).json({ error: 'Category name already exists.' });
      return;
    }
    console.error('Update category error:', err);
    res.status(500).json({ error: 'Failed to update violation category.' });
  }
});

apiRouter.get('/admin/violations', requireAuth, requireRole('admin'), (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

  const conditions: string[] = [];
  const params: string[] = [];

  if (q) {
    conditions.push('(sp.full_name LIKE ? OR s.student_number LIKE ? OR v.category_name_snapshot LIKE ? OR op.full_name LIKE ?)');
    const p = `%${q}%`;
    params.push(p, p, p, p);
  }
  if (status && ['recorded', 'corrected', 'voided'].includes(status)) {
    conditions.push('v.status = ?');
    params.push(status);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db.prepare(`
    ${VIOLATION_SELECT_BASE}
    ${whereSql}
    ORDER BY v.recorded_at DESC
    LIMIT 200
  `).all(...params);

  res.json({ violations: rows.map(mapViolationRow) });
});

apiRouter.patch('/admin/violations/:id/status', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const admin = req.authUser!;
  const violationId = String(req.params.id);
  const { status, reason, rsPoints } = req.body ?? {};
  const allowed: ViolationStatus[] = ['recorded', 'corrected', 'voided'];

  if (!allowed.includes(status)) {
    res.status(400).json({ error: 'Status must be recorded, corrected, or voided.' });
    return;
  }
  if (typeof reason !== 'string' || reason.trim().length < 3) {
    res.status(400).json({ error: 'A clear audit reason is required when modifying a violation record.' });
    return;
  }

  const existing = db.prepare(`
    SELECT v.*, s.profile_id AS student_profile_id, s.student_number, sp.full_name AS student_name
    FROM violations v
    JOIN students s ON s.id = v.student_id
    JOIN profiles sp ON sp.id = s.profile_id
    WHERE v.id = ?
  `).get(violationId) as any;

  if (!existing) {
    res.status(404).json({ error: 'Violation record not found.' });
    return;
  }

  const nextPoints =
    rsPoints !== undefined && Number.isInteger(Number(rsPoints)) && Number(rsPoints) > 0
      ? Number(rsPoints)
      : existing.rs_points;

  const result = db.transaction(() => {
    db.prepare(`
      UPDATE violations
      SET status = ?, rs_points = ?, notes = ?, corrected_by = ?, corrected_at = datetime('now')
      WHERE id = ?
    `).run(
      status,
      nextPoints,
      existing.notes ? `${existing.notes}\n[Admin review: ${reason.trim()}]` : `[Admin review: ${reason.trim()}]`,
      admin.id,
      violationId
    );

    const newTotalRs = recomputeStudentRs(existing.student_id);

    db.prepare(`
      INSERT INTO notifications (id, recipient_profile_id, title, message, violation_id)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      existing.student_profile_id,
      `Violation Record ${status === 'voided' ? 'Voided' : 'Updated'}`,
      `Your ${existing.category_name_snapshot} record was marked "${status}" by ${admin.fullName}. Reason: ${reason.trim()}. Total accumulated Rs is now ${newTotalRs} Rs.`,
      violationId
    );

    writeAuditLog({
      actorProfileId: admin.id,
      actorName: admin.fullName,
      actorRole: 'admin',
      action: `VIOLATION_${status.toUpperCase()}`,
      entityType: 'violation',
      entityId: violationId,
      details: `Updated ${existing.category_name_snapshot} for ${existing.student_name} (${existing.student_number}) from "${existing.status}" (${existing.rs_points} Rs) to "${status}" (${nextPoints} Rs). Reason: ${reason.trim()}. New student total: ${newTotalRs} Rs.`,
    });

    return { newTotalRs };
  }).immediate();

  const updatedRow = db.prepare(`${VIOLATION_SELECT_BASE} WHERE v.id = ?`).get(violationId);
  const violation = mapViolationRow(updatedRow);

  broadcastToProfile(existing.student_profile_id, 'violation:corrected', {
    accumulatedRs: result.newTotalRs,
    violation,
  });

  res.json({ violation, accumulatedRs: result.newTotalRs });
});

apiRouter.get('/admin/audit-logs', requireAuth, requireRole('admin'), (_req, res) => {
  const rows = db.prepare(`
    SELECT id, actor_profile_id, actor_name, actor_role, action, entity_type, entity_id, details, created_at
    FROM audit_logs
    ORDER BY created_at DESC
    LIMIT 150
  `).all() as any[];

  const logs: AuditLogEntry[] = rows.map((r) => ({
    id: r.id,
    actorProfileId: r.actor_profile_id,
    actorName: r.actor_name,
    actorRole: r.actor_role,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    details: r.details,
    createdAt: r.created_at,
  }));

  res.json({ logs });
});
