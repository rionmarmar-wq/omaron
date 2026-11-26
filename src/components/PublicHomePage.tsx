import React from 'react';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Lock,
  QrCode,
  ScanBarcode,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface PublicHomePageProps {
  onOpenPortal: () => void;
}

export const PublicHomePage: React.FC<PublicHomePageProps> = ({ onOpenPortal }) => {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          <a
            href="/"
            className="font-display text-lg font-bold tracking-tight text-[#0F2547] whitespace-nowrap shrink-0"
          >
            Juan Scanner
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#workflow" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Workflow
            </a>
            <a href="#scanners" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Scanners
            </a>
            <a href="#privacy" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Privacy
            </a>
            <a href="#search-setup" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Search Setup
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onOpenPortal}
              className="min-h-[44px] rounded-xl bg-[#0F2547] px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Portal Login
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split Section */}
        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-16">
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="flex flex-col justify-between lg:col-span-6">
              <div className="border-[#000000]">
                <p className="text-xs font-semibold tracking-wide text-blue-700">
                  SV-MWMS · Student Violation and Make-Up Work Monitoring System
                </p>
                <h1 className="mt-3 font-display text-[clamp(2.1rem,4vw,3.35rem)] font-bold leading-[1.1] tracking-tight text-[#0F2547] text-balance">
                  Violation-only campus gate scanning with verified student records.
                </h1>
                <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600">
                  Students without violations walk right through the school gate without stopping to scan.
                  When a guard identifies a violation, scanning the student&apos;s QR ID retrieves their
                  profile for confirmation and updates their make-up work points (Rs) immediately.
                </p>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onOpenPortal}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-blue-700 px-6 py-3 text-sm font-semibold text-white transition hover:bg-blue-800"
                >
                  <span>Open Staff &amp; Student Portal</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <a
                  href="#workflow"
                  className="inline-flex min-h-[48px] items-center rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Review Gate Policy
                </a>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-[#122a5f] bg-white lg:col-span-6">
              <img
                src="/assets/aistudio/ddbecaee-8efb-4bf2-bd6b-23ff05374c76_b2ac92d0.jpg"
                alt="John B. Lacson Colleges Foundation (Bacolod), Inc. — The Maritime Vanguard"
                referrerPolicy="no-referrer"
                className="block h-auto w-full object-cover"
              />
            </div>
          </div>

          {/* 4-Column Operational Summary Strip */}
          <div className="mt-8 grid gap-4 border-y border-slate-200 py-6 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="font-display text-sm font-bold text-[#0F2547]">Violation-Only Policy</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Compliant students pass freely. Scanning never adds points by itself.
              </p>
            </div>
            <div>
              <p className="font-display text-sm font-bold text-[#0F2547]">Confirmed Entries</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Every incident requires guard category selection and explicit confirmation.
              </p>
            </div>
            <div>
              <p className="font-display text-sm font-bold text-[#0F2547]">Live Multi-Device Sync</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Students see updated Rs balances and timestamps across phones and desktops.
              </p>
            </div>
            <div>
              <p className="font-display text-sm font-bold text-[#0F2547]">Protected Student Data</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                QR tokens hold no PII; student and guard portals stay unindexed and authenticated.
              </p>
            </div>
          </div>
        </section>

        {/* Violation-Only Workflow */}
        <section id="workflow" className="border-t border-slate-200 bg-white py-12 lg:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl font-bold text-[#0F2547] sm:text-3xl">
                01. Violation-Only Gate Workflow
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                SV-MWMS is not an attendance turnstile. Guards only scan a student&apos;s ID when an actual
                handbook violation is observed.
              </p>
            </div>

            <div className="mt-8 grid gap-6 md:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 p-6">
                <p className="font-mono text-xs font-semibold text-blue-700">Step 1 · Observe</p>
                <h3 className="mt-2 font-display text-lg font-bold text-slate-900">
                  Identify a Handbook Violation
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Students in proper uniform and ID walk straight through the gate. Only students with an
                  observed infraction are asked to present their ID card.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 p-6">
                <p className="font-mono text-xs font-semibold text-blue-700">Step 2 · Verify</p>
                <h3 className="mt-2 font-display text-lg font-bold text-slate-900">
                  Scan QR &amp; Select Policy Category
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Scanning resolves the student&apos;s verified profile and loads active violation categories
                  with administrator-configured Rs values.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 p-6">
                <p className="font-mono text-xs font-semibold text-blue-700">Step 3 · Confirm</p>
                <h3 className="mt-2 font-display text-lg font-bold text-slate-900">
                  Save &amp; Notify Student Account
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  After guard confirmation, the database updates accumulated Rs atomically, logs an audit
                  entry, and notifies the student&apos;s private account.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Two Scanning Methods */}
        <section id="scanners" className="border-t border-slate-200 bg-slate-50 py-12 lg:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl font-bold text-[#0F2547] sm:text-3xl">
                02. Two Real QR Scanning Methods
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Use mobile smartphones on campus patrol or a fixed USB 2D barcode scanner at the main gate
                station without installing extra desktop software.
              </p>
            </div>

            <div className="mt-8 grid gap-6 lg:grid-cols-2">
              <article className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
                <div className="flex items-center gap-3 text-[#0F2547]">
                  <Smartphone className="h-6 w-6 text-blue-700" />
                  <h3 className="font-display text-xl font-bold">Method A — Smartphone Camera &amp; Web Scanner</h3>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  Every printed student QR encodes a secure URL (
                  <code className="font-mono text-xs text-slate-800">/scan/UNIQUE-TOKEN</code>). Scanning
                  with an ordinary Android or iPhone camera opens the site directly and requires officer
                  login before showing the student profile. Guards can also use the built-in WebRTC camera
                  scanner inside the Officer Portal.
                </p>
                <ul className="mt-4 space-y-2 text-xs text-slate-600">
                  <li className="flex items-center gap-2">
                    <Camera className="h-4 w-4 text-blue-700 shrink-0" />
                    <span>Built-in rear camera preview with torch and camera-flip controls</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <QrCode className="h-4 w-4 text-blue-700 shrink-0" />
                    <span>Duplicate-scan cooldown and idempotency protection</span>
                  </li>
                </ul>
              </article>

              <article className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
                <div className="flex items-center gap-3 text-[#0F2547]">
                  <ScanBarcode className="h-6 w-6 text-blue-700" />
                  <h3 className="font-display text-xl font-bold">Method B — Fixed USB 2D Gate Scanner</h3>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  The Officer Gate Scanner tab keeps an auto-focused scanner input ready for USB HID
                  keyboard-wedge 2D QR scanners connected to any Windows, macOS, or Chromebook laptop.
                  Scanning emits the token + Enter suffix, displays the student immediately, and resets to
                  READY TO SCAN after confirmation.
                </p>
                <ul className="mt-4 space-y-2 text-xs text-slate-600">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                    <span>No separate desktop driver or companion utility required</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-blue-700 shrink-0" />
                    <span>Manual student ID search backup always available on the same screen</span>
                  </li>
                </ul>
              </article>
            </div>
          </div>
        </section>

        {/* Privacy & Search Console Guidance */}
        <section id="privacy" className="border-t border-slate-200 bg-white py-12 lg:py-16">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 sm:px-6 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div className="flex items-center gap-2.5 text-[#0F2547]">
                <Lock className="h-5 w-5 text-blue-700" />
                <h2 className="font-display text-2xl font-bold">
                  03. Data Privacy Act (RA 10173) Safeguards
                </h2>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                In alignment with the Philippine Data Privacy Act of 2012, student names, ID numbers, and
                violation records are never embedded in QR codes and are never exposed on public or
                indexable pages.
              </p>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-700">
                <li>• Private routes (<code className="font-mono text-xs">/portal</code>, <code className="font-mono text-xs">/login</code>, <code className="font-mono text-xs">/scan/*</code>, <code className="font-mono text-xs">/api/*</code>) send <code className="font-mono text-xs">noindex, nofollow</code> headers and are disallowed in <code className="font-mono text-xs">robots.txt</code>.</li>
                <li>• Students can only view their own accumulated Rs and personal violation history.</li>
                <li>• Every violation entry, edit, or void action records the officer/admin actor and timestamp in immutable audit logs.</li>
              </ul>
            </div>

            <div id="search-setup" className="rounded-2xl border border-slate-200 bg-slate-50 p-6 lg:col-span-6">
              <h2 className="font-display text-lg font-bold text-[#0F2547]">
                Google Search Console &amp; Sitemap Setup
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Only this public overview page is exposed for search discovery. Once your production
                domain is live over HTTPS, submit the sitemap in Google Search Console (indexing depends on
                Google&apos;s crawl schedule and approval):
              </p>
              <ol className="mt-4 space-y-2 text-xs text-slate-700">
                <li>1. Open <strong>Google Search Console</strong> and add your deployed HTTPS domain property.</li>
                <li>2. Verify domain ownership via DNS TXT record or HTML tag.</li>
                <li>
                  3. Open <strong>Sitemaps</strong> and submit:{' '}
                  <code className="font-mono text-blue-700">{origin}/sitemap.xml</code>
                </li>
                <li>
                  4. Confirm <code className="font-mono text-slate-800">{origin}/robots.txt</code> allows{' '}
                  <code className="font-mono text-slate-800">/</code> while blocking{' '}
                  <code className="font-mono text-slate-800">/scan/</code>,{' '}
                  <code className="font-mono text-slate-800">/portal</code>, and{' '}
                  <code className="font-mono text-slate-800">/api/</code>.
                </li>
              </ol>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white px-4 py-6 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <p>Juan Scanner · SV-MWMS Student Violation and Make-Up Work Monitoring System</p>
          <div className="flex items-center gap-5">
            <a href="/robots.txt" className="hover:text-slate-900 underline">
              robots.txt
            </a>
            <a href="/sitemap.xml" className="hover:text-slate-900 underline">
              sitemap.xml
            </a>
            <button type="button" onClick={onOpenPortal} className="font-semibold text-blue-700 hover:underline">
              Portal Login
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
