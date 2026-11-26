import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  AlertCircle,
  Camera,
  Flashlight,
  FlashlightOff,
  RefreshCw,
  Search,
  SwitchCamera,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { extractQrToken } from '../lib/qr';
import type { StudentSummary } from '../types';
import { Avatar } from './Avatar';

interface QRScannerViewProps {
  onStudentIdentified: (student: StudentSummary) => void;
}

interface CameraDevice {
  id: string;
  label: string;
}

export const QRScannerView: React.FC<QRScannerViewProps> = ({ onStudentIdentified }) => {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ token: string; at: number } | null>(null);
  const lookupBusyRef = useRef(false);

  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [cameraIndex, setCameraIndex] = useState(0);
  const [cameraState, setCameraState] = useState<'initializing' | 'active' | 'denied' | 'unavailable'>(
    'initializing'
  );
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const [scanError, setScanError] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  // Manual backup search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<StudentSummary[]>([]);
  const [searching, setSearching] = useState(false);

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        await instance.clear();
      } catch {
        // Ignore cleanup errors
      }
      scannerRef.current = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const handleDecodedToken = useCallback(
    async (decodedText: string) => {
      const token = extractQrToken(decodedText);
      if (!token || lookupBusyRef.current) return;

      const now = Date.now();
      if (lastScanRef.current && lastScanRef.current.token === token && now - lastScanRef.current.at < 2800) {
        return;
      }
      lastScanRef.current = { token, at: now };

      lookupBusyRef.current = true;
      setLookingUp(true);
      setScanError(null);

      try {
        const res = await apiRequest<{ student: StudentSummary }>(
          `/api/officer/lookup-qr?token=${encodeURIComponent(token)}`
        );
        await stopCamera();
        onStudentIdentified(res.student);
      } catch (err: any) {
        setScanError(err.message || 'Unrecognized student QR code.');
      } finally {
        lookupBusyRef.current = false;
        setLookingUp(false);
      }
    },
    [onStudentIdentified, stopCamera]
  );

  const startCameraAt = useCallback(
    async (deviceId?: string) => {
      setCameraState('initializing');
      setCameraError(null);
      setScanError(null);
      await stopCamera();

      try {
        const qr = new Html5Qrcode('qr-reader-region', {
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
          verbose: false,
        });
        scannerRef.current = qr;

        const config = {
          fps: 10,
          qrbox: { width: 220, height: 220 },
          aspectRatio: 1.0,
        };

        const cameraConstraint = deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'environment' };

        await qr.start(
          cameraConstraint,
          config,
          (decoded) => {
            void handleDecodedToken(decoded);
          },
          () => {
            // Normal frame without QR code
          }
        );

        setCameraState('active');

        // Inspect torch capability on active video track
        try {
          const capabilities = qr.getRunningTrackCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
          };
          setTorchSupported(Boolean(capabilities?.torch));
        } catch {
          setTorchSupported(false);
        }
      } catch (err: any) {
        const msg = String(err?.message || err || '');
        if (/permission|denied|notallowed/i.test(msg)) {
          setCameraState('denied');
          setCameraError(
            'Camera permission was denied. Enable camera access in your browser or phone settings, or use manual student lookup.'
          );
        } else {
          setCameraState('unavailable');
          setCameraError(
            'No live camera feed detected on this device or browser context. Use manual student lookup below or retry camera access.'
          );
        }
      }
    },
    [handleDecodedToken, stopCamera]
  );

  const initDevicesAndStart = useCallback(async () => {
    setCameraState('initializing');
    setCameraError(null);
    try {
      const devices = await Html5Qrcode.getCameras();
      if (!devices || devices.length === 0) {
        setCameras([]);
        await startCameraAt(undefined);
        return;
      }
      // Prefer rear/environment camera first
      const backIdx = devices.findIndex((d) => /back|rear|environment/i.test(d.label));
      const initialIdx = backIdx >= 0 ? backIdx : 0;
      setCameras(devices);
      setCameraIndex(initialIdx);
      await startCameraAt(devices[initialIdx].id);
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      if (/permission|denied|notallowed/i.test(msg)) {
        setCameraState('denied');
        setCameraError(
          'Camera permission is required to scan student ID QR codes. Allow camera access or use manual search.'
        );
      } else {
        await startCameraAt(undefined);
      }
    }
  }, [startCameraAt]);

  useEffect(() => {
    void initDevicesAndStart();
    return () => {
      void stopCamera();
    };
  }, [initDevicesAndStart, stopCamera]);

  const handleSwitchCamera = async () => {
    if (cameras.length < 2) return;
    const nextIdx = (cameraIndex + 1) % cameras.length;
    setCameraIndex(nextIdx);
    await startCameraAt(cameras[nextIdx].id);
  };

  const handleToggleTorch = async () => {
    const qr = scannerRef.current;
    if (!qr || !torchSupported) return;
    const nextState = !torchOn;
    try {
      await qr.applyVideoConstraints({
        advanced: [{ torch: nextState } as any],
      });
      setTorchOn(nextState);
    } catch {
      setTorchSupported(false);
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

  const handleSelectManualStudent = async (student: StudentSummary) => {
    await stopCamera();
    onStudentIdentified(student);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Live Camera QR Scanner Panel */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">Live ID QR Scanner</h2>
            <p className="text-xs text-slate-500">
              Point the camera directly at a student&apos;s official ID QR code.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {torchSupported && (
              <button
                type="button"
                onClick={handleToggleTorch}
                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                  torchOn
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
                aria-label="Toggle flashlight"
              >
                {torchOn ? <FlashlightOff className="h-4 w-4" /> : <Flashlight className="h-4 w-4" />}
                <span>{torchOn ? 'Light Off' : 'Light'}</span>
              </button>
            )}
            {cameras.length > 1 && (
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                aria-label="Switch camera"
              >
                <SwitchCamera className="h-4 w-4" />
                <span>Flip</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void initDevicesAndStart()}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              aria-label="Restart scanner"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Rescan</span>
            </button>
          </div>
        </div>

        <div className="relative mt-4 overflow-hidden rounded-2xl bg-slate-950 aspect-square max-h-[380px] w-full mx-auto">
          <div id="qr-reader-region" className="h-full w-full" />

          {cameraState === 'active' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative h-56 w-56 rounded-2xl border border-white/25">
                <span className="absolute -left-0.5 -top-0.5 h-7 w-7 rounded-tl-xl border-l-4 border-t-4 border-blue-400" />
                <span className="absolute -right-0.5 -top-0.5 h-7 w-7 rounded-tr-xl border-r-4 border-t-4 border-blue-400" />
                <span className="absolute -bottom-0.5 -left-0.5 h-7 w-7 rounded-bl-xl border-b-4 border-l-4 border-blue-400" />
                <span className="absolute -bottom-0.5 -right-0.5 h-7 w-7 rounded-br-xl border-b-4 border-r-4 border-blue-400" />
              </div>
            </div>
          )}

          {cameraState === 'initializing' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900/90 p-6 text-center text-white">
              <Camera className="h-8 w-8 text-blue-300" />
              <p className="text-sm font-medium">Requesting camera access...</p>
            </div>
          )}

          {(cameraState === 'denied' || cameraState === 'unavailable') && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900 p-6 text-center text-white">
              <AlertCircle className="h-9 w-9 text-amber-400" />
              <p className="max-w-sm text-sm leading-relaxed text-slate-200">{cameraError}</p>
              <button
                type="button"
                onClick={() => void initDevicesAndStart()}
                className="mt-1 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-600"
              >
                <Camera className="h-4 w-4" />
                <span>Enable Camera</span>
              </button>
            </div>
          )}
        </div>

        {lookingUp && (
          <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-900">
            Verifying scanned student identifier...
          </div>
        )}

        {scanError && (
          <div
            role="alert"
            className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{scanError}</span>
            </div>
            <button
              type="button"
              onClick={() => setScanError(null)}
              className="shrink-0 text-xs font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}
      </section>

      {/* Manual Student ID Backup Search */}
      <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-5">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Manual Student Lookup</h2>
          <p className="text-xs text-slate-500">
            Backup identification by student number or name if an ID card is damaged or missing.
          </p>
        </div>

        <div className="relative mt-4">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search student number or name..."
            className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
          />
        </div>

        <div className="mt-4 flex-1 divide-y divide-slate-100 overflow-y-auto max-h-[340px]">
          {searching && searchResults.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">Searching student registry...</p>
          ) : searchResults.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">No active students match your search.</p>
          ) : (
            searchResults.map((stu) => (
              <button
                key={stu.id}
                type="button"
                onClick={() => void handleSelectManualStudent(stu)}
                className="flex min-h-[60px] w-full items-center justify-between gap-3 py-3 text-left transition hover:bg-slate-50 px-2 rounded-xl"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar src={stu.avatarUrl} name={stu.fullName} size="md" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{stu.fullName}</p>
                    <p className="truncate text-xs text-slate-500">
                      <span className="font-mono tabular-nums">{stu.studentNumber}</span>
                      {' · '}
                      {stu.gradeLevel} {stu.section}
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
