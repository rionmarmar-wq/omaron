export type UserRole = 'admin' | 'officer' | 'student';

export type ViolationSeverity = 'minor' | 'moderate' | 'major';
export type ViolationStatus = 'recorded' | 'corrected' | 'voided';

export interface AuthUser {
  id: string;
  username: string;
  email: string | null;
  fullName: string;
  role: UserRole;
  avatarUrl: string | null;
  studentId?: string;
  studentNumber?: string;
  gradeLevel?: string;
  section?: string;
  officerId?: string;
  badgeNumber?: string;
  department?: string;
  canMultiSelect?: boolean;
}

export interface StudentSummary {
  id: string;
  profileId: string;
  username: string;
  email: string | null;
  fullName: string;
  avatarUrl: string | null;
  isActive: boolean;
  hasPassword: boolean;
  studentNumber: string;
  qrToken: string;
  gradeLevel: string;
  section: string;
  accumulatedRs: number;
  guardianContact: string | null;
  createdAt: string;
}

export interface OfficerSummary {
  id: string;
  profileId: string;
  username: string;
  email: string | null;
  fullName: string;
  avatarUrl: string | null;
  isActive: boolean;
  hasPassword: boolean;
  badgeNumber: string;
  department: string;
  canMultiSelect: boolean;
  createdAt: string;
}

export interface ViolationCategory {
  id: string;
  name: string;
  description: string;
  rsValue: number;
  severity: ViolationSeverity;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ViolationRecord {
  id: string;
  idempotencyKey: string;
  studentId: string;
  studentName: string;
  studentNumber: string;
  gradeLevel: string;
  section: string;
  officerId: string;
  officerName: string;
  badgeNumber: string;
  categoryId: string;
  categoryName: string;
  rsPoints: number;
  notes: string | null;
  location: string | null;
  status: ViolationStatus;
  recordedAt: string;
  correctedByName: string | null;
  correctedAt: string | null;
}

export interface NotificationItem {
  id: string;
  recipientProfileId: string;
  title: string;
  message: string;
  violationId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorProfileId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface StudentDashboardData {
  student: StudentSummary;
  violations: ViolationRecord[];
  notifications: NotificationItem[];
  unreadCount: number;
}

export interface AdminOverviewData {
  totalStudents: number;
  activeStudents: number;
  totalOfficers: number;
  totalViolations: number;
  totalActiveRs: number;
  topCategories: Array<{
    categoryId: string;
    categoryName: string;
    count: number;
    totalRs: number;
  }>;
  recentViolations: ViolationRecord[];
}
