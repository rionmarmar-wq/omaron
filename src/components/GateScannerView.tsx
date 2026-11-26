import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, ScanBarcode, Search } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { extractQrToken } from '../lib/qr';
import type { StudentSummary } from '../types';
import { Avatar } from './Avatar';

interface GateScannerViewProps {
  onStudentIdentified: (student: StudentSummary) => void;
}

export const GateScannerView: React.FC<GateScannerViewProps> = ({ onStudentIdentified }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [scanBuffer, setScanBuffer] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  // Manual backup search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<StudentSummary[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const submitScannedValue = async (rawValue: string) => {
    const token = extractQrToken(rawValue);
    if (!token || lookingUp) return;

    setLookingUp(true);
    setLookupError(null);
    try {
      const res = await apiRequest<{ student: StudentSummary }>(
        `/api/officer/lookup-qr?token=${encodeURIComponent(token)}`
      );
      setScanBuffer('');
      onStudentIdentified(res.student);
    } catch (err: any) {
      setLookupError(err.message || 'Unrecognized QR code or inactive student.');
      setScanBuffer('');
      window.setTimeout(() => inputRef.current?.focus(), 50);
    } finally {
      setLookingUp(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === 'Tab') {
      if (scanBuffer.trim()) {
        e.preventDefault();
        void submitScannedValue(scanBuffer);
      }
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (scanBuffer.trim()) {
      void submitScannedValue(scanBuffer);
    }
  };

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await apiRequest<{ students: StudentSummary[] }>(
          `/api/officer/search-students?q=${encodeURIComponent(searchQuery)}`
        );
        if (active) setSearchResults(res.students);
      } catch {
        if (active) setSearchResults([]);
      } finally {
        if (active) setSearching(false);
      }
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* USB Keyboard-Wedge Scanner Station */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">Fixed USB Gate Scanner</h2>
            <p className="text-xs text-slate-500">
              Violation-only mode: scan only when a student has an observed infraction.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-mono text-xs font-bold text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{lookingUp ? 'VERIFYING...' : 'READY TO SCAN'}</span>
          </span>
        </div>

        <form onSubmit={handleFormSubmit} className="mt-5 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
            <label htmlFor="usb-scanner-input" className="flex items-center gap-2 text-xs font-bold text-[#0F2547]">
              <ScanBarcode className="h-4 w-4 text-blue-700" />
              <span>USB 2D QR Keyboard-Wedge Input (Auto-Focused)</span>
            </label>
            <input
              ref={inputRef}
              id="usb-scanner-input"
              type="text"
              autoFocus
              autoComplete="off"
              value={scanBuffer}
              onChange={(e) => setScanBuffer(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Scan student QR ID card or paste /scan/token URL..."
              className="mt-2.5 min-h-[52px] w-full rounded-xl border border-slate-300 bg-white px-4 font-mono text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                Supports Enter or Tab suffix automatically from USB HID scanners.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => inputRef.current?.focus()}
                  className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Focus Input
                </button>
                <button
                  type="submit"
                  disabled={!scanBuffer.trim() || lookingUp}
                  className="min-h-[40px] rounded-xl bg-[#0F2547] px-4 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
                >
                  Look Up
                </button>
              </div>
            </div>
          </div>
        </form>

        {lookupError && (
          <div
            role="alert"
            className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{lookupError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setLookupError(null);
                inputRef.current?.focus();
              }}
              className="shrink-0 text-xs font-semibold underline"
            >
              Clear
            </button>
          </div>
        )}

        <div className="mt-5 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-600">
          <p className="font-semibold text-slate-800">Hardware Compatibility Note</p>
          <p className="mt-1">
            Standard USB 2D QR scanners in <strong>USB HID Keyboard Emulation</strong> mode work directly
            with this page with no extra software. If your fixed-mount scanner is currently in USB Virtual
            COM / Serial mode, scan the manufacturer&apos;s HID Keyboard configuration barcode with Enter
            suffix enabled.
          </p>
        </div>
      </section>

      {/* Manual Student Lookup Backup */}
      <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-5">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Manual Student Lookup</h2>
          <p className="text-xs text-slate-500">
            Search by student number or name if the student left their ID card at home.
          </p>
        </div>

        <div className="relative mt-4">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search student number or name..."
            className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm text-slate-900 outline-none focus:border-blue-700"
          />
        </div>

        <div className="mt-4 flex-1 divide-y divide-slate-100 overflow-y-auto max-h-[320px]">
          {searching && searchResults.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">Searching student registry...</p>
          ) : searchResults.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">No matching active students.</p>
          ) : (
            searchResults.map((stu) => (
              <button
                key={stu.id}
                type="button"
                onClick={() => onStudentIdentified(stu)}
                className="flex min-h-[60px] w-full items-center justify-between gap-3 rounded-xl px-2 py-3 text-left transition hover:bg-slate-50"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar src={stu.avatarUrl} name={stu.fullName} size="md" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{stu.fullName}</p>
                    <p className="truncate text-xs text-slate-500">
                      <span className="font-mono">{stu.studentNumber}</span> · {stu.gradeLevel} {stu.section}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-slate-700">
                  {stu.accumulatedRs} Rs
                </span>
              </button>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
