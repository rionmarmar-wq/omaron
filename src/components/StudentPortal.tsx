import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  ClipboardList,
  IdCard,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { AuthUser, StudentDashboardData } from '../types';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';
import { StudentQRCard } from './StudentQRCard';

interface StudentPortalProps {
  user: AuthUser;
  onLogout: () => void;
  socketVersion: number;
}

type StudentTab = 'overview' | 'history' | 'id-card';

export const StudentPortal: React.FC<StudentPortalProps> = ({ user, onLogout, socketVersion }) => {
  const [activeTab, setActiveTab] = useState<StudentTab>('overview');
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const res = await apiRequest<StudentDashboardData>('/api/student/dashboard');
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load student dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard, socketVersion]);

  const handleMarkNotificationsRead = async () => {
    try {
      await apiRequest('/api/student/notifications/read', { method: 'POST' });
      void loadDashboard();
    } catch {
      // Ignore transient error
    }
  };

  const student = data?.student;
  const totalRs = student?.accumulatedRs ?? 0;

  return (
    <div className="min-h-screen bg-slate-50 pb-24 lg:pb-10">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0F2547] text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold text-slate-900">Juan Scanner Student</p>
              <p className="truncate text-xs text-slate-500">
                {user.fullName} · <span className="font-mono">{user.studentNumber}</span>
              </p>
            </div>
          </div>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`min-h-[40px] px-2 transition whitespace-nowrap ${
                activeTab === 'overview'
                  ? 'text-blue-700 underline underline-offset-8'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`min-h-[40px] px-2 transition whitespace-nowrap ${
                activeTab === 'history'
                  ? 'text-blue-700 underline underline-offset-8'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Violation History
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('id-card')}
              className={`min-h-[40px] px-2 transition whitespace-nowrap ${
                activeTab === 'id-card'
                  ? 'text-blue-700 underline underline-offset-8'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              My QR ID
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50"
              aria-label="Refresh records"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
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

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {loading && !data ? (
          <div className="space-y-4">
            <div className="h-36 animate-pulse rounded-2xl bg-slate-200" />
            <div className="h-48 animate-pulse rounded-2xl bg-slate-200" />
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">{error}</div>
        ) : data && student ? (
          <>
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* Profile & Accumulated Rs Summary */}
                <div className="grid gap-6 lg:grid-cols-12">
                  <section className="flex flex-col justify-between rounded-2xl bg-[#0F2547] p-6 text-white lg:col-span-7">
                    <div className="flex items-center gap-4">
                      <Avatar src={student.avatarUrl} name={student.fullName} size="lg" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-blue-300">Personal Student Profile</p>
                        <h1 className="truncate font-display text-2xl font-bold">{student.fullName}</h1>
                        <p className="mt-0.5 text-sm text-slate-300">
                          <span className="font-mono font-semibold">{student.studentNumber}</span>
                          {' · '}
                          {student.gradeLevel} — {student.section}
                        </p>
                      </div>
                    </div>

                    <div className="mt-6 grid grid-cols-2 gap-4 border-t border-white/15 pt-5">
                      <div>
                        <p className="text-xs text-slate-300">Total Accumulated Rs</p>
                        <p className="mt-1 font-mono text-3xl font-bold tabular-nums">{totalRs} Rs</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-300">Standing</p>
                        <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold">
                          {totalRs === 0 ? (
                            <>
                              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                              <span className="text-emerald-300">Clear Standing</span>
                            </>
                          ) : totalRs < 10 ? (
                            <>
                              <ShieldAlert className="h-4 w-4 text-amber-400" />
                              <span className="text-amber-300">Advisory Notice</span>
                            </>
                          ) : (
                            <>
                              <ShieldAlert className="h-4 w-4 text-red-400" />
                              <span className="text-red-300">Prefect Review</span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                  </section>

                  {/* Notifications Card */}
                  <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2">
                        <Bell className="h-4 w-4 text-blue-700" />
                        <h2 className="font-display text-base font-bold text-slate-900">
                          Notifications ({data.unreadCount} unread)
                        </h2>
                      </div>
                      {data.unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleMarkNotificationsRead()}
                          className="text-xs font-semibold text-blue-700 hover:underline"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>

                    <div className="mt-3 flex-1 divide-y divide-slate-100 overflow-y-auto max-h-[220px]">
                      {data.notifications.length === 0 ? (
                        <p className="py-8 text-center text-sm text-slate-500">
                          No notifications yet. New violation alerts appear here immediately.
                        </p>
                      ) : (
                        data.notifications.map((n) => (
                          <div key={n.id} className={`py-3 ${n.isRead ? 'opacity-75' : ''}`}>
                            <p className="text-xs font-bold text-slate-900">
                              {n.title}
                              {!n.isRead ? ' · New' : ''}
                            </p>
                            <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{n.message}</p>
                            <p className="mt-1 font-mono text-[11px] text-slate-400">
                              {new Date(n.createdAt + 'Z').toLocaleString()}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </section>
                </div>

                {/* Recent Violations */}
                <section className="rounded-2xl border border-slate-200 bg-white">
                  <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                    <div>
                      <h2 className="font-display text-lg font-bold text-slate-900">Recent Violations</h2>
                      <p className="text-xs text-slate-500">
                        Read-only personal record synced live from school administration.
                      </p>
                    </div>
                    {data.violations.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('history')}
                        className="text-xs font-semibold text-blue-700 hover:underline"
                      >
                        View all ({data.violations.length})
                      </button>
                    )}
                  </div>

                  {data.violations.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      You have no recorded violations. Keep upholding campus standards.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {data.violations.slice(0, 5).map((v) => (
                        <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                          <div className="min-w-0">
                            <p className="font-display text-sm font-bold text-slate-900">{v.categoryName}</p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              Recorded by {v.officerName}
                              {v.location ? ` · ${v.location}` : ''}
                              {' · '}
                              {new Date(v.recordedAt + 'Z').toLocaleString()}
                            </p>
                          </div>
                          <div className="text-right">
                            <p
                              className={`font-mono text-sm font-bold tabular-nums ${
                                v.status === 'voided' ? 'line-through text-slate-400' : 'text-red-700'
                              }`}
                            >
                              +{v.rsPoints} Rs
                            </p>
                            <p className="text-xs capitalize text-slate-500">{v.status}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {activeTab === 'history' && (
              <section className="rounded-2xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">Complete Violation History</h2>
                    <p className="text-xs text-slate-500">
                      Only you and authorized administrators can view this log.
                    </p>
                  </div>
                  <span className="font-mono text-sm font-bold tabular-nums text-[#0F2547]">
                    Active Total: {totalRs} Rs
                  </span>
                </div>

                {data.violations.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">No violation records found.</div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {data.violations.map((v) => (
                      <div key={v.id} className="px-5 py-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-display text-sm font-bold text-slate-900">{v.categoryName}</p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {new Date(v.recordedAt + 'Z').toLocaleString()} · Officer: {v.officerName} (
                              {v.badgeNumber})
                            </p>
                            {v.location && (
                              <p className="mt-1 text-xs text-slate-600">Location: {v.location}</p>
                            )}
                            {v.notes && <p className="mt-1 text-xs text-slate-600">Notes: {v.notes}</p>}
                          </div>
                          <div className="text-right">
                            <p
                              className={`font-mono text-base font-bold tabular-nums ${
                                v.status === 'voided' ? 'line-through text-slate-400' : 'text-red-700'
                              }`}
                            >
                              +{v.rsPoints} Rs
                            </p>
                            <p className="text-xs font-medium capitalize text-slate-500">{v.status}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {activeTab === 'id-card' && (
              <div className="mx-auto max-w-md">
                <StudentQRCard student={student} embedded />
              </div>
            )}
          </>
        ) : null}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Student navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-3 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe lg:hidden"
      >
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={`flex flex-col items-center justify-center gap-1 ${
            activeTab === 'overview' ? 'text-blue-700' : 'text-slate-500'
          }`}
        >
          <LayoutDashboard className="h-5 w-5" />
          <span className="text-[11px] font-semibold">Overview</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`flex flex-col items-center justify-center gap-1 ${
            activeTab === 'history' ? 'text-blue-700' : 'text-slate-500'
          }`}
        >
          <ClipboardList className="h-5 w-5" />
          <span className="text-[11px] font-semibold">History</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('id-card')}
          className={`flex flex-col items-center justify-center gap-1 ${
            activeTab === 'id-card' ? 'text-blue-700' : 'text-slate-500'
          }`}
        >
          <IdCard className="h-5 w-5" />
          <span className="text-[11px] font-semibold">My QR ID</span>
        </button>
      </nav>
    </div>
  );
};
