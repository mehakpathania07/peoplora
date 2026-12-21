import ExcelJS from 'exceljs';
import type { MonthlyReportResponse } from '../../src/types/monthlyReport.ts';
import { computeBrandAccentPalette } from '../../src/lib/brandAccent.ts';
import { sanitizeSpreadsheetCell } from './monthlyReport.ts';

function toArgb(hex: string): string {
  const clean = hex.replace('#', '').toUpperCase();
  return `FF${/^[0-9A-F]{6}$/.test(clean) ? clean : '29101F'}`;
}

function styleHeaderRow(row: ExcelJS.Row, bgHex: string, fgHex: string): void {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: toArgb(fgHex) }, size: 10, name: 'Calibri' };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: toArgb(bgHex) },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FFD6CBD0' } },
    };
  });
}

function styleTotalsRow(row: ExcelJS.Row): void {
  row.height = 22;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FF100B13' }, size: 10, name: 'Calibri' };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF6F1F3' },
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF29101F' } },
      bottom: { style: 'double', color: { argb: 'FF29101F' } },
    };
  });
}

function addTitleBlock(
  sheet: ExcelJS.Worksheet,
  report: MonthlyReportResponse,
  sheetTitle: string,
  colCount: number,
  accentHex: string
): number {
  const endCol = Math.max(2, colCount);
  sheet.mergeCells(1, 1, 1, endCol);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = sanitizeSpreadsheetCell(`${report.company.name} — ${sheetTitle}`);
  titleCell.font = { bold: true, size: 15, color: { argb: 'FF100B13' }, name: 'Calibri' };
  titleCell.alignment = { vertical: 'middle' };
  sheet.getRow(1).height = 28;

  sheet.mergeCells(2, 1, 2, endCol);
  const metaCell = sheet.getCell(2, 1);
  metaCell.value = sanitizeSpreadsheetCell(
    `PEOPLORA Monthly Report · ${report.period.label} · Generated ${report.generated_at.slice(0, 10)}`
  );
  metaCell.font = { italic: true, size: 9.5, color: { argb: 'FF6B5862' }, name: 'Calibri' };
  metaCell.border = {
    bottom: { style: 'medium', color: { argb: toArgb(accentHex) } },
  };
  sheet.getRow(2).height = 20;

  return 4;
}

function applyColumnWidths(sheet: ExcelJS.Worksheet, widths: number[]): void {
  widths.forEach((w, idx) => {
    sheet.getColumn(idx + 1).width = w;
  });
}

