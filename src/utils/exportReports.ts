import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import type { FarmerLedgerSummary, IrrigationSession, PaymentRecord } from '../types';
import {
  formatCurrencyINR,
  formatDateHindi,
  formatDecimalHours,
  formatHoursMinutesHindi,
  formatTimeHindi,
  getLocalDateKey,
  getPauseCount,
} from './timerMath';

export interface ReportExportContext {
  title: string;
  periodLabel: string;
  totalRunningSeconds: number;
  totalEarnings: number;
  totalPayments: number;
  totalPending: number;
  sessions: IrrigationSession[];
  payments: PaymentRecord[];
  farmerSummaries: FarmerLedgerSummary[];
  mode: 'daily' | 'weekly' | 'monthly' | 'farmer';
}

const PAYMENT_METHOD_HINDI: Record<string, string> = {
  cash: 'नकद',
  upi: 'UPI',
  bank: 'बैंक',
};

/**
 * Exports a genuine multi-sheet Excel (.xlsx) workbook with Hindi column headers.
 */
export function exportReportToExcel(ctx: ReportExportContext): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Summary
  const summaryRows = [
    ['रिपोर्ट का नाम', ctx.title],
    ['अवधि', ctx.periodLabel],
    ['तैयार दिनांक', formatDateHindi(Date.now())],
    ['', ''],
    ['कुल इंजन चलने के घंटे', formatDecimalHours(ctx.totalRunningSeconds)],
    ['कुल समय (घंटे व मिनट)', formatHoursMinutesHindi(ctx.totalRunningSeconds)],
    ['कुल कमाई (₹)', Number(ctx.totalEarnings.toFixed(2))],
    ['कुल प्राप्त भुगतान (₹)', Number(ctx.totalPayments.toFixed(2))],
    ['कुल बकाया राशि (₹)', Number(ctx.totalPending.toFixed(2))],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 28 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'सारांश');

  // Sheet 2: Irrigation Sessions
  const sessionHeaders = [
    'दिनांक',
    'किसान का नाम',
    'गाँव',
    'खेत',
    'शुरू समय',
    'समाप्त समय',
    'विराम संख्या',
    'कुल चलने का समय',
    'घंटे (दशमलव)',
    'दर (₹/घंटा)',
    'कुल राशि (₹)',
    'टिप्पणी',
  ];
  const sessionRows = ctx.sessions.map((s) => [
    formatDateHindi(s.startedAt),
    s.farmerName,
    s.village || '-',
    s.fieldId || '-',
    formatTimeHindi(s.startedAt),
    formatTimeHindi(s.finishedAt),
    getPauseCount(s.segments),
    formatHoursMinutesHindi(s.totalRunningSeconds),
    Number((s.totalRunningSeconds / 3600).toFixed(2)),
    s.hourlyRate,
    Number(s.totalAmount.toFixed(2)),
    s.notes || '',
  ]);
  const wsSessions = XLSX.utils.aoa_to_sheet([sessionHeaders, ...sessionRows]);
  wsSessions['!cols'] = [
    { wch: 15 },
    { wch: 20 },
    { wch: 16 },
    { wch: 18 },
    { wch: 13 },
    { wch: 13 },
    { wch: 12 },
    { wch: 18 },
    { wch: 12 },
    { wch: 12 },
    { wch: 14 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSessions, 'सिंचाई रिकॉर्ड');

  // Sheet 3: Farmer Ledger
  const farmerHeaders = [
    'किसान का नाम',
    'गाँव',
    'खेत की पहचान',
    'जमीन (गुंठा)',
    'दर (₹/घंटा)',
    'कुल घंटे',
    'पिछला बकाया (₹)',
    'सिंचाई शुल्क (₹)',
    'प्राप्त भुगतान (₹)',
    'वर्तमान बकाया (₹)',
  ];
  const farmerRows = ctx.farmerSummaries.map((f) => [
    f.farmer.name,
    f.farmer.village || '-',
    f.farmer.fieldId || '-',
    f.farmer.landGunta || 0,
    f.farmer.hourlyRate,
    Number((f.totalRunningSeconds / 3600).toFixed(2)),
    Number(f.openingBalance.toFixed(2)),
    Number(f.totalIrrigationCharges.toFixed(2)),
    Number(f.totalPaymentsReceived.toFixed(2)),
    Number(f.currentBalance.toFixed(2)),
  ]);
  const wsFarmers = XLSX.utils.aoa_to_sheet([farmerHeaders, ...farmerRows]);
  wsFarmers['!cols'] = [
    { wch: 20 },
    { wch: 16 },
    { wch: 18 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 15 },
    { wch: 15 },
    { wch: 15 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, wsFarmers, 'किसान खाता');

  // Sheet 4: Payments
  const paymentHeaders = ['दिनांक', 'किसान का नाम', 'राशि (₹)', 'माध्यम', 'टिप्पणी'];
  const paymentRows = ctx.payments.map((p) => [
    formatDateHindi(p.date),
    p.farmerName,
    Number(p.amount.toFixed(2)),
    PAYMENT_METHOD_HINDI[p.method] || p.method,
    p.note || '',
  ]);
  const wsPayments = XLSX.utils.aoa_to_sheet([paymentHeaders, ...paymentRows]);
  wsPayments['!cols'] = [{ wch: 15 }, { wch: 22 }, { wch: 14 }, { wch: 12 }, { wch: 28 }];
  XLSX.utils.book_append_sheet(wb, wsPayments, 'भुगतान इतिहास');

  const fileName = `PumpSet-Report-${ctx.mode}-${getLocalDateKey(Date.now())}.xlsx`;
  XLSX.writeFile(wb, fileName);
}

/**
 * Renders high-DPI Hindi Devanagari pages onto offscreen canvas (so browser HarfBuzz shapes
 * Devanagari matras cleanly with zero garbled glyphs) and embeds them into a downloadable PDF.
 */
export function exportReportToPDF(ctx: ReportExportContext): void {
  const PAGE_W = 1240; // A4 @ 150 DPI
  const PAGE_H = 1754;
  const MARGIN = 68;
  const CONTENT_W = PAGE_W - MARGIN * 2;
  const FONT_STACK = '"Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';

  const pages: HTMLCanvasElement[] = [];

  const createPage = (pageNum: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, PAGE_W, PAGE_H);

    // Top green accent bar
    c.fillStyle = '#15803d';
    c.fillRect(0, 0, PAGE_W, 18);

    // Header
    c.fillStyle = '#0f1f14';
    c.font = `700 32px ${FONT_STACK}`;
    c.fillText('पंपसेट मैनेजर (PumpSet Manager)', MARGIN, 76);

    c.fillStyle = '#475569';
    c.font = `500 20px ${FONT_STACK}`;
    c.fillText(`${ctx.title}  ·  ${ctx.periodLabel}`, MARGIN, 112);

    c.textAlign = 'right';
    c.fillStyle = '#64748b';
    c.font = `500 18px ${FONT_STACK}`;
    c.fillText(`दिनांक: ${formatDateHindi(Date.now())}  |  पृष्ठ ${pageNum}`, PAGE_W - MARGIN, 76);
    c.textAlign = 'left';

    // Hairline separator
    c.strokeStyle = '#e2e8e2';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(MARGIN, 134);
    c.lineTo(PAGE_W - MARGIN, 134);
    c.stroke();

    pages.push(canvas);
    return c;
  };

  let pageNum = 1;
  let c = createPage(pageNum);
  let y = 166;

  // KPI Summary Strip (4 clean boxes)
  const kpis = [
    { label: 'कुल कमाई', value: formatCurrencyINR(ctx.totalEarnings), color: '#15803d' },
    { label: 'प्राप्त भुगतान', value: formatCurrencyINR(ctx.totalPayments), color: '#0f1f14' },
    { label: 'कुल बकाया', value: formatCurrencyINR(ctx.totalPending), color: '#b91c1c' },
    { label: 'इंजन घंटे', value: formatHoursMinutesHindi(ctx.totalRunningSeconds), color: '#166534' },
  ];
  const boxGap = 18;
  const boxW = (CONTENT_W - boxGap * 3) / 4;
  const boxH = 104;

  kpis.forEach((kpi, idx) => {
    const x = MARGIN + idx * (boxW + boxGap);
    c.fillStyle = '#f6f8f6';
    c.strokeStyle = '#dce4dc';
    c.lineWidth = 1.5;
    c.beginPath();
    c.roundRect(x, y, boxW, boxH, 12);
    c.fill();
    c.stroke();

    c.fillStyle = '#475569';
    c.font = `500 17px ${FONT_STACK}`;
    c.fillText(kpi.label, x + 18, y + 36);

    c.fillStyle = kpi.color;
    c.font = `700 24px ${FONT_STACK}`;
    c.fillText(kpi.value, x + 18, y + 76);
  });

  y += boxH + 40;

  // Build table columns & rows depending on mode
  const isFarmerMode = ctx.mode === 'farmer';
  const headers = isFarmerMode
    ? ['किसान का नाम', 'गाँव / खेत', 'दर', 'कुल घंटे', 'सिंचाई शुल्क', 'प्राप्त', 'बकाया']
    : ['दिनांक', 'किसान का नाम', 'गाँव', 'चलने का समय', 'दर', 'राशि'];

  const colWidths = isFarmerMode
    ? [210, 210, 100, 140, 150, 140, 154]
    : [160, 240, 180, 220, 130, 174];

  const rows: string[][] = isFarmerMode
    ? ctx.farmerSummaries.map((f) => [
        f.farmer.name,
        `${f.farmer.village || '-'}${f.farmer.fieldId ? ' / ' + f.farmer.fieldId : ''}`,
        `₹${f.farmer.hourlyRate}`,
        formatDecimalHours(f.totalRunningSeconds),
        formatCurrencyINR(f.totalIrrigationCharges + f.openingBalance),
        formatCurrencyINR(f.totalPaymentsReceived),
        formatCurrencyINR(f.currentBalance),
      ])
    : ctx.sessions.map((s) => [
        formatDateHindi(s.startedAt),
        s.farmerName,
        s.village || '-',
        formatHoursMinutesHindi(s.totalRunningSeconds),
        `₹${s.hourlyRate}/घं`,
        formatCurrencyINR(s.totalAmount),
      ]);

  const drawTableHeader = (ctx2d: CanvasRenderingContext2D, startY: number) => {
    ctx2d.fillStyle = '#15803d';
    ctx2d.beginPath();
    ctx2d.roundRect(MARGIN, startY, CONTENT_W, 48, 8);
    ctx2d.fill();

    ctx2d.fillStyle = '#ffffff';
    ctx2d.font = `600 18px ${FONT_STACK}`;
    let curX = MARGIN + 14;
    headers.forEach((h, i) => {
      ctx2d.fillText(h, curX, startY + 31);
      curX += colWidths[i];
    });
    return startY + 54;
  };

  c.fillStyle = '#0f1f14';
  c.font = `700 22px ${FONT_STACK}`;
  c.fillText(isFarmerMode ? 'किसान-वार खाता विवरण' : 'सिंचाई सत्र विवरण', MARGIN, y);
  y += 22;

  y = drawTableHeader(c, y);

  if (rows.length === 0) {
    c.fillStyle = '#64748b';
    c.font = `500 20px ${FONT_STACK}`;
    c.fillText('इस अवधि में कोई रिकॉर्ड उपलब्ध नहीं है।', MARGIN + 16, y + 42);
  } else {
    const rowH = 48;
    rows.forEach((row, rIdx) => {
      if (y + rowH > PAGE_H - 90) {
        pageNum += 1;
        c = createPage(pageNum);
        y = 166;
        y = drawTableHeader(c, y);
      }

      if (rIdx % 2 === 1) {
        c.fillStyle = '#f8faf8';
        c.fillRect(MARGIN, y, CONTENT_W, rowH);
      }

      c.strokeStyle = '#e5ece5';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(MARGIN, y + rowH);
      c.lineTo(MARGIN + CONTENT_W, y + rowH);
      c.stroke();

      c.fillStyle = '#0f1f14';
      c.font = `500 17px ${FONT_STACK}`;
      let curX = MARGIN + 14;
      row.forEach((cell, i) => {
        const maxChars = Math.max(8, Math.floor((colWidths[i] - 18) / 10));
        const text = cell.length > maxChars ? `${cell.slice(0, maxChars - 1)}…` : cell;
        c.fillText(text, curX, y + 31);
        curX += colWidths[i];
      });
      y += rowH;
    });
  }

  // Footer on last page
  c.fillStyle = '#64748b';
  c.font = `400 16px ${FONT_STACK}`;
  c.fillText(
    'यह रिपोर्ट PumpSet Manager द्वारा स्वचालित रूप से तैयार की गई है।',
    MARGIN,
    PAGE_H - 36
  );

  // Assemble PDF via jsPDF
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  pages.forEach((canvas, idx) => {
    if (idx > 0) doc.addPage();
    const imgData = canvas.toDataURL('image/png', 0.95);
    doc.addImage(imgData, 'PNG', 0, 0, 210, 297);
  });

  const fileName = `PumpSet-Report-${ctx.mode}-${getLocalDateKey(Date.now())}.pdf`;
  doc.save(fileName);
}
