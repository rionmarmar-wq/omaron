import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AuthUser, UserRole } from '../src/types.ts';
import { db } from './db.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env.SESSION_SECRET?.trim() || EPHEMERAL_SECRET;
}

interface TokenPayload {
  sub: string;
  role: UserRole;
  exp: number;
}

export function signAuthToken(profileId: string, role: UserRole): string {
  const payload: TokenPayload = {
    sub: profileId,
    role,
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12 hours
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAuthToken(token: string): TokenPayload | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.sub || !parsed.role || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function loadAuthUserByProfileId(profileId: string): AuthUser | null {
  const profile = db.prepare(`
    SELECT id, username, email, full_name, role, avatar_url, is_active
    FROM profiles
    WHERE id = ?
  `).get(profileId) as
    | {
        id: string;
        username: string;
        email: string | null;
        full_name: string;
        role: UserRole;
        avatar_url: string | null;
        is_active: number;
      }
    | undefined;

  if (!profile || profile.is_active !== 1) return null;

  const user: AuthUser = {
    id: profile.id,
    username: profile.username,
    email: profile.email,
    fullName: profile.full_name,
    role: profile.role,
    avatarUrl: profile.avatar_url,
  };

  if (profile.role === 'student') {
    const student = db.prepare(`
      SELECT id, student_number, grade_level, section
      FROM students
      WHERE profile_id = ?
    `).get(profile.id) as
      | { id: string; student_number: string; grade_level: string; section: string }
      | undefined;
    if (!student) return null;
    user.studentId = student.id;
    user.studentNumber = student.student_number;
    user.gradeLevel = student.grade_level;
    user.section = student.section;
  } else if (profile.role === 'officer') {
    const officer = db.prepare(`
      SELECT id, badge_number, department, can_multi_select
      FROM officers
      WHERE profile_id = ?
    `).get(profile.id) as
      | { id: string; badge_number: string; department: string; can_multi_select: number }
      | undefined;
    if (!officer) return null;
    user.officerId = officer.id;
    user.badgeNumber = officer.badge_number;
    user.department = officer.department;
    user.canMultiSelect = officer.can_multi_select === 1;
  }

  return user;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  const user = loadAuthUserByProfileId(payload.sub);
  if (!user) {
    res.status(401).json({ error: 'Account is inactive or unavailable.' });
    return;
  }
  req.authUser = user;
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'Insufficient permissions for this action.' });
      return;
    }
    next();
  };
}
