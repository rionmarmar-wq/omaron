import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck, User, UserPlus } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { AuthUser } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface LoginScreenProps {
  onAuthenticated: (token: string, user: AuthUser) => void;
  notice?: string | null;
  onBackHome?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onAuthenticated, notice, onBackHome }) => {
  const [initialized, setInitialized] = useState<boolean | null>(null);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-run admin setup fields
  const [adminName, setAdminName] = useState('');
  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{ initialized: boolean }>('/api/auth/bootstrap-status')
      .then((res) => {
        if (active) setInitialized(res.initialized);
      })
      .catch(() => {
        if (active) setInitialized(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      onAuthenticated(res.token, res.user);
    } catch (err: any) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrapAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/bootstrap-admin', {
        method: 'POST',
        body: JSON.stringify({
          fullName: adminName,
          username: adminUsername,
          email: adminEmail,
          password: adminPassword,
        }),
      });
      onAuthenticated(res.token, res.user);
    } catch (err: any) {
      setError(err.message || 'Failed to initialize administrator.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white px-4 py-3.5 sm:px-8">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F2547] text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-[#0F2547] whitespace-nowrap">
              Juan Scanner
            </span>
          </div>
          <div className="flex items-center gap-2">
            {onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Public Home
              </button>
            )}
            <PWAInstallButton compact />
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid w-full max-w-5xl items-stretch gap-8 lg:grid-cols-12">
          {/* Left Institutional Summary */}
          <section className="flex flex-col justify-between rounded-2xl bg-[#0F2547] p-7 text-white sm:p-10 lg:col-span-6">
            <div>
              <p className="text-xs font-semibold tracking-wide text-blue-300">
                Student Violation Monitoring System
              </p>
              <h1 className="mt-3 font-display text-3xl font-bold leading-tight tracking-tight text-balance sm:text-4xl">
                Juan Scanner
              </h1>
              <p className="mt-4 text-sm leading-relaxed text-slate-300">
                Authorized guards scan student identification cards with their device camera to record
                violations accurately. Student records and accumulated points update immediately across
                connected devices.
              </p>
            </div>

            <div className="mt-8 grid gap-4 border-t border-white/15 pt-6 sm:grid-cols-3">
              <div>
                <p className="font-display text-sm font-semibold text-white">Guards &amp; Officers</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  Camera QR scanning, category selection, and instant confirmation.
                </p>
              </div>
              <div>
                <p className="font-display text-sm font-semibold text-white">Students</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  Private personal Rs balance, full history, and digital QR ID pass.
                </p>
              </div>
              <div>
                <p className="font-display text-sm font-semibold text-white">Administrators</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  Account provisioning, violation Rs rules, analytics, and audit logs.
                </p>
              </div>
            </div>
          </section>

          {/* Right Auth / Bootstrap Card */}
          <section className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 lg:col-span-6">
            {initialized === null ? (
              <div className="space-y-4 py-10">
                <div className="h-6 w-48 animate-pulse rounded-lg bg-slate-200" />
                <div className="h-11 w-full animate-pulse rounded-xl bg-slate-100" />
                <div className="h-11 w-full animate-pulse rounded-xl bg-slate-100" />
                <div className="h-12 w-full animate-pulse rounded-xl bg-slate-200" />
              </div>
            ) : initialized === false ? (
              <form onSubmit={handleBootstrapAdmin} className="space-y-4">
                <div className="flex items-center gap-2.5 text-[#0F2547]">
                  <UserPlus className="h-5 w-5 text-blue-700" />
                  <h2 className="font-display text-xl font-bold">Initialize Administrator Account</h2>
                </div>
                <p className="text-sm text-slate-600">
                  Set up the primary system administrator account to manage students, guards, violation
                  categories, and audit records.
                </p>

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
                  >
                    {error}
                  </div>
                )}

                <div>
                  <label htmlFor="admin-name" className="block text-xs font-semibold text-slate-700">
                    Full Name
                  </label>
                  <input
                    id="admin-name"
                    type="text"
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="e.g. Principal Maria Santos"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="admin-user" className="block text-xs font-semibold text-slate-700">
                      Username
                    </label>
                    <input
                      id="admin-user"
                      type="text"
                      required
                      value={adminUsername}
                      onChange={(e) => setAdminUsername(e.target.value)}
                      placeholder="admin"
                      className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-email" className="block text-xs font-semibold text-slate-700">
                      Email (Optional)
                    </label>
                    <input
                      id="admin-email"
                      type="email"
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="admin@school.edu"
                      className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="admin-pass" className="block text-xs font-semibold text-slate-700">
                    Administrator Password
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="admin-pass"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-11 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 min-h-[48px] w-full rounded-xl bg-[#0F2547] px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
                >
                  {submitting ? 'Creating Administrator...' : 'Create Administrator & Enter'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-5">
                <div>
                  <h2 className="font-display text-2xl font-bold text-slate-900">Sign in to Juan Scanner</h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Enter your Student Number, Officer Badge ID, Username, or Email.
                  </p>
                </div>

                {notice && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-900">
                    {notice}
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
                  >
                    {error}
                  </div>
                )}

                <div>
                  <label htmlFor="login-identifier" className="block text-xs font-semibold text-slate-700">
                    Account ID / Username / Email
                  </label>
                  <div className="relative mt-1.5">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="login-identifier"
                      type="text"
                      required
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="e.g. 2026-1042, OFF-001, or admin"
                      className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700">
                    Password
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-11 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[48px] w-full rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:opacity-60"
                >
                  {submitting ? 'Signing In...' : 'Sign In'}
                </button>
              </form>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};