export async function buildMonthlyReportExcelBuffer(
  report: MonthlyReportResponse
): Promise<Buffer> {
  const palette = computeBrandAccentPalette(report.company.brand_color);
  const headerBg = palette.hex;
  const headerFg = palette.onAccent;
  const currencyFmt = `"${report.company.currency || 'INR'}" #,##0.00`;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'PEOPLORA';
  workbook.created = new Date(report.generated_at);
  workbook.title = `${report.company.name} Monthly Report — ${report.period.label}`;

  // 1. Monthly Overview sheet
  const overviewSheet = workbook.addWorksheet('Monthly Overview', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });
  let r = addTitleBlock(overviewSheet, report, 'Monthly Overview', 4, headerBg);
  applyColumnWidths(overviewSheet, [32, 22, 22, 26]);

  overviewSheet.mergeCells(r, 1, r, 4);
  const summaryCell = overviewSheet.getCell(r, 1);
  summaryCell.value = sanitizeSpreadsheetCell(report.executive_summary);
  summaryCell.alignment = { wrapText: true, vertical: 'top' };
  summaryCell.font = { size: 10, color: { argb: 'FF29101F' } };
  summaryCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF6F1F3' } };
  overviewSheet.getRow(r).height = 52;
  r += 2;

  const ovHeader = overviewSheet.getRow(r);
  ovHeader.values = ['Metric', report.period.label, `vs ${report.period.prev_label}`, 'Notes'];
  styleHeaderRow(ovHeader, headerBg, headerFg);
  r += 1;

  const overviewRows: Array<[string, string | number, string | number, string]> = [
    [
      'Total Active Employees',
      report.overview.total_employees,
      report.overview.comparisons.employees_delta ?? 'No prior baseline',
      `${report.overview.new_employees} new joiner(s)`,
    ],
    [
      'Average Attendance (%)',
      report.overview.average_attendance_pct !== null
        ? report.overview.average_attendance_pct
        : 'No data',
      report.overview.comparisons.attendance_pct_delta !== null
        ? `${report.overview.comparisons.attendance_pct_delta > 0 ? '+' : ''}${report.overview.comparisons.attendance_pct_delta} pp`
        : 'No prior data',
      `${report.period.total_working_days} configured working day(s)`,
    ],
    [
      'Total Leave Requests',
      report.overview.total_leave_requests,
      report.overview.comparisons.leave_requests_delta !== null
        ? report.overview.comparisons.leave_requests_delta
        : 'No prior data',
      `${report.overview.approved_leave_days} approved leave day(s)`,
    ],
    [
      'New Employees',
      report.overview.new_employees,
      report.overview.comparisons.new_employees_delta !== null
        ? report.overview.comparisons.new_employees_delta
        : '—',
      `${report.employees.employees_left_count} exited (status-based)`,
    ],
  ];

  if (report.permissions.can_view_salary && report.salary) {
    overviewRows.push([
      `Net Payroll (${report.company.currency})`,
      report.overview.total_net_payroll !== null ? report.overview.total_net_payroll : 'No data',
      report.overview.comparisons.payroll_net_pct_delta !== null
        ? `${report.overview.comparisons.payroll_net_pct_delta > 0 ? '+' : ''}${report.overview.comparisons.payroll_net_pct_delta}%`
        : 'No prior data',
      `Status: ${report.salary.payroll_status.toUpperCase()}`,
    ]);
  }

  for (const rowVals of overviewRows) {
    const row = overviewSheet.getRow(r);
    row.values = rowVals.map((v) => (typeof v === 'number' ? v : sanitizeSpreadsheetCell(v)));
    row.height = 20;
    if (rowVals[0].startsWith('Net Payroll') && typeof rowVals[1] === 'number') {
      row.getCell(2).numFmt = currencyFmt;
    }
    if (rowVals[0].includes('(%)') && typeof rowVals[1] === 'number') {
      row.getCell(2).numFmt = '0.0"%"';
    }
    r += 1;
  }

  r += 1;
  const holHeader = overviewSheet.getRow(r);
  holHeader.values = ['Holiday Date', 'Holiday Name', 'Type', 'Excluded From Working Days'];
  styleHeaderRow(holHeader, '29101F', 'FFFFFF');
  r += 1;
  if (report.period.holidays.length === 0) {
    const emptyHol = overviewSheet.getRow(r);
    emptyHol.values = ['—', 'No company holidays configured for this month', '—', '—'];
  } else {
    for (const h of report.period.holidays) {
      const hr = overviewSheet.getRow(r);
      hr.values = [
        h.holiday_date,
        sanitizeSpreadsheetCell(h.name),
        h.holiday_type,
        h.counts_as_non_working ? 'Yes' : 'No (optional)',
      ];
      r += 1;
    }
  }

  // 2. Attendance sheet
  const attSheet = workbook.addWorksheet('Attendance', {
    views: [{ state: 'frozen', ySplit: 5 }],
  });
  let ar = addTitleBlock(attSheet, report, 'Attendance Report', 10, headerBg);
  applyColumnWidths(attSheet, [26, 13, 13, 11, 11, 10, 10, 11, 11, 14]);

  const attDeptHeader = attSheet.getRow(ar);
  attDeptHeader.values = [
    'Department',
    'Employees',
    'Expected Days',
    'Present',
    'On Time',
    'Late',
    'Half Day',
    'Absent',
    'On Leave',
    'Attendance %',
  ];
  styleHeaderRow(attDeptHeader, headerBg, headerFg);
  const attDeptStart = ar;
  ar += 1;

  if (report.attendance.departments.length === 0) {
    attSheet.getRow(ar).values = ['No attendance records found for this period.'];
    ar += 1;
  } else {
    for (const d of report.attendance.departments) {
      const dr = attSheet.getRow(ar);
      dr.values = [
        sanitizeSpreadsheetCell(d.department_name),
        d.employee_count,
        d.expected_working_days,
        d.present_days,
        d.on_time_days,
        d.late_arrivals,
        d.half_days,
        d.absent_days,
        d.on_leave_days,
        d.attendance_pct !== null ? d.attendance_pct : 'No data',
      ];
      if (d.attendance_pct !== null) dr.getCell(10).numFmt = '0.0"%"';
      ar += 1;
    }
    const attTotal = attSheet.getRow(ar);
    attTotal.values = [
      'TOTAL',
      report.attendance.departments.reduce((s, d) => s + d.employee_count, 0),
      report.attendance.departments.reduce((s, d) => s + d.expected_working_days, 0),
      report.attendance.present_days,
      report.attendance.on_time_days,
      report.attendance.late_arrivals,
      report.attendance.half_days,
      report.attendance.absent_days,
      report.attendance.on_leave_days,
      report.attendance.attendance_pct !== null ? report.attendance.attendance_pct : 'No data',
    ];
    if (report.attendance.attendance_pct !== null) attTotal.getCell(10).numFmt = '0.0"%"';
    styleTotalsRow(attTotal);
    ar += 2;
  }

  const attEmpHeader = attSheet.getRow(ar);
  attEmpHeader.values = [
    'Employee Name',
    'Employee ID',
    'Department',
    'Expected Days',
    'Present',
    'Late',
    'Half Day',
    'Absent',
    'On Leave',
    'Attendance %',
  ];
  styleHeaderRow(attEmpHeader, '29101F', 'FFFFFF');
  const attEmpStart = ar;
  ar += 1;

  for (const e of report.attendance.employees) {
    const er = attSheet.getRow(ar);
    er.values = [
      sanitizeSpreadsheetCell(e.full_name),
      sanitizeSpreadsheetCell(e.employee_code),
      sanitizeSpreadsheetCell(e.department_name),
      e.expected_working_days,
      e.present_days,
      e.late_arrivals,
      e.half_days,
      e.absent_days,
      e.on_leave_days,
      e.attendance_pct !== null ? e.attendance_pct : 'No data',
    ];
    if (e.attendance_pct !== null) er.getCell(10).numFmt = '0.0"%"';
    ar += 1;
  }
  attSheet.autoFilter = {
    from: { row: attEmpStart > attDeptStart ? attEmpStart : attDeptStart, column: 1 },
    to: { row: Math.max(attEmpStart, ar - 1), column: 10 },
  };

  // 3. Leave sheet
  const leaveSheet = workbook.addWorksheet('Leave', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  let lr = addTitleBlock(leaveSheet, report, 'Leave Report', 7, headerBg);
  applyColumnWidths(leaveSheet, [26, 12, 12, 12, 12, 14, 18]);

  const ltHeader = leaveSheet.getRow(lr);
  ltHeader.values = [
    'Leave Type',
    'Code',
    'Total Req.',
    'Approved',
    'Rejected',
    'Pending',
    'Approved Days (Month)',
  ];
  styleHeaderRow(ltHeader, headerBg, headerFg);
  const ltStart = lr;
  lr += 1;

  if (report.leave.by_type.length === 0) {
    leaveSheet.getRow(lr).values = ['No leave requests overlapped this month.'];
    lr += 2;
  } else {
    for (const t of report.leave.by_type) {
      const tr = leaveSheet.getRow(lr);
      tr.values = [
        sanitizeSpreadsheetCell(t.leave_type_name),
        sanitizeSpreadsheetCell(t.leave_type_code),
        t.total_requests,
        t.approved_requests,
        t.rejected_requests,
        t.pending_requests,
        t.approved_days_in_month,
      ];
      lr += 1;
    }
    const ltTot = leaveSheet.getRow(lr);
    ltTot.values = [
      'TOTAL',
      '—',
      report.leave.total_requests,
      report.leave.approved_requests,
      report.leave.rejected_requests,
      report.leave.pending_requests,
      report.leave.approved_days_in_month,
    ];
    styleTotalsRow(ltTot);
    lr += 2;
  }

  const ldHeader = leaveSheet.getRow(lr);
  ldHeader.values = [
    'Department',
    'Total Req.',
    'Approved',
    'Rejected',
    'Pending',
    'Approved Days',
    'Month',
  ];
  styleHeaderRow(ldHeader, '29101F', 'FFFFFF');
  lr += 1;
  for (const d of report.leave.by_department) {
    const dr = leaveSheet.getRow(lr);
    dr.values = [
      sanitizeSpreadsheetCell(d.department_name),
      d.total_requests,
      d.approved_requests,
      d.rejected_requests,
      d.pending_requests,
      d.approved_days_in_month,
      report.period.label,
    ];
    lr += 1;
  }
  lr += 1;

  const trendHeader = leaveSheet.getRow(lr);
  trendHeader.values = [
    '6-Month Leave Trend',
    'Total Req.',
    'Approved',
    'Rejected',
    'Pending',
    'Approved Days',
    'Period',
  ];
  styleHeaderRow(trendHeader, headerBg, headerFg);
  lr += 1;
  for (const p of report.leave.monthly_trend) {
    const pr = leaveSheet.getRow(lr);
    pr.values = [
      p.label,
      p.total_requests,
      p.approved_requests,
      p.rejected_requests,
      p.pending_requests,
      p.approved_days,
      `${p.year}-${String(p.month).padStart(2, '0')}`,
    ];
    lr += 1;
  }
  leaveSheet.autoFilter = {
    from: { row: ltStart, column: 1 },
    to: { row: Math.max(ltStart, ltStart + report.leave.by_type.length), column: 7 },
  };

  // 4. Employees sheet (no email/phone/address/emergency contact PII)
  const empSheet = workbook.addWorksheet('Employees', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  let er = addTitleBlock(empSheet, report, 'Employee Report', 7, headerBg);
  applyColumnWidths(empSheet, [14, 26, 22, 16, 12, 14, 14]);

  const edHeader = empSheet.getRow(er);
  edHeader.values = ['Department', 'Active Headcount', 'Share %', 'Employment Type', 'Count', 'Share %', 'Note'];
  styleHeaderRow(edHeader, headerBg, headerFg);
  er += 1;
  const maxBreakdown = Math.max(
    report.employees.by_department.length,
    report.employees.by_employment_type.length,
    1
  );
  for (let i = 0; i < maxBreakdown; i += 1) {
    const d = report.employees.by_department[i];
    const t = report.employees.by_employment_type[i];
    const row = empSheet.getRow(er);
    row.values = [
      d ? sanitizeSpreadsheetCell(d.department_name) : '',
      d ? d.count : '',
      d ? d.share_pct : '',
      t ? sanitizeSpreadsheetCell(t.label) : '',
      t ? t.count : '',
      t ? t.share_pct : '',
      i === 0 ? `${report.employees.new_joiners_count} new joiner(s), ${report.employees.employees_left_count} left` : '',
    ];
    if (d) row.getCell(3).numFmt = '0.0"%"';
    if (t) row.getCell(6).numFmt = '0.0"%"';
    er += 1;
  }
  er += 1;

  const rosterHeader = empSheet.getRow(er);
  rosterHeader.values = [
    'Employee ID',
    'Full Name',
    'Department',
    'Employment Type',
    'Status',
    'Joining Date',
    'Month Event',
  ];
  styleHeaderRow(rosterHeader, '29101F', 'FFFFFF');
  const rosterStart = er;
  er += 1;
  for (const emp of report.employees.roster) {
    const row = empSheet.getRow(er);
    row.values = [
      sanitizeSpreadsheetCell(emp.employee_code),
      sanitizeSpreadsheetCell(emp.full_name),
      sanitizeSpreadsheetCell(emp.department_name),
      emp.employment_type.replace('_', ' '),
      emp.employment_status,
      emp.joining_date,
      emp.event === 'new_joiner' ? 'New Joiner' : emp.event === 'left' ? 'Exited' : 'Active',
    ];
    er += 1;
  }
  empSheet.autoFilter = {
    from: { row: rosterStart, column: 1 },
    to: { row: Math.max(rosterStart, er - 1), column: 7 },
  };

  // 5. Salary Summary sheet (ONLY when authorized)
  if (report.permissions.can_view_salary && report.salary) {
    const salSheet = workbook.addWorksheet('Salary Summary', {
      views: [{ state: 'frozen', ySplit: 4 }],
    });
    let sr = addTitleBlock(salSheet, report, 'Salary Summary', 7, headerBg);
    applyColumnWidths(salSheet, [26, 13, 16, 16, 16, 16, 18]);

    const sHeader = salSheet.getRow(sr);
    sHeader.values = ['Department', 'Records', 'Basic', 'HRA', 'Allowances', 'Deductions', 'Net Payroll'];
    styleHeaderRow(sHeader, headerBg, headerFg);
    const salStart = sr;
    sr += 1;

    if (!report.salary.has_data) {
      salSheet.getRow(sr).values = ['No valid salary records found for this period.'];
      sr += 2;
    } else {
      for (const d of report.salary.by_department) {
        const row = salSheet.getRow(sr);
        row.values = [
          sanitizeSpreadsheetCell(d.department_name),
          d.employee_count,
          d.basic_salary,
          d.hra,
          d.other_allowances,
          d.deductions,
          d.net_salary,
        ];
        for (const c of [3, 4, 5, 6, 7]) row.getCell(c).numFmt = currencyFmt;
        sr += 1;
      }
      const sTot = salSheet.getRow(sr);
      sTot.values = [
        'TOTAL',
        report.salary.records_count,
        report.salary.total_basic ?? 0,
        report.salary.total_hra ?? 0,
        report.salary.total_other_allowances ?? 0,
        report.salary.total_deductions ?? 0,
        report.salary.total_net ?? 0,
      ];
      for (const c of [3, 4, 5, 6, 7]) sTot.getCell(c).numFmt = currencyFmt;
      styleTotalsRow(sTot);
      sr += 2;
    }

    const cmpHeader = salSheet.getRow(sr);
    cmpHeader.values = ['Month', 'Records', 'Gross Payroll', 'Net Payroll', 'Status', '', ''];
    styleHeaderRow(cmpHeader, '29101F', 'FFFFFF');
    sr += 1;
    for (const p of report.salary.monthly_comparison) {
      const row = salSheet.getRow(sr);
      row.values = [
        p.label,
        p.records_count,
        p.total_gross !== null ? p.total_gross : 'No data',
        p.total_net !== null ? p.total_net : 'No data',
        p.payroll_status.toUpperCase(),
        '',
        '',
      ];
      if (p.total_gross !== null) row.getCell(3).numFmt = currencyFmt;
      if (p.total_net !== null) row.getCell(4).numFmt = currencyFmt;
      sr += 1;
    }

    salSheet.autoFilter = {
      from: { row: salStart, column: 1 },
      to: { row: Math.max(salStart, salStart + report.salary.by_department.length), column: 7 },
    };
  }

  const arrBuf = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrBuf);
}
