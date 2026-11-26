import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = process.env.SVMWMS_DB_PATH || path.join(DATA_DIR, 'sv-mwms.db');

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function generateQrToken(): string {
  return `SVMWMS:STU:${crypto.randomBytes(12).toString('hex').toUpperCase()}`;
}

export function initializeDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT UNIQUE COLLATE NOCASE,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'officer', 'student')),
      password_hash TEXT,
      avatar_url TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
      student_number TEXT NOT NULL UNIQUE COLLATE NOCASE,
      qr_token TEXT NOT NULL UNIQUE,
      grade_level TEXT NOT NULL,
      section TEXT NOT NULL,
      accumulated_rs INTEGER NOT NULL DEFAULT 0 CHECK (accumulated_rs >= 0),
      guardian_contact TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS officers (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
      badge_number TEXT NOT NULL UNIQUE COLLATE NOCASE,
      department TEXT NOT NULL,
      can_multi_select INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS violation_categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      description TEXT NOT NULL,
      rs_value INTEGER NOT NULL CHECK (rs_value > 0),
      severity TEXT NOT NULL CHECK (severity IN ('minor', 'moderate', 'major')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS violations (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT NOT NULL UNIQUE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
      officer_id TEXT NOT NULL REFERENCES officers(id) ON DELETE RESTRICT,
      category_id TEXT NOT NULL REFERENCES violation_categories(id) ON DELETE RESTRICT,
      category_name_snapshot TEXT NOT NULL,
      rs_points INTEGER NOT NULL CHECK (rs_points > 0),
      notes TEXT,
      location TEXT,
      status TEXT NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'corrected', 'voided')),
      recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
      corrected_by TEXT REFERENCES profiles(id),
      corrected_at TEXT
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      recipient_profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      violation_id TEXT REFERENCES violations(id) ON DELETE SET NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_profile_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_violations_student ON violations(student_id, recorded_at DESC);
    CREATE INDEX IF NOT EXISTS idx_violations_officer ON violations(officer_id, recorded_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_profile_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
  `);

  // Seed default violation categories if empty
  const catCount = (db.prepare('SELECT COUNT(*) as count FROM violation_categories').get() as { count: number }).count;
  if (catCount === 0) {
    const insertCat = db.prepare(`
      INSERT INTO violation_categories (id, name, description, rs_value, severity, is_active)
      VALUES (?, ?, ?, ?, ?, 1)
    `);
    const defaults = [
      ['cat-uniform', 'Improper Uniform', 'Incomplete, altered, or non-compliant school uniform during campus hours.', 3, 'minor'],
      ['cat-haircut', 'Improper Haircut', 'Hairstyle or hair color outside the approved student handbook guidelines.', 3, 'minor'],
      ['cat-noid', 'No School ID', 'Failure to wear or present an official school identification card on campus.', 2, 'minor'],
      ['cat-footwear', 'Improper Footwear', 'Wearing non-regulation shoes, slippers, or prohibited footwear.', 2, 'minor'],
      ['cat-tardy', 'Habitual Tardiness', 'Arriving after gate lock without an excused clearance slip.', 4, 'moderate'],
      ['cat-conduct', 'Campus Misconduct', 'Disruptive behavior or unauthorized use of restricted campus zones.', 6, 'major'],
    ] as const;
    const tx = db.transaction(() => {
      for (const row of defaults) {
        insertCat.run(...row);
      }
    });
    tx();
  }

  // If ADMIN_INITIAL_PASSWORD is set via environment secret and no admin exists yet, bootstrap securely
  const envAdminPass = process.env.ADMIN_INITIAL_PASSWORD?.trim();
  const adminCount = (db.prepare("SELECT COUNT(*) as count FROM profiles WHERE role = 'admin'").get() as { count: number }).count;
  if (adminCount === 0 && envAdminPass) {
    const adminId = crypto.randomUUID();
    db.prepare(`
      INSERT INTO profiles (id, username, email, full_name, role, password_hash, is_active)
      VALUES (?, 'admin', 'admin@svmwms.edu', 'System Administrator', 'admin', ?, 1)
    `).run(adminId, hashPassword(envAdminPass));
  }

  // Seed fictional sample students and officer records (with NULL password_hash until Admin activates/sets password)
  const studentCount = (db.prepare('SELECT COUNT(*) as count FROM students').get() as { count: number }).count;
  if (studentCount === 0) {
    const seedSampleData = db.transaction(() => {
      const sampleStudents = [
        {
          profileId: 'prof-stu-elena',
          username: 'JB-25-SH0032',
          email: 'dganne.sorbito@oakwood.edu',
          fullName: 'Dg Anne Sorbito',
          avatarUrl: null,
          studentId: 'stu-elena',
          studentNumber: 'JB-25-SH0032',
          qrToken: 'SVMWMS:STU:JB25SH0032',
          gradeLevel: 'Grade 12',
          section: '12-Arabian',
          guardianContact: '+1 (555) 234-8810',
        },
        {
          profileId: 'prof-stu-marcus',
          username: 'JB-25SH0042',
          email: 'omarion.panique@oakwood.edu',
          fullName: 'Omarion David S. Panique',
          avatarUrl: '/assets/aistudio/825a3181-c53b-477c-873a-512fc2de237e_2ca0b01e.jpg',
          studentId: 'stu-marcus',
          studentNumber: 'JB-25SH0042',
          qrToken: 'SVMWMS:STU:JB25SH0042',
          gradeLevel: 'Grade 12',
          section: '12-Arabian',
          guardianContact: '+1 (555) 391-4420',
        },
        {
          profileId: 'prof-stu-sofia',
          username: 'JB-25-SH0073',
          email: 'zean.gepulanggo@oakwood.edu',
          fullName: 'Zean Marvyn M. Gepulanggo',
          avatarUrl: null,
          studentId: 'stu-sofia',
          studentNumber: 'JB-25-SH0073',
          qrToken: 'SVMWMS:STU:JB25SH0073',
          gradeLevel: 'Grade 12',
          section: '12-Arabian',
          guardianContact: '+1 (555) 782-1904',
        },
      ];

      for (const s of sampleStudents) {
        db.prepare(`
          INSERT INTO profiles (id, username, email, full_name, role, password_hash, avatar_url, is_active)
          VALUES (?, ?, ?, ?, 'student', NULL, ?, 1)
        `).run(s.profileId, s.username, s.email, s.fullName, s.avatarUrl);

        db.prepare(`
          INSERT INTO students (id, profile_id, student_number, qr_token, grade_level, section, accumulated_rs, guardian_contact)
          VALUES (?, ?, ?, ?, ?, ?, 0, ?)
        `).run(s.studentId, s.profileId, s.studentNumber, s.qrToken, s.gradeLevel, s.section, s.guardianContact);
      }

      const officerCount = (db.prepare('SELECT COUNT(*) as count FROM officers').get() as { count: number }).count;
      if (officerCount === 0) {
        db.prepare(`
          INSERT INTO profiles (id, username, email, full_name, role, password_hash, avatar_url, is_active)
          VALUES ('prof-off-thompson', 'OFF-001', 'd.thompson@oakwood.edu', 'Officer David Thompson', 'officer', NULL, '/assets/aistudio/a4cac3f4-6e45-430f-ace9-965d31fdeb74_afa1672d.jpg', 1)
        `).run();
        db.prepare(`
          INSERT INTO officers (id, profile_id, badge_number, department, can_multi_select)
          VALUES ('off-thompson', 'prof-off-thompson', 'OFF-001', 'Main Gate & Campus Safety', 1)
        `).run();
      }
    });
    seedSampleData();
  } else {
    // Update existing placeholder record if still named Marcus Vance or using old avatar
    const existingOmarion = db.prepare("SELECT id, full_name, avatar_url FROM profiles WHERE id = 'prof-stu-marcus'").get() as
      | { id: string; full_name: string; avatar_url: string | null }
      | undefined;
    if (
      existingOmarion &&
      (existingOmarion.full_name === 'Marcus Vance' ||
        existingOmarion.avatar_url !== '/assets/aistudio/825a3181-c53b-477c-873a-512fc2de237e_2ca0b01e.jpg')
    ) {
      db.transaction(() => {
        db.prepare(`
          UPDATE profiles
          SET username = 'JB-25SH0042',
              email = 'omarion.panique@oakwood.edu',
              full_name = 'Omarion David S. Panique',
              avatar_url = '/assets/aistudio/825a3181-c53b-477c-873a-512fc2de237e_2ca0b01e.jpg',
              updated_at = datetime('now')
          WHERE id = 'prof-stu-marcus'
        `).run();
        db.prepare(`
          UPDATE students
          SET student_number = 'JB-25SH0042', qr_token = 'SVMWMS:STU:JB25SH0042', grade_level = 'Grade 12', section = '12-Arabian'
          WHERE id = 'stu-marcus'
        `).run();
      })();
    }

    const existingSofia = db.prepare("SELECT id, full_name FROM profiles WHERE id = 'prof-stu-sofia'").get() as
      | { id: string; full_name: string }
      | undefined;
    if (existingSofia && existingSofia.full_name === 'Sofia Lim') {
      db.transaction(() => {
        db.prepare(`
          UPDATE profiles
          SET username = 'JB-25-SH0073',
              email = 'zean.gepulanggo@oakwood.edu',
              full_name = 'Zean Marvyn M. Gepulanggo',
              updated_at = datetime('now')
          WHERE id = 'prof-stu-sofia'
        `).run();
        db.prepare(`
          UPDATE students
          SET student_number = 'JB-25-SH0073', qr_token = 'SVMWMS:STU:JB25SH0073', grade_level = 'Grade 12', section = '12-Arabian'
          WHERE id = 'stu-sofia'
        `).run();
      })();
    }

    const existingElena = db.prepare("SELECT id, full_name, avatar_url FROM profiles WHERE id = 'prof-stu-elena'").get() as
      | { id: string; full_name: string; avatar_url: string | null }
      | undefined;
    if (existingElena && (existingElena.full_name === 'Elena Navarro' || existingElena.avatar_url !== null)) {
      db.transaction(() => {
        db.prepare(`
          UPDATE profiles
          SET username = 'JB-25-SH0032',
              email = 'dganne.sorbito@oakwood.edu',
              full_name = 'Dg Anne Sorbito',
              avatar_url = NULL,
              updated_at = datetime('now')
          WHERE id = 'prof-stu-elena'
        `).run();
        db.prepare(`
          UPDATE students
          SET student_number = 'JB-25-SH0032', qr_token = 'SVMWMS:STU:JB25SH0032', grade_level = 'Grade 12', section = '12-Arabian'
          WHERE id = 'stu-elena'
        `).run();
      })();
    }

    const existingOfficer = db.prepare("SELECT id, avatar_url FROM profiles WHERE id = 'prof-off-thompson'").get() as
      | { id: string; avatar_url: string | null }
      | undefined;
    if (
      existingOfficer &&
      existingOfficer.avatar_url !== '/assets/aistudio/a4cac3f4-6e45-430f-ace9-965d31fdeb74_afa1672d.jpg'
    ) {
      db.prepare(`
        UPDATE profiles
        SET avatar_url = '/assets/aistudio/a4cac3f4-6e45-430f-ace9-965d31fdeb74_afa1672d.jpg',
            updated_at = datetime('now')
        WHERE id = 'prof-off-thompson'
      `).run();
    }
  }
}

export function writeAuditLog(params: {
  actorProfileId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
}): void {
  db.prepare(`
    INSERT INTO audit_logs (id, actor_profile_id, actor_name, actor_role, action, entity_type, entity_id, details)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    params.actorProfileId,
    params.actorName,
    params.actorRole,
    params.action,
    params.entityType,
    params.entityId,
    params.details
  );
}
