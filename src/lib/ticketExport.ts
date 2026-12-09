import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { formatJakartaDate, formatJakartaDateTime, formatJakartaTime, formatKg } from './formatters';
import { CompanySettings, PaperSize, WeighingTransaction } from '../types/weighbridge';

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:image/')) return url;
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Generate official PDF Weighbridge Ticket in A4, A5, Thermal 80mm, or Thermal 58mm */
export async function downloadTicketPdf(
  tx: WeighingTransaction,
  paperSize: PaperSize = 'A5'
): Promise<void> {
  const snap = tx.companySnapshot;
  const logoData = snap.logoUrl ? await loadImageAsDataUrl(snap.logoUrl) : null;

  if (paperSize === 'THERMAL_58' || paperSize === 'THERMAL_80') {
    const widthMm = paperSize === 'THERMAL_58' ? 58 : 80;
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [widthMm, 210],
    });
    const margin = 4;
    const usable = widthMm - margin * 2;
    let y = 6;

    if (logoData) {
      try {
        doc.addImage(logoData, 'PNG', widthMm / 2 - 7, y, 14, 14);
        y += 16;
      } catch {
        // Ignore logo error
      }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(paperSize === 'THERMAL_58' ? 8.5 : 10);
    doc.text(snap.officialName, widthMm / 2, y, { align: 'center', maxWidth: usable });
    y += 4;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(paperSize === 'THERMAL_58' ? 6.5 : 7.5);
    const addrLines = doc.splitTextToSize(`${snap.address}${snap.city ? ', ' + snap.city : ''}`, usable);
    doc.text(addrLines, widthMm / 2, y, { align: 'center' });
    y += addrLines.length * 3 + 1;
    doc.text(`Telp: ${snap.phone}`, widthMm / 2, y, { align: 'center' });
    y += 3.5;
    doc.text(snap.siteName, widthMm / 2, y, { align: 'center', maxWidth: usable });
    y += 4;

    doc.setDrawColor(40);
    doc.setLineDashPattern([1, 1], 0);
    doc.line(margin, y, widthMm - margin, y);
    y += 4;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(paperSize === 'THERMAL_58' ? 8 : 9);
    doc.text('TIKET TIMBANGAN KENDARAAN', widthMm / 2, y, { align: 'center' });
    y += 3.5;
    doc.setFontSize(7);
    doc.text(tx.ticketNumber, widthMm / 2, y, { align: 'center' });
    if (tx.printCount > 0) {
      y += 3;
      doc.setFont('helvetica', 'normal');
      doc.text(`CETAK ULANG #${tx.printCount + 1}`, widthMm / 2, y, { align: 'center' });
    }
    y += 4;
    doc.line(margin, y, widthMm - margin, y);
    y += 4;

    const addRow = (label: string, val: string, bold = false) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(paperSize === 'THERMAL_58' ? 6.8 : 7.8);
      doc.text(label, margin, y);
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      const lines = doc.splitTextToSize(val || '-', usable * 0.58);
      doc.text(lines, widthMm - margin, y, { align: 'right' });
      y += Math.max(3.5, lines.length * 3.2);
    };

    addRow('Tanggal', formatJakartaDate(tx.firstWeighAt || tx.createdAt));
    addRow('Kategori', tx.category);
    addRow(tx.category === 'SUPPLIER' ? 'Supplier' : 'Customer', tx.partyName, true);
    addRow('Plat Nomor', tx.plateNumber, true);
    addRow('Kendaraan', tx.vehicleType);
    addRow('Sopir', tx.driverName);
    addRow('Muatan', tx.productName, true);
    if (tx.origin) addRow('Asal', tx.origin);
    if (tx.destination) addRow('Tujuan', tx.destination);

    y += 1;
    doc.line(margin, y, widthMm - margin, y);
    y += 4;

    addRow('Jam Timbang 1', formatJakartaTime(tx.firstWeighAt));
    addRow('Jam Timbang 2', formatJakartaTime(tx.secondWeighAt));
    addRow('Berat Isi (Gross)', formatKg(tx.grossWeightKg), true);
    addRow('Berat Kosong (Tare)', formatKg(tx.tareWeightKg), true);

    y += 1;
    doc.setLineDashPattern([], 0);
    doc.line(margin, y, widthMm - margin, y);
    y += 4.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(paperSize === 'THERMAL_58' ? 9 : 11);
    doc.text('BERAT BERSIH', margin, y);
    doc.text(formatKg(tx.netWeightKg), widthMm - margin, y, { align: 'right' });
    y += 5;

    doc.setLineDashPattern([1, 1], 0);
    doc.line(margin, y, widthMm - margin, y);
    y += 4;

    addRow('Status', tx.status, true);
    addRow('Operator 1', tx.operator1Name);
    addRow('Operator 2', tx.operator2Name || '-');
    if (tx.notes) addRow('Catatan', tx.notes);

    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.text('Sopir              Operator', widthMm / 2, y, { align: 'center' });
    y += 12;
    doc.text('(__________)      (__________)', widthMm / 2, y, { align: 'center' });
    y += 5;
    doc.text(`Penanggung Jawab: ${snap.picName}`, widthMm / 2, y, { align: 'center', maxWidth: usable });

    doc.save(`${tx.ticketNumber}_${paperSize}.pdf`);
    return;
  }

  // Standard A4 or A5 Landscape/Portrait Official Weighbridge Ticket
  const isA5 = paperSize === 'A5';
  const doc = new jsPDF({
    orientation: isA5 ? 'landscape' : 'portrait',
    unit: 'mm',
    format: isA5 ? 'a5' : 'a4',
  });

  const pageW = doc.internal.pageSize.getWidth();
  const margin = 12;

  // Top Header Band
  doc.setFillColor(15, 42, 74); // Deep Navy
  doc.rect(0, 0, pageW, 24, 'F');

  if (logoData) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(margin, 3.5, 17, 17, 2, 2, 'F');
      doc.addImage(logoData, 'PNG', margin + 1, 4.5, 15, 15);
    } catch {
      // ignore
    }
  }

  const textStart = logoData ? margin + 21 : margin;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 12 : 14);
  doc.text(snap.officialName, textStart, 9.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isA5 ? 7.5 : 8.5);
  const fullAddr = [snap.address, snap.city, snap.province].filter(Boolean).join(', ');
  doc.text(fullAddr, textStart, 14.5, { maxWidth: pageW - textStart - 52 });
  doc.text(
    `Telp: ${snap.phone}${snap.email ? '  |  Email: ' + snap.email : ''}`,
    textStart,
    19
  );
  doc.text(snap.siteName, pageW - margin, 10, { align: 'right' });
  doc.setFontSize(7.5);
  doc.text(tx.status, pageW - margin, 15.5, { align: 'right' });
  if (tx.printCount > 0) {
    doc.text(`CETAK ULANG #${tx.printCount + 1}`, pageW - margin, 20, { align: 'right' });
  }

  // Title Row
  let y = 31;
  doc.setTextColor(15, 42, 74);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 11 : 13);
  doc.text('TIKET TIMBANGAN KENDARAAN / WEIGHBRIDGE TICKET', margin, y);

  doc.setFont('courier', 'bold');
  doc.setFontSize(isA5 ? 11 : 12);
  doc.text(tx.ticketNumber, pageW - margin, y, { align: 'right' });

  y += 3;
  doc.setDrawColor(22, 163, 74);
  doc.setLineWidth(0.7);
  doc.line(margin, y, pageW - margin, y);

  // Two-column metadata table
  autoTable(doc, {
    startY: y + 3,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: isA5 ? 8 : 9, cellPadding: isA5 ? 1.8 : 2.5, textColor: [15, 23, 42] },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: isA5 ? 30 : 38 },
      1: { cellWidth: isA5 ? 60 : 56 },
      2: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: isA5 ? 30 : 38 },
      3: { cellWidth: 'auto' },
    },
    body: [
      ['Tanggal', formatJakartaDate(tx.firstWeighAt || tx.createdAt), 'Plat Nomor', tx.plateNumber],
      ['Kategori', tx.category, 'Jenis Kendaraan', tx.vehicleType],
      [tx.category === 'SUPPLIER' ? 'Supplier' : 'Customer', tx.partyName, 'Nama Sopir', tx.driverName],
      ['Jenis Muatan', tx.productName, 'No. HP Sopir', tx.driverPhone || '-'],
      ['Asal Barang', tx.origin || '-', 'Tujuan Barang', tx.destination || '-'],
    ],
  });

  const afterMetaY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 40;

  // Weight Summary Table
  autoTable(doc, {
    startY: afterMetaY + 4,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: { fillColor: [15, 42, 74], textColor: [255, 255, 255], fontSize: isA5 ? 8 : 9 },
    styles: { fontSize: isA5 ? 8.5 : 9.5, cellPadding: isA5 ? 2 : 2.8 },
    head: [['Parameter Penimbangan', 'Waktu (WIB)', 'Operator', 'Berat (KG)']],
    body: [
      [
        'Berat Isi (Gross)',
        tx.weighingOrder === 'GROSS_FIRST' ? formatJakartaTime(tx.firstWeighAt) : formatJakartaTime(tx.secondWeighAt),
        tx.weighingOrder === 'GROSS_FIRST' ? tx.operator1Name : tx.operator2Name || '-',
        { content: formatKg(tx.grossWeightKg), styles: { halign: 'right', fontStyle: 'bold' } },
      ],
      [
        'Berat Kosong (Tare)',
        tx.weighingOrder === 'TARE_FIRST' ? formatJakartaTime(tx.firstWeighAt) : formatJakartaTime(tx.secondWeighAt),
        tx.weighingOrder === 'TARE_FIRST' ? tx.operator1Name : tx.operator2Name || '-',
        { content: formatKg(tx.tareWeightKg), styles: { halign: 'right', fontStyle: 'bold' } },
      ],
      [
        { content: 'BERAT BERSIH (NETTO = ISI - KOSONG)', colSpan: 3, styles: { fontStyle: 'bold', fillColor: [240, 253, 244], textColor: [22, 101, 52] } },
        { content: formatKg(tx.netWeightKg), styles: { halign: 'right', fontStyle: 'bold', fontSize: isA5 ? 10.5 : 12, fillColor: [240, 253, 244], textColor: [22, 101, 52] } },
      ],
    ],
  });

  const afterWeightY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || afterMetaY + 35;

  // Notes
  let sigY = afterWeightY + 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Keterangan: ${tx.notes || '-'}`, margin, sigY);
  if (tx.cancelReason) {
    sigY += 4;
    doc.setTextColor(185, 28, 28);
    doc.text(`DIBATALKAN (${tx.cancelledByName || '-'}): ${tx.cancelReason}`, margin, sigY);
    doc.setTextColor(71, 85, 105);
  }

  // Signature + Stamp Grid
  sigY += 6;
  const colW = (pageW - margin * 2) / 4;
  const labels = ['Sopir', 'Operator Timbang', 'Penanggung Jawab', 'Stempel Resmi'];
  labels.forEach((lbl, idx) => {
    const cx = margin + colW * idx + colW / 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(lbl, cx, sigY, { align: 'center' });

    if (idx === 3) {
      doc.setDrawColor(148, 163, 184);
      doc.setLineDashPattern([1.5, 1.5], 0);
      doc.roundedRect(margin + colW * idx + 4, sigY + 2.5, colW - 8, isA5 ? 16 : 22, 2, 2);
      doc.setLineDashPattern([], 0);
    } else {
      const lineY = sigY + (isA5 ? 17 : 23);
      doc.setDrawColor(100, 116, 139);
      doc.line(margin + colW * idx + 4, lineY, margin + colW * (idx + 1) - 4, lineY);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      const personName =
        idx === 0
          ? tx.driverName
          : idx === 1
          ? tx.operator2Name || tx.operator1Name
          : snap.picName;
      doc.text(personName, cx, lineY + 3.5, { align: 'center', maxWidth: colW - 4 });
    }
  });

  doc.save(`${tx.ticketNumber}_${paperSize}.pdf`);
}

/** Neutralize spreadsheet formula injection (=, +, -, @, tab, CR) on text cells */
function safeExcelCell(val: string | null | undefined): string {
  const s = (val ?? '').toString();
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

/** Export filtered report to multi-sheet Excel XLSX */
export function exportReportToExcel(
  transactions: WeighingTransaction[],
  company: CompanySettings,
  filterSummary: string
): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Main Transaction Ledger
  const rows = transactions.map((tx, idx) => ({
    No: idx + 1,
    'Nomor Tiket': safeExcelCell(tx.ticketNumber),
    Tanggal: formatJakartaDate(tx.firstWeighAt || tx.createdAt),
    'Jam Timbang 1': formatJakartaTime(tx.firstWeighAt),
    'Jam Timbang 2': formatJakartaTime(tx.secondWeighAt),
    Kategori: safeExcelCell(tx.category),
    'Nama Supplier/Customer': safeExcelCell(tx.partyName),
    'Plat Nomor': safeExcelCell(tx.plateNumber),
    'Jenis Kendaraan': safeExcelCell(tx.vehicleType),
    'Nama Sopir': safeExcelCell(tx.driverName),
    'Jenis Muatan': safeExcelCell(tx.productName),
    'Asal Barang': safeExcelCell(tx.origin || '-'),
    'Tujuan Barang': safeExcelCell(tx.destination || '-'),
    'Berat Kosong (KG)': tx.tareWeightKg ?? 0,
    'Berat Isi (KG)': tx.grossWeightKg ?? 0,
    'Berat Bersih (KG)': tx.netWeightKg ?? 0,
    'Operator 1': safeExcelCell(tx.operator1Name),
    'Operator 2': safeExcelCell(tx.operator2Name || '-'),
    Status: safeExcelCell(tx.status),
    Keterangan: safeExcelCell(tx.notes || ''),
  }));

  const headerRows = [
    [company.officialName],
    ['LAPORAN TRANSAKSI TIMBANGAN KENDARAAN (WEIGHBRIDGE)'],
    [`Lokasi: ${company.siteName} | Filter: ${filterSummary}`],
    [`Dicetak: ${formatJakartaDateTime(new Date())}`],
    [],
  ];

  const wsMain = XLSX.utils.aoa_to_sheet(headerRows);
  XLSX.utils.sheet_add_json(wsMain, rows, { origin: 'A6' });
  wsMain['!cols'] = [
    { wch: 5 },
    { wch: 20 },
    { wch: 14 },
    { wch: 15 },
    { wch: 15 },
    { wch: 12 },
    { wch: 28 },
    { wch: 14 },
    { wch: 14 },
    { wch: 20 },
    { wch: 20 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 18 },
    { wch: 18 },
    { wch: 12 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, wsMain, 'Laporan Transaksi');

  // Helper to build grouping sheet
  const buildSummarySheet = (
    name: string,
    labelHeader: string,
    filtered: WeighingTransaction[],
    keyFn: (t: WeighingTransaction) => string
  ) => {
    const map = new Map<string, { count: number; tare: number; gross: number; net: number }>();
    filtered.forEach((t) => {
      if (t.status === 'CANCELLED') return;
      const k = keyFn(t) || '-';
      const cur = map.get(k) || { count: 0, tare: 0, gross: 0, net: 0 };
      cur.count += 1;
      cur.tare += t.tareWeightKg || 0;
      cur.gross += t.grossWeightKg || 0;
      cur.net += t.netWeightKg || 0;
      map.set(k, cur);
    });
    const summaryRows = Array.from(map.entries()).map(([k, v], i) => ({
      No: i + 1,
      [labelHeader]: k,
      'Jumlah Transaksi': v.count,
      'Total Berat Kosong (KG)': v.tare,
      'Total Berat Isi (KG)': v.gross,
      'Total Berat Bersih (KG)': v.net,
    }));
    const ws = XLSX.utils.json_to_sheet(summaryRows.length ? summaryRows : [{ [labelHeader]: 'Tidak ada data' }]);
    XLSX.utils.book_append_sheet(wb, ws, name);
  };

  buildSummarySheet(
    'Rekap Supplier',
    'Nama Supplier',
    transactions.filter((t) => t.category === 'SUPPLIER'),
    (t) => t.partyName
  );
  buildSummarySheet(
    'Rekap Customer',
    'Nama Customer',
    transactions.filter((t) => t.category === 'CUSTOMER'),
    (t) => t.partyName
  );
  buildSummarySheet('Rekap Jenis Muatan', 'Jenis Muatan', transactions, (t) => t.productName);
  buildSummarySheet('Rekap Operator', 'Nama Operator', transactions, (t) => t.operator1Name);

  const fileStamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Laporan_Timbangan_${company.shortName || 'WeighTech'}_${fileStamp}.xlsx`);
}

