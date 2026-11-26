import React, { useCallback, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  BarChart3,
  ClipboardCheck,
  Download,
  Edit3,
  FileSpreadsheet,
  Globe,
  KeyRound,
  LogOut,
  Plus,
  Power,
  Printer,
  QrCode,
  Search,
  Shield,
  ShieldCheck,
  Sliders,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { generateBulkQrPdf } from '../lib/qr';
import type {
  AdminOverviewData,
  AuditLogEntry,
  AuthUser,
  OfficerSummary,
  StudentSummary,
  ViolationCategory,
  ViolationRecord,
  ViolationSeverity,
  ViolationStatus,
} from '../types';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';
import { StudentQRCard } from './StudentQRCard';

interface ParsedImportRow {
  fullName: string;
  studentNumber: string;
  gradeLevel: string;
  section: string;
  email?: string;
  guardianContact?: string;
  password?: string;
}

interface AdminPortalProps {
  user: AuthUser;
  onLogout: () => void;
  socketVersion: number;
}

type AdminTab = 'overview' | 'students' | 'officers' | 'categories' | 'violations';

export const AdminPortal: React.FC<AdminPortalProps> = ({ user, onLogout, socketVersion }) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [officers, setOfficers] = useState<OfficerSummary[]>([]);
  const [categories, setCategories] = useState<ViolationCategory[]>([]);
  const [violations, setViolations] = useState<ViolationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const [studentQuery, setStudentQuery] = useState('');
  const [violationQuery, setViolationQuery] = useState('');
  const [violationStatusFilter, setViolationStatusFilter] = useState<string>('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modals
  const [qrStudent, setQrStudent] = useState<StudentSummary | null>(null);
  const [showCreateStudent, setShowCreateStudent] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentSummary | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importRows, setImportRows] = useState<ParsedImportRow[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const [printingBulkPdf, setPrintingBulkPdf] = useState(false);
  const [publicOrigin, setPublicOrigin] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.origin : ''
  );
  const [showCreateOfficer, setShowCreateOfficer] = useState(false);
  const [editingOfficer, setEditingOfficer] = useState<OfficerSummary | null>(null);
  const [showCreateCategory, setShowCreateCategory] = useState(false);
  const [editingCategory, setEditingCategory] = useState<ViolationCategory | null>(null);
  const [reviewingViolation, setReviewingViolation] = useState<ViolationRecord | null>(null);

  // Form states
  const [stuForm, setStuForm] = useState({
    fullName: '',
    studentNumber: '',
    gradeLevel: 'Grade 10',
    section: '',
    email: '',
    guardianContact: '',
    password: '',
    isActive: true,
    regenerateQr: false,
  });

  const [offForm, setOffForm] = useState({
    fullName: '',
    badgeNumber: '',
    department: '',
    email: '',
    canMultiSelect: true,
    password: '',
    isActive: true,
  });

  const [catForm, setCatForm] = useState<{
    name: string;
    description: string;
    rsValue: number;
    severity: ViolationSeverity;
    isActive: boolean;
  }>({
    name: '',
    description: '',
    rsValue: 2,
    severity: 'minor',
    isActive: true,
  });

  const [revForm, setRevForm] = useState<{
    status: ViolationStatus;
    rsPoints: number;
    reason: string;
  }>({
    status: 'corrected',
    rsPoints: 1,
    reason: '',
  });

  const loadAll = useCallback(async () => {
    try {
      const [ov, stu, off, cat, viol, logs] = await Promise.all([
        apiRequest<AdminOverviewData>('/api/admin/overview'),
        apiRequest<{ students: StudentSummary[] }>(`/api/admin/students?q=${encodeURIComponent(studentQuery)}`),
        apiRequest<{ officers: OfficerSummary[] }>('/api/admin/officers'),
        apiRequest<{ categories: ViolationCategory[] }>('/api/admin/categories'),
        apiRequest<{ violations: ViolationRecord[] }>(
          `/api/admin/violations?q=${encodeURIComponent(violationQuery)}&status=${encodeURIComponent(violationStatusFilter)}`
        ),
        apiRequest<{ logs: AuditLogEntry[] }>('/api/admin/audit-logs'),
      ]);
      setOverview(ov);
      setStudents(stu.students);
      setOfficers(off.officers);
      setCategories(cat.categories);
      setViolations(viol.violations);
      setAuditLogs(logs.logs);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to load admin records.' });
    }
  }, [studentQuery, violationQuery, violationStatusFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, socketVersion]);

  useEffect(() => {
    apiRequest<{ appUrl: string | null }>('/api/public-config')
      .then((res) => {
        if (res.appUrl) setPublicOrigin(res.appUrl);
      })
      .catch(() => {
        // Keep window.location.origin fallback
      });
  }, []);

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/students', {
        method: 'POST',
        body: JSON.stringify(stuForm),
      });
      setShowCreateStudent(false);
      setFeedback({ type: 'success', text: `Created student account for ${stuForm.fullName}.` });
      void loadAll();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleUpdateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    try {
      await apiRequest(`/api/admin/students/${editingStudent.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: stuForm.fullName,
          studentNumber: stuForm.studentNumber,
          gradeLevel: stuForm.gradeLevel,
          section: stuForm.section,
          email: stuForm.email,
          guardianContact: stuForm.guardianContact,
          isActive: stuForm.isActive,
          password: stuForm.password || undefined,
          regenerateQr: stuForm.regenerateQr,
        }),
      });
      setEditingStudent(null);
      setFeedback({ type: 'success', text: `Updated student ${stuForm.fullName}.` });
      void loadAll();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleCreateOfficer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/officers', {
        method: 'POST',
        body: JSON.stringify(offForm),
      });
      setShowCreateOfficer(false);
      setFeedback({ type: 'success', text: `Created officer account for ${offForm.fullName}.` });
      void loadAll();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleUpdateOfficer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOfficer) return;
    try {
      await apiRequest(`/api/admin/officers/${editingOfficer.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: offForm.fullName,
          department: offForm.department,
          email: offForm.email,
          canMultiSelect: offForm.canMultiSelect,
          isActive: offForm.isActive,
          password: offForm.password || undefined,
        }),
      });
      setEditingOfficer(null);
      setFeedback({ type: 'success', text: `Updated officer ${offForm.fullName}.` });
      void loadAll();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify(catForm),
      });
      setShowCreateCategory(false);
      setFeedback({ type: 'success', text: `Added category "${catForm.name}".` });
      void loadAll();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleUpdateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategory) return;
    try {
      await apiRequest(`/api/admin/categories/${editingCategory.id}`, {
        method: 'PATCH',
        body: JSON.stringify(catForm),
      });
      setEditingCategory(null);
      setFeedback({ type: 'success', text: `Updated category "${catForm.name}".` });
      void loadAll();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleReviewViolation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingViolation) return;
    try {
      await apiRequest(`/api/admin/violations/${reviewingViolation.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify(revForm),
      });
      setReviewingViolation(null);
      setFeedback({ type: 'success', text: 'Violation record updated and audit trail logged.' });
      void loadAll();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const exportViolationsCsv = () => {
    const headers = ['Recorded At', 'Student Name', 'Student Number', 'Category', 'Rs Points', 'Officer', 'Location', 'Status'];
    const rows = violations.map((v) => [
      v.recordedAt,
      v.studentName,
      v.studentNumber,
      v.categoryName,
      String(v.rsPoints),
      v.officerName,
      v.location || '',
      v.status,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sv-mwms-violations-report.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleToggleStudentActive = async (student: StudentSummary) => {
    try {
      const nextActive = !student.isActive;
      await apiRequest(`/api/admin/students/${student.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: nextActive }),
      });
      setFeedback({
        type: 'success',
        text: `${student.fullName} (${student.studentNumber}) ${
          nextActive ? 'reactivated — QR scanning enabled.' : 'deactivated — QR pass blocked.'
        }`,
      });
      void loadAll();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Could not update student status.' });
    }
  };

  const handleBulkPdfExport = async () => {
    const activeList = students.filter((s) => s.isActive);
    if (activeList.length === 0) {
      setFeedback({ type: 'error', text: 'No active students available for bulk QR PDF export.' });
      return;
    }
    setPrintingBulkPdf(true);
    try {
      await generateBulkQrPdf(activeList, publicOrigin);
      setFeedback({
        type: 'success',
        text: `Generated printable A4 PDF with ${activeList.length} active student QR ID cards.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to generate bulk QR PDF.' });
    } finally {
      setPrintingBulkPdf(false);
    }
  };

  const handleDownloadImportTemplate = () => {
    const sample = [
      'fullName,studentNumber,gradeLevel,section,email,guardianContact,password',
      'Maria Clara Santos,JB-25-SH0101,Grade 12,12-Arabian,maria.santos@school.edu,+639171234567,StudentPass123',
      'Jose Rizal Dela Cruz,JB-25-SH0102,Grade 12,12-Arabian,jose.delacruz@school.edu,+639189876543,StudentPass123',
    ].join('\n');
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sv-mwms-student-import-template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) {
        setFeedback({ type: 'error', text: 'The selected spreadsheet has no sheets.' });
        return;
      }
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[firstSheet], {
        defval: '',
      });
      const normalized: ParsedImportRow[] = rawRows
        .map((row) => {
          const map: Record<string, string> = {};
          for (const [k, v] of Object.entries(row)) {
            map[k.trim().toLowerCase().replace(/[\s_-]+/g, '')] = String(v ?? '').trim();
          }
          return {
            fullName: map.fullname || map.name || map.studentname || '',
            studentNumber: map.studentnumber || map.idnumber || map.studentid || map.id || '',
            gradeLevel: map.gradelevel || map.grade || map.yearlevel || '',
            section: map.section || map.class || '',
            email: map.email || undefined,
            guardianContact: map.guardiancontact || map.guardian || map.contact || undefined,
            password: map.password || map.initialpassword || undefined,
          };
        })
        .filter((r) => r.fullName || r.studentNumber);

      setImportRows(normalized);
    } catch {
      setImportRows([]);
      setFeedback({ type: 'error', text: 'Could not read file. Upload a valid .xlsx, .xls, or .csv file.' });
    }
  };

  const handleConfirmImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (importRows.length === 0 || importing) return;
    setImporting(true);
    try {
      const res = await apiRequest<{ imported: number; skipped: number; errors: string[] }>(
        '/api/admin/students/import',
        {
          method: 'POST',
          body: JSON.stringify({ students: importRows }),
        }
      );
      setShowImportModal(false);
      setImportRows([]);
      setImportFileName('');
      const summary = `Imported ${res.imported} student(s)${
        res.skipped > 0 ? ` · ${res.skipped} skipped (${res.errors[0] || 'duplicates/missing fields'})` : '.'
      }`;
      setFeedback({ type: res.imported > 0 ? 'success' : 'error', text: summary });
      void loadAll();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Bulk import failed.' });
    } finally {
      setImporting(false);
    }
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Overview', icon: <BarChart3 className="h-5 w-5" /> },
    { id: 'students', label: 'Students', icon: <Users className="h-5 w-5" /> },
    { id: 'officers', label: 'Officers', icon: <Shield className="h-5 w-5" /> },
    { id: 'categories', label: 'Rules & Rs', icon: <Sliders className="h-5 w-5" /> },
    { id: 'violations', label: 'Audit', icon: <ClipboardCheck className="h-5 w-5" /> },
  ];

  return (
    <div className="min-h-screen bg-slate-50 pb-24 lg:pb-10">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0F2547] text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold text-slate-900">Juan Scanner Admin</p>
              <p className="truncate text-xs text-slate-500">{user.fullName}</p>
            </div>
          </div>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-semibold">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[40px] px-1 transition whitespace-nowrap ${
                  activeTab === item.id
                    ? 'text-blue-700 underline underline-offset-8'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
        {feedback && (
          <div
            role="status"
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium ${
              feedback.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="text-xs font-semibold underline">
              Dismiss
            </button>
          </div>
        )}

        {/* OVERVIEW & ANALYTICS */}
        {activeTab === 'overview' && overview && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Registered Students</p>
                <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#0F2547]">
                  {overview.totalStudents}
                </p>
                <p className="mt-1 text-xs text-slate-500">{overview.activeStudents} active accounts</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Officers &amp; Guards</p>
                <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#0F2547]">
                  {overview.totalOfficers}
                </p>
                <p className="mt-1 text-xs text-slate-500">Authorized field scanners</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Active Violations</p>
                <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#0F2547]">
                  {overview.totalViolations}
                </p>
                <p className="mt-1 text-xs text-slate-500">Verified incident entries</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Total Campus Rs</p>
                <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-blue-700">
                  {overview.totalActiveRs} Rs
                </p>
                <p className="mt-1 text-xs text-slate-500">Accumulated active points</p>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5">
                <h2 className="font-display text-lg font-bold text-slate-900">Most Common Violations</h2>
                <p className="text-xs text-slate-500">Distribution of recorded incidents by category.</p>
                <div className="mt-5 space-y-4">
                  {overview.topCategories.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-500">No violations recorded yet.</p>
                  ) : (
                    overview.topCategories.map((cat) => {
                      const maxCount = Math.max(...overview.topCategories.map((c) => c.count), 1);
                      const pct = Math.round((cat.count / maxCount) * 100);
                      return (
                        <div key={cat.categoryId}>
                          <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                            <span>{cat.categoryName}</span>
                            <span className="font-mono tabular-nums text-slate-600">
                              {cat.count} cases · {cat.totalRs} Rs
                            </span>
                          </div>
                          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div className="h-full rounded-full bg-[#0F2547]" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-7">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">Recent Incidents</h2>
                    <p className="text-xs text-slate-500">Live feed across all campus scanners.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('violations')}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    Manage all
                  </button>
                </div>

                <div className="mt-4 divide-y divide-slate-100">
                  {overview.recentViolations.length === 0 ? (
                    <p className="py-8 text-center text-sm text-slate-500">No violations recorded yet.</p>
                  ) : (
                    overview.recentViolations.slice(0, 6).map((v) => (
                      <div key={v.id} className="flex items-center justify-between gap-3 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {v.studentName}{' '}
                            <span className="font-mono text-xs text-slate-500">{v.studentNumber}</span>
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {v.categoryName} · Officer {v.officerName} ·{' '}
                            {new Date(v.recordedAt + 'Z').toLocaleString()}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-[#0F2547]">
                          +{v.rsPoints} Rs
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>

            {/* Google Search Console & Privacy Readiness */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                    <Globe className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Google Search Visibility &amp; Privacy Guardrails
                    </h2>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600 max-w-3xl">
                      Only the public homepage (<span className="font-mono">/</span>) is crawlable. Login, portal,
                      scanner deep links (<span className="font-mono">/scan/*</span>), and API routes enforce{' '}
                      <span className="font-mono">noindex, nofollow</span> and authentication so student records never
                      appear in search results. Indexing timeline depends on Google crawling and approval after
                      sitemap submission in Google Search Console.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <a
                    href="/sitemap.xml"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    /sitemap.xml
                  </a>
                  <a
                    href="/robots.txt"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    /robots.txt
                  </a>
                </div>
              </div>
              <p className="mt-3 border-t border-slate-100 pt-3 font-mono text-[11px] text-slate-500">
                Public QR &amp; Sitemap Origin: {publicOrigin}
              </p>
            </section>
          </div>
        )}

        {/* STUDENTS MANAGEMENT */}
        {activeTab === 'students' && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">Student Accounts</h2>
                <p className="text-xs text-slate-500">
                  Register students, bulk import via Excel/CSV, print A4 QR sheets, or deactivate lost ID cards.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={printingBulkPdf || students.length === 0}
                  onClick={() => void handleBulkPdfExport()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                >
                  <Printer className="h-4 w-4 text-blue-700" />
                  <span>{printingBulkPdf ? 'Generating PDF...' : 'Print All QR PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportRows([]);
                    setImportFileName('');
                    setShowImportModal(true);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap"
                >
                  <Upload className="h-4 w-4 text-blue-700" />
                  <span>Import CSV / Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStuForm({
                      fullName: '',
                      studentNumber: '',
                      gradeLevel: 'Grade 10',
                      section: '',
                      email: '',
                      guardianContact: '',
                      password: '',
                      isActive: true,
                      regenerateQr: false,
                    });
                    setShowCreateStudent(true);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-800 whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Student</span>
                </button>
              </div>
            </div>

            <div className="relative mt-4 max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                placeholder="Search by name, student number, grade, or section..."
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm text-slate-900 outline-none focus:border-blue-700"
              />
            </div>

            <div className="mt-5 divide-y divide-slate-100">
              {students.map((s) => (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <Avatar src={s.avatarUrl} name={s.fullName} size="md" />
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-bold text-slate-900">
                        {s.fullName}
                        {!s.isActive ? ' (Inactive)' : ''}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-700">{s.studentNumber}</span>
                        {' · '}
                        {s.gradeLevel} {s.section}
                        {' · '}
                        <span className={s.isActive ? 'text-emerald-700' : 'text-red-700 font-semibold'}>
                          {s.isActive ? 'QR Active' : 'QR Deactivated'}
                        </span>
                        {' · '}
                        <span className={s.hasPassword ? 'text-slate-600' : 'text-amber-700 font-semibold'}>
                          {s.hasPassword ? 'Login ready' : 'Password needed'}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mr-2 font-mono text-sm font-bold tabular-nums text-[#0F2547]">
                      {s.accumulatedRs} Rs
                    </span>
                    <button
                      type="button"
                      onClick={() => setQrStudent(s)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <QrCode className="h-4 w-4 text-blue-700" />
                      <span>QR ID</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleStudentActive(s)}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                        s.isActive
                          ? 'border-slate-200 text-slate-700 hover:bg-red-50 hover:text-red-700 hover:border-red-200'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" />
                      <span>{s.isActive ? 'Deactivate' : 'Activate'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingStudent(s);
                        setStuForm({
                          fullName: s.fullName,
                          studentNumber: s.studentNumber,
                          gradeLevel: s.gradeLevel,
                          section: s.section,
                          email: s.email || '',
                          guardianContact: s.guardianContact || '',
                          password: '',
                          isActive: s.isActive,
                          regenerateQr: false,
                        });
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <KeyRound className="h-4 w-4" />
                      <span>Edit / Password</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* OFFICERS MANAGEMENT */}
        {activeTab === 'officers' && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">Officers &amp; Guards</h2>
                <p className="text-xs text-slate-500">
                  Authorize guards to scan student QR codes and record violations.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOffForm({
                    fullName: '',
                    badgeNumber: '',
                    department: 'Campus Security',
                    email: '',
                    canMultiSelect: true,
                    password: '',
                    isActive: true,
                  });
                  setShowCreateOfficer(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-800"
              >
                <Plus className="h-4 w-4" />
                <span>Add Officer</span>
              </button>
            </div>

            <div className="mt-5 divide-y divide-slate-100">
              {officers.map((o) => (
                <div key={o.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <Avatar src={o.avatarUrl} name={o.fullName} size="md" />
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-bold text-slate-900">
                        {o.fullName}
                        {!o.isActive ? ' (Inactive)' : ''}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-700">{o.badgeNumber}</span>
                        {' · '}
                        {o.department}
                        {' · '}
                        {o.canMultiSelect ? 'Multi-violation allowed' : 'Single violation'}
                        {' · '}
                        <span className={o.hasPassword ? 'text-emerald-700' : 'text-amber-700 font-semibold'}>
                          {o.hasPassword ? 'Login ready' : 'Password needed'}
                        </span>
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingOfficer(o);
                      setOffForm({
                        fullName: o.fullName,
                        badgeNumber: o.badgeNumber,
                        department: o.department,
                        email: o.email || '',
                        canMultiSelect: o.canMultiSelect,
                        password: '',
                        isActive: o.isActive,
                      });
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Edit3 className="h-4 w-4" />
                    <span>Edit / Password</span>
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* VIOLATION CATEGORIES & RS POLICY */}
        {activeTab === 'categories' && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">Violation Categories &amp; Rs Rules</h2>
                <p className="text-xs text-slate-500">
                  Changes apply immediately to all officer scanners without modifying application code.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCatForm({
                    name: '',
                    description: '',
                    rsValue: 2,
                    severity: 'minor',
                    isActive: true,
                  });
                  setShowCreateCategory(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-800"
              >
                <Plus className="h-4 w-4" />
                <span>New Category</span>
              </button>
            </div>

            <div className="mt-5 divide-y divide-slate-100">
              {categories.map((cat) => (
                <div key={cat.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                  <div className="min-w-0 max-w-2xl">
                    <p className="font-display text-sm font-bold text-slate-900">
                      {cat.name}
                      {!cat.isActive ? ' (Deactivated)' : ''}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">{cat.description}</p>
                    <p className="mt-1 text-xs capitalize text-slate-500">{cat.severity} severity</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-base font-bold tabular-nums text-[#0F2547]">
                      {cat.rsValue} Rs
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCategory(cat);
                        setCatForm({
                          name: cat.name,
                          description: cat.description,
                          rsValue: cat.rsValue,
                          severity: cat.severity,
                          isActive: cat.isActive,
                        });
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="h-4 w-4" />
                      <span>Edit</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* VIOLATIONS REVIEW & AUDIT LOGS */}
        {activeTab === 'violations' && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">All Violation Records</h2>
                  <p className="text-xs text-slate-500">
                    Inspect, correct, or void records with mandatory audit trail logging.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={exportViolationsCsv}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="h-4 w-4 text-blue-700" />
                  <span>Export CSV</span>
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={violationQuery}
                    onChange={(e) => setViolationQuery(e.target.value)}
                    placeholder="Filter by student, officer, or category..."
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm text-slate-900 outline-none focus:border-blue-700"
                  />
                </div>
                <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                  {(['', 'recorded', 'corrected', 'voided'] as const).map((st) => (
                    <button
                      key={st || 'all'}
                      type="button"
                      onClick={() => setViolationStatusFilter(st)}
                      className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold capitalize transition ${
                        violationStatusFilter === st
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {st || 'All'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-5 divide-y divide-slate-100">
                {violations.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500">No matching violation records.</p>
                ) : (
                  violations.map((v) => (
                    <div key={v.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                      <div className="min-w-0">
                        <p className="font-display text-sm font-bold text-slate-900">
                          {v.studentName}{' '}
                          <span className="font-mono text-xs text-slate-500">{v.studentNumber}</span>
                          {' · '}
                          <span className="text-blue-700">{v.categoryName}</span>
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Officer {v.officerName} ({v.badgeNumber}) ·{' '}
                          {new Date(v.recordedAt + 'Z').toLocaleString()}
                          {v.location ? ` · ${v.location}` : ''}
                        </p>
                        {v.notes && <p className="mt-1 text-xs text-slate-600">{v.notes}</p>}
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <p
                            className={`font-mono text-sm font-bold tabular-nums ${
                              v.status === 'voided' ? 'line-through text-slate-400' : 'text-[#0F2547]'
                            }`}
                          >
                            +{v.rsPoints} Rs
                          </p>
                          <p className="text-xs capitalize text-slate-500">{v.status}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setReviewingViolation(v);
                            setRevForm({
                              status: v.status === 'recorded' ? 'voided' : v.status,
                              rsPoints: v.rsPoints,
                              reason: '',
                            });
                          }}
                          className="min-h-[40px] rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Review
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Immutable Audit Logs */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
              <h2 className="font-display text-lg font-bold text-slate-900">System Audit Trail</h2>
              <p className="text-xs text-slate-500">
                Chronological security and record-change log across administrators and officers.
              </p>
              <div className="mt-4 divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
                {auditLogs.map((log) => (
                  <div key={log.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-xs font-bold text-[#0F2547]">
                        {log.action} · {log.actorName} ({log.actorRole})
                      </p>
                      <span className="font-mono text-[11px] text-slate-400">
                        {new Date(log.createdAt + 'Z').toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{log.details}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Admin navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-5 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe lg:hidden"
      >
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveTab(item.id)}
            className={`flex flex-col items-center justify-center gap-1 ${
              activeTab === item.id ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            {item.icon}
            <span className="text-[10px] font-semibold">{item.label}</span>
          </button>
        ))}
      </nav>

      {/* Student QR Modal */}
      {qrStudent && <StudentQRCard student={qrStudent} onClose={() => setQrStudent(null)} />}

      {/* Create / Edit Student Modal */}
      {(showCreateStudent || editingStudent) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={editingStudent ? handleUpdateStudent : handleCreateStudent}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {editingStudent ? 'Update Student Account' : 'Create Student Account'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowCreateStudent(false);
                  setEditingStudent(null);
                }}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">Full Name</label>
                <input
                  type="text"
                  required
                  value={stuForm.fullName}
                  onChange={(e) => setStuForm((p) => ({ ...p, fullName: e.target.value }))}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Student Number</label>
                <input
                  type="text"
                  required
                  value={stuForm.studentNumber}
                  onChange={(e) => setStuForm((p) => ({ ...p, studentNumber: e.target.value }))}
                  placeholder="2026-1201"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Email (Optional)</label>
                <input
                  type="email"
                  value={stuForm.email}
                  onChange={(e) => setStuForm((p) => ({ ...p, email: e.target.value }))}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Grade Level</label>
                <input
                  type="text"
                  required
                  value={stuForm.gradeLevel}
                  onChange={(e) => setStuForm((p) => ({ ...p, gradeLevel: e.target.value }))}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Section</label>
                <input
                  type="text"
                  required
                  value={stuForm.section}
                  onChange={(e) => setStuForm((p) => ({ ...p, section: e.target.value }))}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">
                  {editingStudent ? 'New Password (leave blank to keep current)' : 'Initial Login Password'}
                </label>
                <input
                  type="password"
                  required={!editingStudent}
                  minLength={6}
                  value={stuForm.password}
                  onChange={(e) => setStuForm((p) => ({ ...p, password: e.target.value }))}
                  placeholder="Minimum 6 characters"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
            </div>

            {editingStudent && (
              <div className="space-y-2 border-t border-slate-100 pt-3">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={stuForm.isActive}
                    onChange={(e) => setStuForm((p) => ({ ...p, isActive: e.target.checked }))}
                  />
                  <span>Account active</span>
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={stuForm.regenerateQr}
                    onChange={(e) => setStuForm((p) => ({ ...p, regenerateQr: e.target.checked }))}
                  />
                  <span>Rotate QR token (invalidates old ID card)</span>
                </label>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowCreateStudent(false);
                  setEditingStudent(null);
                }}
                className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-[#0F2547] px-5 text-sm font-semibold text-white"
              >
                Save Student
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create / Edit Officer Modal */}
      {(showCreateOfficer || editingOfficer) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={editingOfficer ? handleUpdateOfficer : handleCreateOfficer}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {editingOfficer ? 'Update Officer Account' : 'Create Officer Account'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowCreateOfficer(false);
                  setEditingOfficer(null);
                }}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">Full Name</label>
                <input
                  type="text"
                  required
                  value={offForm.fullName}
                  onChange={(e) => setOffForm((p) => ({ ...p, fullName: e.target.value }))}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Badge / Officer ID</label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingOfficer)}
                  value={offForm.badgeNumber}
                  onChange={(e) => setOffForm((p) => ({ ...p, badgeNumber: e.target.value }))}
                  placeholder="OFF-002"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Department / Post</label>
                <input
                  type="text"
                  required
                  value={offForm.department}
                  onChange={(e) => setOffForm((p) => ({ ...p, department: e.target.value }))}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">
                  {editingOfficer ? 'New Password (leave blank to keep current)' : 'Initial Login Password'}
                </label>
                <input
                  type="password"
                  required={!editingOfficer}
                  minLength={6}
                  value={offForm.password}
                  onChange={(e) => setOffForm((p) => ({ ...p, password: e.target.value }))}
                  placeholder="Minimum 6 characters"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-3">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={offForm.canMultiSelect}
                  onChange={(e) => setOffForm((p) => ({ ...p, canMultiSelect: e.target.checked }))}
                />
                <span>Allow selecting multiple violations per scan</span>
              </label>
              {editingOfficer && (
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={offForm.isActive}
                    onChange={(e) => setOffForm((p) => ({ ...p, isActive: e.target.checked }))}
                  />
                  <span>Officer account active</span>
                </label>
              )}
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowCreateOfficer(false);
                  setEditingOfficer(null);
                }}
                className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-[#0F2547] px-5 text-sm font-semibold text-white"
              >
                Save Officer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create / Edit Category Modal */}
      {(showCreateCategory || editingCategory) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={editingCategory ? handleUpdateCategory : handleCreateCategory}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {editingCategory ? 'Edit Violation Category' : 'New Violation Category'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowCreateCategory(false);
                  setEditingCategory(null);
                }}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Violation Name</label>
              <input
                type="text"
                required
                value={catForm.name}
                onChange={(e) => setCatForm((p) => ({ ...p, name: e.target.value }))}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Description</label>
              <textarea
                rows={2}
                required
                value={catForm.description}
                onChange={(e) => setCatForm((p) => ({ ...p, description: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Rs Points</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={catForm.rsValue}
                  onChange={(e) => setCatForm((p) => ({ ...p, rsValue: Number(e.target.value) }))}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Severity</label>
                <select
                  value={catForm.severity}
                  onChange={(e) => setCatForm((p) => ({ ...p, severity: e.target.value as ViolationSeverity }))}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="minor">Minor</option>
                  <option value="moderate">Moderate</option>
                  <option value="major">Major</option>
                </select>
              </div>
            </div>

            {editingCategory && (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={catForm.isActive}
                  onChange={(e) => setCatForm((p) => ({ ...p, isActive: e.target.checked }))}
                />
                <span>Active for officer selection</span>
              </label>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowCreateCategory(false);
                  setEditingCategory(null);
                }}
                className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-[#0F2547] px-5 text-sm font-semibold text-white"
              >
                Save Category
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Review / Correct Violation Modal */}
      {reviewingViolation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleReviewViolation}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">Review Violation Record</h3>
              <button
                type="button"
                onClick={() => setReviewingViolation(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              {reviewingViolation.studentName} ({reviewingViolation.studentNumber}) —{' '}
              <strong>{reviewingViolation.categoryName}</strong>
            </p>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Record Status</label>
                <select
                  value={revForm.status}
                  onChange={(e) => setRevForm((p) => ({ ...p, status: e.target.value as ViolationStatus }))}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="recorded">Recorded (Active)</option>
                  <option value="corrected">Corrected (Excused)</option>
                  <option value="voided">Voided (Removed)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Rs Points</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={revForm.rsPoints}
                  onChange={(e) => setRevForm((p) => ({ ...p, rsPoints: Number(e.target.value) }))}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Mandatory Audit Reason</label>
              <textarea
                rows={2}
                required
                minLength={3}
                value={revForm.reason}
                onChange={(e) => setRevForm((p) => ({ ...p, reason: e.target.value }))}
                placeholder="Explain why this record is being corrected or voided..."
                className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setReviewingViolation(null)}
                className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-[#0F2547] px-5 text-sm font-semibold text-white"
              >
                Save &amp; Log Audit
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk CSV / Excel Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleConfirmImport}
            className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">Import Students (CSV / Excel)</h3>
                <p className="text-xs text-slate-500">
                  Generates a unique QR token for every student automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-xs text-slate-600">
                Required columns: <span className="font-mono font-semibold">fullName</span>,{' '}
                <span className="font-mono font-semibold">studentNumber</span>,{' '}
                <span className="font-mono font-semibold">gradeLevel</span>,{' '}
                <span className="font-mono font-semibold">section</span>. Optional:{' '}
                <span className="font-mono">email</span>, <span className="font-mono">guardianContact</span>,{' '}
                <span className="font-mono">password</span>.
              </div>
              <button
                type="button"
                onClick={handleDownloadImportTemplate}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 text-blue-700" />
                <span>Download CSV Template</span>
              </button>
            </div>

            <div>
              <label
                htmlFor="student-import-file"
                className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-white px-4 py-6 text-center transition hover:border-blue-600 hover:bg-blue-50/40"
              >
                <Upload className="h-6 w-6 text-blue-700" />
                <span className="text-sm font-semibold text-slate-900">
                  {importFileName || 'Choose .xlsx, .xls, or .csv file'}
                </span>
                <span className="text-xs text-slate-500">Maximum 500 student records per upload</span>
                <input
                  id="student-import-file"
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={(e) => void handleImportFileChange(e)}
                  className="sr-only"
                />
              </label>
            </div>

            {importRows.length > 0 && (
              <div className="rounded-xl border border-slate-200 p-3.5">
                <p className="text-xs font-bold text-slate-800">
                  Preview ({importRows.length} rows detected)
                </p>
                <div className="mt-2 max-h-40 divide-y divide-slate-100 overflow-y-auto text-xs">
                  {importRows.slice(0, 6).map((r, idx) => (
                    <div key={`${r.studentNumber}-${idx}`} className="flex items-center justify-between py-1.5 gap-2">
                      <span className="truncate font-semibold text-slate-800">{r.fullName || 'Missing name'}</span>
                      <span className="shrink-0 font-mono text-slate-600">
                        {r.studentNumber || 'Missing ID'} · {r.gradeLevel} {r.section}
                      </span>
                    </div>
                  ))}
                  {importRows.length > 6 && (
                    <p className="pt-2 text-[11px] text-slate-500">
                      + {importRows.length - 6} additional row(s) ready to import
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={importRows.length === 0 || importing}
                className="min-h-[44px] rounded-xl bg-[#0F2547] px-5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {importing ? 'Importing...' : `Import ${importRows.length || ''} Students`}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
