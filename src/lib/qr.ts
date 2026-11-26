import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { StudentSummary } from '../types';

export function extractQrToken(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  // Support scanning full URLs like https://domain.com/scan/SVMWMS:STU:JB25SH0042
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const url = new URL(trimmed);
      const match = url.pathname.match(/\/scan\/([^/?#]+)/i);
      if (match && match[1]) {
        return decodeURIComponent(match[1]).trim();
      }
    }
  } catch {
    // Fall through to path extraction
  }

  const pathMatch = trimmed.match(/\/scan\/([^/?#\s]+)/i);
  if (pathMatch && pathMatch[1]) {
    return decodeURIComponent(pathMatch[1]).trim();
  }

  return trimmed;
}

export function buildStudentScanUrl(qrToken: string, baseOrigin?: string): string {
  const origin = (baseOrigin || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
  return `${origin}/scan/${encodeURIComponent(qrToken)}`;
}

export async function generateBulkQrPdf(students: StudentSummary[], baseOrigin?: string): Promise<void> {
  if (students.length === 0) return;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 12;
  const marginY = 16;
  const cols = 2;
  const rows = 4;
  const gapX = 8;
  const gapY = 6;
  const cardW = (pageWidth - marginX * 2 - gapX * (cols - 1)) / cols;
  const cardH = (pageHeight - marginY * 2 - gapY * (rows - 1)) / rows;

  const drawHeader = (pageNum: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 37, 71);
    doc.text('Juan Scanner — SV-MWMS Printable Student QR ID Cards', marginX, 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Page ${pageNum} · Violation-Only Verification Pass`, pageWidth - marginX, 10, { align: 'right' });
  };

  let pageNum = 1;
  drawHeader(pageNum);

  for (let i = 0; i < students.length; i++) {
    const indexOnPage = i % (cols * rows);
    if (i > 0 && indexOnPage === 0) {
      doc.addPage();
      pageNum += 1;
      drawHeader(pageNum);
    }

    const col = indexOnPage % cols;
    const row = Math.floor(indexOnPage / cols);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);

    const student = students[i];
    const scanUrl = buildStudentScanUrl(student.qrToken, baseOrigin);
    const qrDataUrl = await QRCode.toDataURL(scanUrl, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0F2547', light: '#FFFFFF' },
    });

    // Card border
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, y, cardW, cardH, 3, 3);

    // Top navy band
    doc.setFillColor(15, 37, 71);
    doc.roundedRect(x, y, cardW, 11, 3, 3, 'F');
    doc.rect(x, y + 7, cardW, 4, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text('SV-MWMS · OFFICIAL STUDENT ID', x + 4, y + 7);

    // QR Code on right side
    const qrSize = 33;
    doc.addImage(qrDataUrl, 'PNG', x + cardW - qrSize - 4, y + 15, qrSize, qrSize);

    // Student text on left side (strictly name, ID, grade/section — no sensitive PII)
    const textMaxW = cardW - qrSize - 11;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    const nameLines = doc.splitTextToSize(student.fullName, textMaxW);
    doc.text(nameLines.slice(0, 2), x + 4, y + 20);

    doc.setFont('courier', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(29, 78, 216);
    doc.text(student.studentNumber, x + 4, y + 33);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`${student.gradeLevel} · ${student.section}`, x + 4, y + 39);

    doc.setFont('courier', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(student.qrToken, x + 4, y + cardH - 5);
  }

  doc.save(`Juan-Scanner-Student-QR-Cards.pdf`);
}
