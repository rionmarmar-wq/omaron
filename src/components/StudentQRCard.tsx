import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Download, FileCode2, Printer, ShieldCheck, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { buildStudentScanUrl } from '../lib/qr';
import type { StudentSummary } from '../types';
import { Avatar } from './Avatar';

interface StudentQRCardProps {
  student: StudentSummary;
  onClose?: () => void;
  embedded?: boolean;
}

export const StudentQRCard: React.FC<StudentQRCardProps> = ({ student, onClose, embedded = false }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dataUrl, setDataUrl] = useState<string>('');
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [publicOrigin, setPublicOrigin] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.origin : ''
  );

  useEffect(() => {
    let active = true;
    apiRequest<{ appUrl: string | null }>('/api/public-config')
      .then((cfg) => {
        if (active && cfg.appUrl) {
          setPublicOrigin(cfg.appUrl);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const scanUrl = buildStudentScanUrl(student.qrToken, publicOrigin);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(scanUrl, {
      width: 360,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F2547',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {});

    QRCode.toString(scanUrl, {
      type: 'svg',
      width: 360,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F2547',
        light: '#FFFFFF',
      },
    })
      .then((svg) => {
        if (active) setSvgMarkup(svg);
      })
      .catch(() => {});

    if (canvasRef.current) {
      QRCode.toCanvas(canvasRef.current, scanUrl, {
        width: 220,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0F2547',
          light: '#FFFFFF',
        },
      }).catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [scanUrl]);

  const handleDownloadPng = () => {
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `Juan-Scanner-ID-${student.studentNumber}.png`;
    link.click();
  };

  const handleDownloadSvg = () => {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Juan-Scanner-ID-${student.studentNumber}.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  const cardBody = (
    <div className="w-full overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between bg-[#0F2547] px-5 py-4 text-white">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-blue-300" />
          <div>
            <p className="font-display text-sm font-bold tracking-tight">Official Student Identification</p>
            <p className="text-xs text-slate-300">Juan Scanner Campus Verification Pass</p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-200 transition hover:bg-white/10"
            aria-label="Close ID card"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <div className="p-6">
        <div className="flex items-center gap-4 border-b border-slate-100 pb-5">
          <Avatar src={student.avatarUrl} name={student.fullName} size="lg" />
          <div className="min-w-0">
            <h3 className="truncate font-display text-lg font-bold text-slate-900">{student.fullName}</h3>
            <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-blue-700">
              {student.studentNumber}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {student.gradeLevel} · {student.section}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col items-center">
          <div className="rounded-2xl border border-slate-200 bg-white p-3">
            <canvas ref={canvasRef} className="block h-[220px] w-[220px]" />
          </div>
          <p className="mt-3 max-w-full truncate font-mono text-[11px] text-slate-500" title={scanUrl}>
            {scanUrl}
          </p>
          <p className="mt-1 text-center text-xs text-slate-500">
            Encodes only an opaque verification URL. Officer login is required to view records.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-2.5 print:hidden">
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            <span>PNG</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadSvg}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <FileCode2 className="h-4 w-4" />
            <span>SVG</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#0F2547] px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            <Printer className="h-4 w-4" />
            <span>Print</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (embedded) {
    return cardBody;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md">{cardBody}</div>
    </div>
  );
};
