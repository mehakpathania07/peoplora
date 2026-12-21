import { jsPDF } from 'jspdf';
import type { Company, SalaryRecord } from '../types/index.ts';
import { formatDate, formatMonthYear } from './utils.ts';
import { hexToRgb } from './brandAccent.ts';

function formatPlainInr(amount: number): string {
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
  return `INR ${formatted}`;
}

export function generateSalarySlipPdf(record: SalaryRecord, company: Company): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  const periodLabel = formatMonthYear(record.pay_month, record.pay_year);

  // Header band
  doc.setFillColor(16, 11, 19); // Midnight Ink #100B13
  doc.rect(0, 0, pageWidth, 34, 'F');

  const accentRgb = hexToRgb(company.brand_color);
  doc.setFillColor(accentRgb.r, accentRgb.g, accentRgb.b); // Company brand accent strip
  doc.rect(0, 34, pageWidth, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(company.name, margin, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(242, 201, 216); // Blush Mist
  doc.text(`${company.email}  ·  ${company.country}`, margin, 23);
  doc.text('Issued via PEOPLORA  ·  People. Purpose. Progress.', margin, 28);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('SALARY SLIP', pageWidth - margin, 16, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(242, 201, 216);
  doc.text(periodLabel, pageWidth - margin, 23, { align: 'right' });

  // Employee details section
  let y = 48;
  doc.setTextColor(16, 11, 19);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Employee Summary', margin, y);
  y += 4;
  doc.setDrawColor(220, 212, 216);
  doc.line(margin, y, pageWidth - margin, y);
  y += 8;

  const colLeftX = margin;
  const colRightX = margin + contentWidth / 2 + 6;
  const detailRows: Array<[string, string, string, string]> = [
    ['Employee Name', record.employee_name || '—', 'Employee ID', record.employee_code || '—'],
    ['Department', record.department_name || '—', 'Designation', record.designation_title || '—'],
    ['Joining Date', formatDate(record.joining_date), 'Payment Status', record.payment_status.toUpperCase()],
    ['Pay Period', periodLabel, 'Payment Date', formatDate(record.payment_date)],
  ];

  for (const [lLabel, lVal, rLabel, rVal] of detailRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(110, 96, 104);
    doc.text(lLabel, colLeftX, y);
    doc.text(rLabel, colRightX, y);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(16, 11, 19);
    doc.text(lVal, colLeftX + 34, y);
    doc.text(rVal, colRightX + 34, y);
    y += 7.5;
  }

  // Earnings & Deductions table
  y += 8;
  const halfWidth = contentWidth / 2;

  doc.setFillColor(246, 241, 243); // Soft Ivory
  doc.rect(margin, y, contentWidth, 9, 'F');
  doc.setDrawColor(220, 212, 216);
  doc.rect(margin, y, contentWidth, 9, 'S');
  doc.line(margin + halfWidth, y, margin + halfWidth, y + 9);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(41, 16, 31);
  doc.text('Earnings', margin + 4, y + 6);
  doc.text('Amount', margin + halfWidth - 4, y + 6, { align: 'right' });
  doc.text('Deductions', margin + halfWidth + 4, y + 6);
  doc.text('Amount', pageWidth - margin - 4, y + 6, { align: 'right' });
  y += 9;

  const rows: Array<[string, string, string, string]> = [
    ['Basic Salary', formatPlainInr(record.basic_salary), 'Total Deductions', formatPlainInr(record.deductions)],
    ['House Rent Allowance (HRA)', formatPlainInr(record.hra), '', ''],
    ['Other Allowances', formatPlainInr(record.other_allowances), '', ''],
  ];

  for (const [eLabel, eAmt, dLabel, dAmt] of rows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(16, 11, 19);
    doc.rect(margin, y, contentWidth, 9, 'S');
    doc.line(margin + halfWidth, y, margin + halfWidth, y + 9);
    doc.text(eLabel, margin + 4, y + 6);
    doc.text(eAmt, margin + halfWidth - 4, y + 6, { align: 'right' });
    if (dLabel) doc.text(dLabel, margin + halfWidth + 4, y + 6);
    if (dAmt) doc.text(dAmt, pageWidth - margin - 4, y + 6, { align: 'right' });
    y += 9;
  }

  // Gross & Total Deductions summary row
  doc.setFillColor(246, 241, 243);
  doc.rect(margin, y, contentWidth, 10, 'F');
  doc.rect(margin, y, contentWidth, 10, 'S');
  doc.line(margin + halfWidth, y, margin + halfWidth, y + 10);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(16, 11, 19);
  doc.text('Gross Salary', margin + 4, y + 6.5);
  doc.text(formatPlainInr(record.gross_salary), margin + halfWidth - 4, y + 6.5, { align: 'right' });
  doc.text('Total Deductions', margin + halfWidth + 4, y + 6.5);
  doc.text(formatPlainInr(record.deductions), pageWidth - margin - 4, y + 6.5, { align: 'right' });
  y += 18;

  // Net Salary highlight block
  doc.setFillColor(41, 16, 31); // Deep Burgundy
  doc.rect(margin, y, contentWidth, 18, 'F');
  doc.setTextColor(242, 201, 216);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('Net Payable Salary', margin + 6, y + 7);
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(formatPlainInr(record.net_salary), pageWidth - margin - 6, y + 12, { align: 'right' });
  y += 28;

  if (record.remarks) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(41, 16, 31);
    doc.text('Remarks', margin, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(90, 78, 86);
    const lines = doc.splitTextToSize(record.remarks, contentWidth);
    doc.text(lines, margin, y);
  }

  // Footer
  doc.setDrawColor(220, 212, 216);
  doc.line(margin, 274, pageWidth - margin, 274);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(120, 108, 114);
  doc.text(
    'This is a computer-generated salary slip issued by your employer using PEOPLORA.',
    pageWidth / 2,
    280,
    { align: 'center' }
  );

  const safeCode = (record.employee_code || 'EMP').replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `PEOPLORA_SalarySlip_${safeCode}_${record.pay_year}_${String(record.pay_month).padStart(2, '0')}.pdf`;
  doc.save(filename);
}