/** Export filtered report to official Landscape A4 PDF */
export async function exportReportToPdf(
  transactions: WeighingTransaction[],
  company: CompanySettings,
  filterSummary: string
): Promise<void> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const logoData = company.logoUrl ? await loadImageAsDataUrl(company.logoUrl) : null;

  doc.setFillColor(15, 42, 74);
  doc.rect(0, 0, pageW, 24, 'F');
  if (logoData) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(12, 3.5, 17, 17, 2, 2, 'F');
      doc.addImage(logoData, 'PNG', 13, 4.5, 15, 15);
    } catch {
      // ignore
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(company.officialName, logoData ? 33 : 12, 10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`LAPORAN PENIMBANGAN KENDARAAN — ${company.siteName}`, logoData ? 33 : 12, 15.5);
  doc.text(`Filter: ${filterSummary}  |  Dicetak: ${formatJakartaDateTime(new Date())}`, logoData ? 33 : 12, 20.5);

  const completed = transactions.filter((t) => t.status === 'COMPLETED');
  const totalNet = completed.reduce((acc, t) => acc + (t.netWeightKg || 0), 0);
  const totalGross = completed.reduce((acc, t) => acc + (t.grossWeightKg || 0), 0);
  const totalTare = completed.reduce((acc, t) => acc + (t.tareWeightKg || 0), 0);

  autoTable(doc, {
    startY: 28,
    margin: { left: 10, right: 10 },
    headStyles: { fillColor: [15, 42, 74], fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 1.8 },
    head: [
      [
        'No',
        'No. Tiket',
        'Tanggal',
        'Jam 1',
        'Jam 2',
        'Kategori',
        'Supplier / Customer',
        'Plat Nomor',
        'Sopir',
        'Muatan',
        'Kosong (KG)',
        'Isi (KG)',
        'Bersih (KG)',
        'Operator',
        'Status',
      ],
    ],
    body: transactions.map((tx, idx) => [
      idx + 1,
      tx.ticketNumber,
      formatJakartaDate(tx.firstWeighAt || tx.createdAt),
      formatJakartaTime(tx.firstWeighAt).replace(' WIB', ''),
      formatJakartaTime(tx.secondWeighAt).replace(' WIB', ''),
      tx.category,
      tx.partyName,
      tx.plateNumber,
      tx.driverName,
      tx.productName,
      formatKg(tx.tareWeightKg, false),
      formatKg(tx.grossWeightKg, false),
      formatKg(tx.netWeightKg, false),
      tx.operator2Name || tx.operator1Name,
      tx.status,
    ]),
    foot: [
      [
        '',
        `TOTAL (${transactions.length} Transaksi)`,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        'REKAP SELESAI',
        formatKg(totalTare, false),
        formatKg(totalGross, false),
        formatKg(totalNet, false),
        '',
        '',
      ],
    ],
    footStyles: { fillColor: [240, 253, 244], textColor: [22, 101, 52], fontStyle: 'bold', fontSize: 7.5 },
  });

  const fileStamp = new Date().toISOString().slice(0, 10);
  doc.save(`Laporan_Timbangan_${company.shortName || 'WeighTech'}_${fileStamp}.pdf`);
}
