import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  History,
  LogOut,
  MapPin,
  QrCode,
  ScanBarcode,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { AuthUser, StudentSummary, ViolationCategory, ViolationRecord } from '../types';
import { Avatar } from './Avatar';
import { GateScannerView } from './GateScannerView';
import { PWAInstallButton } from './PWAInstallButton';
import { QRScannerView } from './QRScannerView';

interface OfficerPortalProps {
  user: AuthUser;
  onLogout: () => void;
  socketVersion: number;
  initialScanToken?: string | null;
  onConsumeInitialScanToken?: () => void;
}

type OfficerTab = 'scan' | 'gate-usb' | 'history';
type ScanStep = 'scanning' | 'select-violations' | 'confirm' | 'success';

export const OfficerPortal: React.FC<OfficerPortalProps> = ({
  user,
  onLogout,
  socketVersion,
  initialScanToken,
  onConsumeInitialScanToken,
}) => {
  const [activeTab, setActiveTab] = useState<OfficerTab>('scan');
  const [returnTab, setReturnTab] = useState<'scan' | 'gate-usb'>('scan');
  const [step, setStep] = useState<ScanStep>('scanning');

  const [categories, setCategories] = useState<ViolationCategory[]>([]);
  const [history, setHistory] = useState<ViolationRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const [selectedStudent, setSelectedStudent] = useState<StudentSummary | null>(null);
  const [selectedCatIds, setSelectedCatIds] = useState<string[]>([]);
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');

  const [deepLinkLoading, setDeepLinkLoading] = useState(false);
  const [deepLinkError, setDeepLinkError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [recordedSummary, setRecordedSummary] = useState<{
    addedRs: number;
    accumulatedRs: number;
    violations: ViolationRecord[];
  } | null>(null);

  const loadCategories = useCallback(async () => {
    try {
      const res = await apiRequest<{ categories: ViolationCategory[] }>('/api/categories');
      setCategories(res.categories);
    } catch {
      // Handled gracefully
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await apiRequest<{ violations: ViolationRecord[] }>('/api/officer/history');
      setHistory(res.violations);
    } catch {
      // Keep prior state
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
    void loadHistory();
  }, [loadCategories, loadHistory, socketVersion]);

  const handleStudentIdentified = useCallback((student: StudentSummary, source: 'scan' | 'gate-usb') => {
    setReturnTab(source);
    setActiveTab(source);
    setSelectedStudent(student);
    setSelectedCatIds([]);
    setLocation('');
    setNotes('');
    setSubmitError(null);
    setDeepLinkError(null);
    setIdempotencyKey(crypto.randomUUID());
    setStep('select-violations');
  }, []);

  // Automatically resolve Method A phone-camera deep links (/scan/:token)
  useEffect(() => {
    if (!initialScanToken) return;
    let active = true;
    setDeepLinkLoading(true);
    setDeepLinkError(null);

    apiRequest<{ student: StudentSummary }>(
      `/api/officer/lookup-qr?token=${encodeURIComponent(initialScanToken)}`
    )
      .then((res) => {
        if (!active) return;
        handleStudentIdentified(res.student, 'scan');
      })
      .catch((err: any) => {
        if (!active) return;
        setActiveTab('scan');
        setStep('scanning');
        setDeepLinkError(err.message || 'The scanned QR link is invalid or the student account is inactive.');
      })
      .finally(() => {
        if (active) {
          setDeepLinkLoading(false);
          onConsumeInitialScanToken?.();
        }
      });

    return () => {
      active = false;
    };
  }, [initialScanToken, handleStudentIdentified, onConsumeInitialScanToken]);

  const handleCancelToScan = () => {
    setSelectedStudent(null);
    setSelectedCatIds([]);
    setRecordedSummary(null);
    setSubmitError(null);
    setStep('scanning');
    setActiveTab(returnTab);
  };

  const handleSwitchTab = (tab: OfficerTab) => {
    setActiveTab(tab);
    if (tab === 'scan' || tab === 'gate-usb') {
      setReturnTab(tab);
      setStep('scanning');
      setSelectedStudent(null);
      setSelectedCatIds([]);
      setRecordedSummary(null);
      setSubmitError(null);
    }
  };

  const toggleCategory = (catId: string) => {
    setSelectedCatIds((prev) => {
      if (prev.includes(catId)) {
        return prev.filter((id) => id !== catId);
      }
      if (!user.canMultiSelect) {
        return [catId];
      }
      return [...prev, catId];
    });
  };

  const selectedCategories = categories.filter((c) => selectedCatIds.includes(c.id));
  const pendingRs = selectedCategories.reduce((sum, c) => sum + c.rsValue, 0);

  const handleConfirmRecord = async () => {
    if (!selectedStudent || selectedCatIds.length === 0 || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await apiRequest<{
        duplicate: boolean;
        accumulatedRs: number;
        addedRs: number;
        violations: ViolationRecord[];
      }>('/api/officer/violations', {
        method: 'POST',
        body: JSON.stringify({
          studentId: selectedStudent.id,
          categoryIds: selectedCatIds,
          idempotencyKey,
          location: location.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });
      setRecordedSummary({
        addedRs: res.addedRs,
        accumulatedRs: res.accumulatedRs,
        violations: res.violations,
      });
      setStep('success');
      void loadHistory();
    } catch (err: any) {
      setSubmitError(err.message || 'Could not save violation record.');
    } finally {
      setSubmitting(false);
    }
  };

  const isScannerTab = activeTab === 'scan' || activeTab === 'gate-usb';

  return (
    <div className="min-h-screen bg-slate-50 pb-24 lg:pb-10">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0F2547] text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold text-slate-900">Juan Scanner Officer</p>
              <p className="truncate text-xs text-slate-500">
                {user.fullName} · <span className="font-mono">{user.badgeNumber}</span>
              </p>
            </div>
          </div>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-semibold">
            <button
              type="button"
              onClick={() => handleSwitchTab('scan')}
              className={`min-h-[40px] px-2 transition whitespace-nowrap shrink-0 ${
                activeTab === 'scan' ? 'text-blue-700 underline underline-offset-8' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Camera Scan
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTab('gate-usb')}
              className={`min-h-[40px] px-2 transition whitespace-nowrap shrink-0 ${
                activeTab === 'gate-usb' ? 'text-blue-700 underline underline-offset-8' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              USB Gate Scanner
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTab('history')}
              className={`min-h-[40px] px-2 transition whitespace-nowrap shrink-0 ${
                activeTab === 'history' ? 'text-blue-700 underline underline-offset-8' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Recording History
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-5">
        {deepLinkLoading && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-900">
            Verifying scanned student QR URL...
          </div>
        )}

        {deepLinkError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{deepLinkError}</span>
            </div>
            <button
              type="button"
              onClick={() => setDeepLinkError(null)}
              className="shrink-0 text-xs font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {isScannerTab && (
          <>
            {step === 'scanning' && activeTab === 'scan' && (
              <QRScannerView onStudentIdentified={(stu) => handleStudentIdentified(stu, 'scan')} />
            )}

            {step === 'scanning' && activeTab === 'gate-usb' && (
              <GateScannerView onStudentIdentified={(stu) => handleStudentIdentified(stu, 'gate-usb')} />
            )}

            {step === 'select-violations' && selectedStudent && (
              <div className="mx-auto max-w-3xl space-y-6">
                <div className="flex items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={handleCancelToScan}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Cancel &amp; Rescan</span>
                  </button>
                  <span className="text-xs font-semibold text-slate-500">
                    {user.canMultiSelect ? 'Multi-violation selection enabled' : 'Single-violation selection'}
                  </span>
                </div>

                {/* Identified Student Card */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <Avatar src={selectedStudent.avatarUrl} name={selectedStudent.fullName} size="lg" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-blue-700">Verified Student Profile</p>
                        <h2 className="truncate font-display text-xl font-bold text-slate-900">
                          {selectedStudent.fullName}
                        </h2>
                        <p className="mt-0.5 text-sm text-slate-600">
                          <span className="font-mono font-semibold tabular-nums">
                            {selectedStudent.studentNumber}
                          </span>
                          {' · '}
                          {selectedStudent.gradeLevel} — {selectedStudent.section}
                        </p>
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-100 px-4 py-3 text-right">
                      <p className="text-xs font-medium text-slate-500">Current Balance</p>
                      <p className="font-mono text-2xl font-bold tabular-nums text-[#0F2547]">
                        {selectedStudent.accumulatedRs} Rs
                      </p>
                    </div>
                  </div>
                </section>

                {/* Violation Category Selector */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                  <h3 className="font-display text-lg font-bold text-slate-900">Select Violation(s)</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Rs values are retrieved directly from the school policy database.
                  </p>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {categories.map((cat) => {
                      const selected = selectedCatIds.includes(cat.id);
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => toggleCategory(cat.id)}
                          className={`flex min-h-[76px] items-start justify-between gap-3 rounded-xl border p-4 text-left transition ${
                            selected
                              ? 'border-blue-700 bg-blue-50/70 ring-2 ring-blue-700/15'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-display text-sm font-bold text-slate-900">{cat.name}</p>
                            <p className="mt-1 text-xs leading-relaxed text-slate-600">{cat.description}</p>
                            <p className="mt-1.5 text-xs font-medium capitalize text-slate-500">
                              {cat.severity} severity
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-2">
                            <span className="font-mono text-sm font-bold tabular-nums text-[#0F2547]">
                              +{cat.rsValue} Rs
                            </span>
                            <span
                              className={`flex h-6 w-6 items-center justify-center rounded-md border ${
                                selected
                                  ? 'border-blue-700 bg-blue-700 text-white'
                                  : 'border-slate-300 bg-white text-transparent'
                              }`}
                            >
                              <Check className="h-4 w-4" />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-6 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="viol-loc" className="block text-xs font-semibold text-slate-700">
                        Campus Location (Optional)
                      </label>
                      <div className="relative mt-1.5">
                        <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          id="viol-loc"
                          type="text"
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                          placeholder="e.g. Main Gate, East Wing"
                          className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="viol-notes" className="block text-xs font-semibold text-slate-700">
                        Officer Remarks (Optional)
                      </label>
                      <input
                        id="viol-notes"
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Brief observation note..."
                        className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
                      />
                    </div>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">
                    <div>
                      <p className="text-xs text-slate-500">Selected Total</p>
                      <p className="font-mono text-xl font-bold tabular-nums text-[#0F2547]">
                        +{pendingRs} Rs{' '}
                        <span className="text-xs font-normal text-slate-500">
                          (New total: {selectedStudent.accumulatedRs + pendingRs} Rs)
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={selectedCatIds.length === 0}
                      onClick={() => setStep('confirm')}
                      className="min-h-[48px] rounded-xl bg-blue-700 px-6 py-3 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                    >
                      Review &amp; Confirm
                    </button>
                  </div>
                </section>
              </div>
            )}

            {step === 'confirm' && selectedStudent && (
              <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
                <h2 className="font-display text-xl font-bold text-slate-900">Confirm Violation Record</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Verify the student identity and violation points before saving to the live database.
                </p>

                {submitError && (
                  <div
                    role="alert"
                    className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
                  >
                    {submitError}
                  </div>
                )}

                <div className="mt-5 flex items-center gap-3.5 border-y border-slate-100 py-4">
                  <Avatar src={selectedStudent.avatarUrl} name={selectedStudent.fullName} size="md" />
                  <div>
                    <p className="font-display text-base font-bold text-slate-900">{selectedStudent.fullName}</p>
                    <p className="text-xs text-slate-500">
                      <span className="font-mono">{selectedStudent.studentNumber}</span> ·{' '}
                      {selectedStudent.gradeLevel} {selectedStudent.section}
                    </p>
                  </div>
                </div>

                <div className="mt-5 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-500">Violations to Record</p>
                  {selectedCategories.map((cat) => (
                    <div
                      key={cat.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3"
                    >
                      <span className="text-sm font-semibold text-slate-900">{cat.name}</span>
                      <span className="font-mono text-sm font-bold tabular-nums text-red-700">
                        +{cat.rsValue} Rs
                      </span>
                    </div>
                  ))}
                </div>

                {(location.trim() || notes.trim()) && (
                  <div className="mt-4 space-y-1 text-xs text-slate-600">
                    {location.trim() && (
                      <p>
                        <span className="font-semibold text-slate-800">Location:</span> {location.trim()}
                      </p>
                    )}
                    {notes.trim() && (
                      <p>
                        <span className="font-semibold text-slate-800">Remarks:</span> {notes.trim()}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-5 flex items-center justify-between rounded-xl bg-slate-100 px-4 py-3.5">
                  <span className="text-sm font-semibold text-slate-700">Updated Student Balance</span>
                  <span className="font-mono text-lg font-bold tabular-nums text-[#0F2547]">
                    {selectedStudent.accumulatedRs} → {selectedStudent.accumulatedRs + pendingRs} Rs
                  </span>
                </div>

                <div className="mt-6 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setStep('select-violations')}
                    className="min-h-[48px] rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleConfirmRecord()}
                    className="min-h-[48px] rounded-xl bg-[#0F2547] px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
                  >
                    {submitting ? 'Saving Record...' : 'Confirm & Save'}
                  </button>
                </div>
              </div>
            )}

            {step === 'success' && selectedStudent && recordedSummary && (
              <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-center sm:p-8">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <h2 className="mt-4 font-display text-2xl font-bold text-slate-900">Violation Recorded</h2>
                <p className="mt-2 text-sm text-slate-600">
                  {selectedStudent.fullName} ({selectedStudent.studentNumber}) has been notified and their
                  accumulated balance is now{' '}
                  <span className="font-mono font-bold tabular-nums text-[#0F2547]">
                    {recordedSummary.accumulatedRs} Rs
                  </span>
                  .
                </p>

                <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                  <button
                    type="button"
                    onClick={handleCancelToScan}
                    className="min-h-[48px] flex-1 rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-800"
                  >
                    {returnTab === 'gate-usb' ? 'Return to Gate USB Scanner' : 'Scan Next Student'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStudent(null);
                      setSelectedCatIds([]);
                      setRecordedSummary(null);
                      setSubmitError(null);
                      setStep('scanning');
                      setActiveTab('history');
                    }}
                    className="min-h-[48px] flex-1 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    View History
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'history' && (
          <section className="rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">Your Recording History</h2>
                <p className="text-xs text-slate-500">Chronological log of violations submitted by your badge.</p>
              </div>
              <span className="font-mono text-xs font-semibold tabular-nums text-slate-500">
                {history.length} records
              </span>
            </div>

            {historyLoading && history.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading history...</div>
            ) : history.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No violations recorded yet. Use Camera Scan or USB Gate Scanner to log your first entry.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {history.map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <div className="min-w-0">
                      <p className="font-display text-sm font-bold text-slate-900">
                        {item.studentName}{' '}
                        <span className="font-mono text-xs font-medium text-slate-500">
                          {item.studentNumber}
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {item.categoryName}
                        {item.location ? ` · ${item.location}` : ''}
                        {' · '}
                        {new Date(item.recordedAt + 'Z').toLocaleString()}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-sm font-bold tabular-nums text-[#0F2547]">
                        +{item.rsPoints} Rs
                      </p>
                      <p className="text-xs capitalize text-slate-500">{item.status}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Officer navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-3 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe lg:hidden"
      >
        <button
          type="button"
          onClick={() => handleSwitchTab('scan')}
          className={`flex flex-col items-center justify-center gap-1 ${
            activeTab === 'scan' ? 'text-blue-700' : 'text-slate-500'
          }`}
        >
          <QrCode className="h-5 w-5" />
          <span className="text-[11px] font-semibold">Camera</span>
        </button>
        <button
          type="button"
          onClick={() => handleSwitchTab('gate-usb')}
          className={`flex flex-col items-center justify-center gap-1 ${
            activeTab === 'gate-usb' ? 'text-blue-700' : 'text-slate-500'
          }`}
        >
          <ScanBarcode className="h-5 w-5" />
          <span className="text-[11px] font-semibold">Gate USB</span>
        </button>
        <button
          type="button"
          onClick={() => handleSwitchTab('history')}
          className={`flex flex-col items-center justify-center gap-1 ${
            activeTab === 'history' ? 'text-blue-700' : 'text-slate-500'
          }`}
        >
          <History className="h-5 w-5" />
          <span className="text-[11px] font-semibold">History</span>
        </button>
      </nav>
    </div>
  );
};
