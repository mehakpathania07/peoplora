import { jsPDF } from 'jspdf';
import type { MonthlyReportResponse, ReportCategory } from '../types/monthlyReport.ts';
import { computeBrandAccentPalette, hexToRgb } from './brandAccent.ts';

function formatMoney(amount: number | null, currency: string): string {
  if (amount === null || !Number.isFinite(amount)) return 'No data';
  const formatted = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(amount);
  return `${currency || 'INR'} ${formatted}`;
}

function formatPct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'No data';
  return `${value.toFixed(1)}%`;
}

function formatDateShort(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

const REPORT_TITLES: Record<ReportCategory, string> = {
  overview: 'Monthly HR & Analytics Report',
  attendance: 'Monthly Attendance Report',
  leave: 'Monthly Leave Report',
  employees: 'Monthly Employee Report',
  salary: 'Monthly Salary Summary',
};

export function generateMonthlyReportPdf(
  report: MonthlyReportResponse,
  category: ReportCategory = 'overview'
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const bottomLimit = pageHeight - 16;

  const palette = computeBrandAccentPalette(report.company.brand_color);
  const accentRgb = hexToRgb(palette.hex);
  const accentOnRgb = hexToRgb(palette.onAccent);
  const deepRgb = { r: 41, g: 16, b: 31 }; // #29101F
  const inkRgb = { r: 16, g: 11, b: 19 }; // #100B13
  const mutedRgb = { r: 110, g: 96, b: 104 };
  const ivoryRgb = { r: 246, g: 241, b: 243 };
  const borderRgb = { r: 222, g: 213, b: 218 };

  const reportTitle = REPORT_TITLES[category] || REPORT_TITLES.overview;
  const generatedLabel = formatDateShort(report.generated_at);
  let y = 0;

  const drawHeader = (isContinuation = false) => {
    const headerHeight = isContinuation ? 18 : 34;
    doc.setFillColor(inkRgb.r, inkRgb.g, inkRgb.b);
    doc.rect(0, 0, pageWidth, headerHeight, 'F');

    doc.setFillColor(accentRgb.r, accentRgb.g, accentRgb.b);
    doc.rect(0, headerHeight, pageWidth, isContinuation ? 1.0 : 1.8, 'F');

    if (isContinuation) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(255, 255, 255);
      doc.text(`${report.company.name} — ${reportTitle}`, margin, 11.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(242, 201, 216);
      doc.text(report.period.label, pageWidth - margin, 11.5, { align: 'right' });
      y = 26;
      return;
    }

    // Vector company monogram emblem
    const logoSize = 14;
    doc.setFillColor(accentRgb.r, accentRgb.g, accentRgb.b);
    doc.roundedRect(margin, 10, logoSize, logoSize, 2.5, 2.5, 'F');
    const initial = (report.company.name.trim()[0] || 'P').toUpperCase();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(accentOnRgb.r, accentOnRgb.g, accentOnRgb.b);
    doc.text(initial, margin + logoSize / 2, 19.5, { align: 'center' });

    const textX = margin + logoSize + 4.5;
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(report.company.name, textX, 16);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(242, 201, 216);
    doc.text('PEOPLORA  ·  People. Purpose. Progress.', textX, 22.5);

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(reportTitle, pageWidth - margin, 15.5, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(242, 201, 216);
    doc.text(`${report.period.label}  ·  Generated ${generatedLabel}`, pageWidth - margin, 22.5, {
      align: 'right',
    });

    y = 44;
  };

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      doc.addPage();
      drawHeader(true);
    }
  };

  const drawSectionHeading = (title: string, subtitle?: string) => {
    ensureSpace(16);
    doc.setFillColor(accentRgb.r, accentRgb.g, accentRgb.b);
    doc.rect(margin, y, 2.2, 5.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(inkRgb.r, inkRgb.g, inkRgb.b);
    doc.text(title, margin + 4.5, y + 4.5);
    y += 7;
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(mutedRgb.r, mutedRgb.g, mutedRgb.b);
      doc.text(subtitle, margin + 4.5, y + 1.5);
      y += 4.5;
    } else {
      y += 1.5;
    }
    doc.setDrawColor(borderRgb.r, borderRgb.g, borderRgb.b);
    doc.line(margin, y, pageWidth - margin, y);
    y += 5;
  };

  const drawTable = (
    headers: string[],
    colWidths: number[],
    rows: string[][],
    alignments: Array<'left' | 'right'> = [],
    hasTotalsRow = false
  ) => {
    const rowHeight = 7;
    const drawHeaderRow = () => {
      doc.setFillColor(deepRgb.r, deepRgb.g, deepRgb.b);
      doc.rect(margin, y, contentWidth, rowHeight + 1, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);
      let x = margin;
      headers.forEach((h, i) => {
        const align = alignments[i] || 'left';
        const tx = align === 'right' ? x + colWidths[i] - 2 : x + 2;
        doc.text(h, tx, y + 5, { align });
        x += colWidths[i];
      });
      y += rowHeight + 1;
    };

    ensureSpace(rowHeight * 2 + 4);
    drawHeaderRow();

    rows.forEach((cells, rIdx) => {
      if (y + rowHeight > bottomLimit) {
        doc.addPage();
        drawHeader(true);
        drawHeaderRow();
      }
      const isTotal = hasTotalsRow && rIdx === rows.length - 1;
      if (isTotal) {
        doc.setFillColor(238, 229, 234);
        doc.rect(margin, y, contentWidth, rowHeight + 0.5, 'F');
        doc.setDrawColor(deepRgb.r, deepRgb.g, deepRgb.b);
        doc.line(margin, y, pageWidth - margin, y);
      } else if (rIdx % 2 === 1) {
        doc.setFillColor(ivoryRgb.r, ivoryRgb.g, ivoryRgb.b);
        doc.rect(margin, y, contentWidth, rowHeight, 'F');
      }
      doc.setDrawColor(borderRgb.r, borderRgb.g, borderRgb.b);
      doc.line(margin, y + rowHeight, pageWidth - margin, y + rowHeight);

      doc.setFont('helvetica', isTotal ? 'bold' : 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(inkRgb.r, inkRgb.g, inkRgb.b);
      let x = margin;
      cells.forEach((rawVal, i) => {
        const align = alignments[i] || 'left';
        const maxChars = Math.max(6, Math.floor(colWidths[i] * 0.65));
        const val = rawVal.length > maxChars ? `${rawVal.slice(0, maxChars - 1)}…` : rawVal;
        const tx = align === 'right' ? x + colWidths[i] - 2 : x + 2;
        doc.text(val, tx, y + 4.7, { align });
        x += colWidths[i];
      });
      y += rowHeight;
    });
    y += 6;
  };

  const drawVerticalBarChart = (
    title: string,
    items: Array<{ label: string; value: number; display?: string }>,
    maxOverride?: number
  ) => {
    if (items.length === 0) return;
    const chartHeight = 42;
    ensureSpace(chartHeight + 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(deepRgb.r, deepRgb.g, deepRgb.b);
    doc.text(title, margin, y + 3);
    y += 6;

    const plotHeight = 28;
    const baselineY = y + plotHeight;
    const maxVal = maxOverride ?? Math.max(...items.map((it) => it.value), 1);

    doc.setDrawColor(borderRgb.r, borderRgb.g, borderRgb.b);
    doc.line(margin, baselineY, margin + contentWidth, baselineY);
    doc.setDrawColor(240, 234, 237);
    doc.line(margin, y + plotHeight / 2, margin + contentWidth, y + plotHeight / 2);

    const slotW = contentWidth / items.length;
    const barW = Math.min(18, slotW * 0.56);

    items.forEach((item, idx) => {
      const h = Math.max(0.5, (Math.max(0, item.value) / maxVal) * (plotHeight - 4));
      const bx = margin + idx * slotW + (slotW - barW) / 2;
      const by = baselineY - h;

      doc.setFillColor(accentRgb.r, accentRgb.g, accentRgb.b);
      doc.rect(bx, by, barW, h, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(inkRgb.r, inkRgb.g, inkRgb.b);
      const valText = item.display ?? String(item.value);
      doc.text(valText, bx + barW / 2, by - 1.2, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(mutedRgb.r, mutedRgb.g, mutedRgb.b);
      const shortLabel = item.label.length > 12 ? `${item.label.slice(0, 11)}…` : item.label;
      doc.text(shortLabel, bx + barW / 2, baselineY + 3.8, { align: 'center' });
    });

    y = baselineY + 9;
  };

  // Start Page 1
  drawHeader(false);

  // Executive Summary Box
  const summaryLines = doc.splitTextToSize(report.executive_summary, contentWidth - 8);
  const summaryH = Math.max(14, summaryLines.length * 4.2 + 8);
  ensureSpace(summaryH + 6);
  doc.setFillColor(ivoryRgb.r, ivoryRgb.g, ivoryRgb.b);
  doc.setDrawColor(borderRgb.r, borderRgb.g, borderRgb.b);
  doc.roundedRect(margin, y, contentWidth, summaryH, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(deepRgb.r, deepRgb.g, deepRgb.b);
  doc.text('Executive Summary', margin + 4, y + 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(inkRgb.r, inkRgb.g, inkRgb.b);
  doc.text(summaryLines, margin + 4, y + 9.5);
  y += summaryH + 7;

  // KPI Summary Cards Row
  const kpis: Array<{ label: string; value: string; sub: string }> = [
    {
      label: 'Active Employees',
      value: String(report.overview.total_employees),
      sub:
        report.overview.comparisons.employees_delta !== null
          ? `${report.overview.comparisons.employees_delta >= 0 ? '+' : ''}${report.overview.comparisons.employees_delta} vs prev mo.`
          : `${report.overview.new_employees} new joiner(s)`,
    },
    {
      label: 'Avg. Attendance',
      value: formatPct(report.overview.average_attendance_pct),
      sub:
        report.overview.comparisons.attendance_pct_delta !== null
          ? `${report.overview.comparisons.attendance_pct_delta >= 0 ? '+' : ''}${report.overview.comparisons.attendance_pct_delta} pp vs prev`
          : `${report.period.total_working_days} working days`,
    },
    {
      label: 'Leave Requests',
      value: String(report.overview.total_leave_requests),
      sub: `${report.overview.approved_leave_days} approved days`,
    },
    {
      label: 'New Joiners',
      value: String(report.overview.new_employees),
      sub: `${report.employees.employees_left_count} left (status)`,
    },
  ];
  if (report.permissions.can_view_salary && report.salary) {
    kpis.push({
      label: 'Net Payroll',
      value: formatMoney(report.overview.total_net_payroll, report.company.currency),
      sub: report.salary.has_data
        ? `Status: ${report.salary.payroll_status.toUpperCase()}`
        : 'No records',
    });
  }

  ensureSpace(22);
  const gap = 3;
  const cardW = (contentWidth - gap * (kpis.length - 1)) / kpis.length;
  kpis.forEach((kpi, idx) => {
    const cx = margin + idx * (cardW + gap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(borderRgb.r, borderRgb.g, borderRgb.b);
    doc.roundedRect(cx, y, cardW, 18, 1.5, 1.5, 'FD');
    doc.setFillColor(accentRgb.r, accentRgb.g, accentRgb.b);
    doc.rect(cx, y, cardW, 1.2, 'F');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(mutedRgb.r, mutedRgb.g, mutedRgb.b);
    doc.text(kpi.label, cx + 2.5, y + 5.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(kpi.value.length > 10 ? 8.5 : 10.5);
    doc.setTextColor(inkRgb.r, inkRgb.g, inkRgb.b);
    doc.text(kpi.value, cx + 2.5, y + 11.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(mutedRgb.r, mutedRgb.g, mutedRgb.b);
    doc.text(kpi.sub, cx + 2.5, y + 15.5);
  });
  y += 24;

  const includeAll = category === 'overview';

  // Attendance Section
  if (includeAll || category === 'attendance') {
    drawSectionHeading(
      'Attendance Report',
      `${report.period.total_working_days} configured working day(s) · ${report.period.holidays_count} holiday(s) in period`
    );
    if (!report.attendance.has_data) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(mutedRgb.r, mutedRgb.g, mutedRgb.b);
      doc.text('No attendance records were logged during this month.', margin, y + 3);
      y += 10;
    } else {
      drawVerticalBarChart(
        'Department-wise Attendance Rate (%)',
        report.attendance.departments
          .filter((d) => d.attendance_pct !== null)
          .slice(0, 8)
          .map((d) => ({
            label: d.department_name,
            value: d.attendance_pct ?? 0,
            display: `${(d.attendance_pct ?? 0).toFixed(0)}%`,
          })),
        100
      );
      drawTable(
        ['Department', 'Emp.', 'Present', 'Late', 'Half', 'Absent', 'Leave', 'Rate'],
        [48, 16, 20, 16, 16, 20, 20, 26],
        [
          ...report.attendance.departments.map((d) => [
            d.department_name,
            String(d.employee_count),
            String(d.present_days),
            String(d.late_arrivals),
            String(d.half_days),
            String(d.absent_days),
            String(d.on_leave_days),
            formatPct(d.attendance_pct),
          ]),
          [
            'TOTAL',
            String(report.attendance.departments.reduce((s, d) => s + d.employee_count, 0)),
            String(report.attendance.present_days),
            String(report.attendance.late_arrivals),
            String(report.attendance.half_days),
            String(report.attendance.absent_days),
            String(report.attendance.on_leave_days),
            formatPct(report.attendance.attendance_pct),
          ],
        ],
        ['left', 'right', 'right', 'right', 'right', 'right', 'right', 'right'],
        true
      );

      if (report.attendance.employees.length > 0) {
        drawTable(
          ['Employee', 'ID', 'Department', 'Exp.', 'Present', 'Late', 'Absent', 'Rate'],
          [42, 20, 34, 16, 18, 14, 16, 22],
          report.attendance.employees.slice(0, 60).map((e) => [
            e.full_name,
            e.employee_code,
            e.department_name,
            String(e.expected_working_days),
            String(e.present_days),
            String(e.late_arrivals),
            String(e.absent_days),
            formatPct(e.attendance_pct),
          ]),
          ['left', 'left', 'left', 'right', 'right', 'right', 'right', 'right'],
          false
        );
      }
    }
  }

  // Leave Section
  if (includeAll || category === 'leave') {
    drawSectionHeading(
      'Leave Report',
      `${report.leave.approved_requests} approved · ${report.leave.pending_requests} pending · ${report.leave.rejected_requests} rejected`
    );
    drawVerticalBarChart(
      '6-Month Leave Request Trend',
      report.leave.monthly_trend.map((t) => ({
        label: t.label,
        value: t.total_requests,
      }))
    );
    if (!report.leave.has_data) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(mutedRgb.r, mutedRgb.g, mutedRgb.b);
      doc.text('No leave requests overlapped this month.', margin, y + 3);
      y += 10;
    } else {
      drawTable(
        ['Leave Type', 'Code', 'Requests', 'Approved', 'Pending', 'Rejected', 'Appr. Days'],
        [50, 18, 22, 22, 22, 22, 26],
        [
          ...report.leave.by_type.map((t) => [
            t.leave_type_name,
            t.leave_type_code,
            String(t.total_requests),
            String(t.approved_requests),
            String(t.pending_requests),
            String(t.rejected_requests),
            String(t.approved_days_in_month),
          ]),
          [
            'TOTAL',
            '—',
            String(report.leave.total_requests),
            String(report.leave.approved_requests),
            String(report.leave.pending_requests),
            String(report.leave.rejected_requests),
            String(report.leave.approved_days_in_month),
          ],
        ],
        ['left', 'left', 'right', 'right', 'right', 'right', 'right'],
        true
      );
      if (report.leave.by_department.length > 0) {
        drawTable(
          ['Department', 'Requests', 'Approved', 'Pending', 'Rejected', 'Approved Days'],
          [62, 24, 24, 24, 24, 24],
          report.leave.by_department.map((d) => [
            d.department_name,
            String(d.total_requests),
            String(d.approved_requests),
            String(d.pending_requests),
            String(d.rejected_requests),
            String(d.approved_days_in_month),
          ]),
          ['left', 'right', 'right', 'right', 'right', 'right'],
          false
        );
      }
    }
  }

  // Employee Section
  if (includeAll || category === 'employees') {
    drawSectionHeading(
      'Employee Report',
      `${report.employees.total_active_employees} active · ${report.employees.new_joiners_count} new joiner(s) · ${report.employees.employees_left_count} exited`
    );
    if (!report.employees.has_data) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(mutedRgb.r, mutedRgb.g, mutedRgb.b);
      doc.text('No employee records found for this period.', margin, y + 3);
      y += 10;
    } else {
      drawVerticalBarChart(
        'Active Headcount by Department',
        report.employees.by_department.slice(0, 8).map((d) => ({
          label: d.department_name,
          value: d.count,
        }))
      );
      drawTable(
        ['Department', 'Active Headcount', 'Share (%)'],
        [102, 40, 40],
        [
          ...report.employees.by_department.map((d) => [
            d.department_name,
            String(d.count),
            `${d.share_pct.toFixed(1)}%`,
          ]),
          ['TOTAL', String(report.employees.total_active_employees), '100.0%'],
        ],
        ['left', 'right', 'right'],
        true
      );
      drawTable(
        ['Employment Type', 'Active Count', 'Share (%)'],
        [102, 40, 40],
        report.employees.by_employment_type.map((t) => [
          t.label,
          String(t.count),
          `${t.share_pct.toFixed(1)}%`,
        ]),
        ['left', 'right', 'right'],
        false
      );
    }
  }

  // Salary Summary Section (strictly authorized only)
  if ((includeAll || category === 'salary') && report.permissions.can_view_salary && report.salary) {
    drawSectionHeading(
      'Salary Summary',
      `Status: ${report.salary.payroll_status.toUpperCase()} · ${report.salary.records_count} record(s)`
    );
    if (!report.salary.has_data) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(mutedRgb.r, mutedRgb.g, mutedRgb.b);
      doc.text('No valid salary records exist for this month.', margin, y + 3);
      y += 10;
    } else {
      drawVerticalBarChart(
        `6-Month Net Payroll Comparison (${report.company.currency})`,
        report.salary.monthly_comparison
          .filter((p) => p.total_net !== null)
          .map((p) => ({
            label: p.label,
            value: p.total_net ?? 0,
            display: `${Math.round((p.total_net ?? 0) / 1000)}k`,
          }))
      );
      drawTable(
        ['Department', 'Records', 'Gross Payroll', 'Deductions', 'Net Payroll'],
        [62, 22, 34, 30, 34],
        [
          ...report.salary.by_department.map((d) => [
            d.department_name,
            String(d.employee_count),
            formatMoney(d.gross_salary, report.company.currency),
            formatMoney(d.deductions, report.company.currency),
            formatMoney(d.net_salary, report.company.currency),
          ]),
          [
            'TOTAL',
            String(report.salary.records_count),
            formatMoney(report.salary.total_gross, report.company.currency),
            formatMoney(report.salary.total_deductions, report.company.currency),
            formatMoney(report.salary.total_net, report.company.currency),
          ],
        ],
        ['left', 'right', 'right', 'right', 'right'],
        true
      );
    }
  }

  // Footer with Page X of Y on every page
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(borderRgb.r, borderRgb.g, borderRgb.b);
    doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(mutedRgb.r, mutedRgb.g, mutedRgb.b);
    doc.text(
      `PEOPLORA · Confidential HR Report (${report.company.name}) · ${report.period.label}`,
      margin,
      pageHeight - 7.5
    );
    doc.text(`Page ${p} of ${pageCount}`, pageWidth - margin, pageHeight - 7.5, {
      align: 'right',
    });
  }

  const safeCompany = report.company.name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'Company';
  const filename = `PEOPLORA_${category}_${safeCompany}_${report.period.year}_${String(report.period.month).padStart(2, '0')}.pdf`;
  doc.save(filename);
}
