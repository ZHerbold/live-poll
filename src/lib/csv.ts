// A CSV file a spreadsheet opens cleanly: every cell quoted, and a byte-order mark so accents and emoji survive Excel.
// Cells starting with = + - @ get a leading ' so a student's nickname can't run as a spreadsheet formula.
export function toCsv(rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) => {
    let s = v === null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  return '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
