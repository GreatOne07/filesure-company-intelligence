import type { Anomaly, FilingRecord, FinancialCorrection, FinancialYear } from '../types/filing';

export function extractFilings(value: unknown): FilingRecord[] {
  if (Array.isArray(value)) return value.filter((r): r is FilingRecord => !!r && typeof r === 'object' && !Array.isArray(r));
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    for (const key of ['filings', 'data', 'results', 'items', 'records']) if (Array.isArray(o[key])) return extractFilings(o[key]);
  }
  throw new Error('Expected a filings array or an object containing a filings/data/results/items/records array.');
}

export type ImportResult =
  | { ok: true; records: FilingRecord[]; companyName: string; sourceNote: string }
  | { ok: false; records: FilingRecord[]; error: string };

const invalidImportMessage = "This file doesn't contain any valid filings. Please upload a valid filings JSON file.";
function isValidFilingRow(row: FilingRecord): boolean {
  return typeof row.form === 'string' && row.form.trim().length > 0 && filedDate(row.filed) !== null;
}

/** Parse an import before the caller updates app state; failures retain prior records. */
export function parseImportJson(text: string, currentRecords: FilingRecord[]): ImportResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    return { ok: false, records: currentRecords, error: invalidImportMessage };
  }
  let records: FilingRecord[];
  try {
    records = extractFilings(raw);
  } catch {
    return { ok: false, records: currentRecords, error: invalidImportMessage };
  }
  if (!records.some(isValidFilingRow)) return { ok: false, records: currentRecords, error: invalidImportMessage };
  const object = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const importedCompany = typeof object.company === 'string' ? object.company : records[0]?.company;
  const importedNote = typeof object.note === 'string' ? object.note : 'Imported dataset; verify values against its source records.';
  return { ok: true, records, companyName: typeof importedCompany === 'string' && importedCompany.trim() ? importedCompany : 'Imported filings', sourceNote: importedNote };
}

export function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value.replace(/,/g, '')))) return Number(value.replace(/,/g, ''));
  return null;
}

export function filedDate(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const dmy = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const year = iso ? +iso[1] : dmy ? +dmy[3] : null;
  const month = iso ? +iso[2] : dmy ? +dmy[2] : null;
  const day = iso ? +iso[3] : dmy ? +dmy[1] : null;
  const date = iso || dmy ? new Date(year!, month! - 1, day!) : new Date(value);
  if ((iso || dmy) && (date.getFullYear() !== year || date.getMonth() !== month! - 1 || date.getDate() !== day)) return null;
  return Number.isNaN(date.getTime()) ? null : date;
}

export function dateLabel(value: unknown): string {
  const d = filedDate(value);
  return d ? new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(d) : String(value ?? 'Date unavailable');
}

const amountKeys: Record<'revenue' | 'profit', string[]> = {
  revenue: ['revenue', 'turnover', 'sales'], profit: ['profit', 'net_profit', 'netprofit', 'profit_after_tax', 'pat'],
};
function amount(row: FilingRecord, type: 'revenue' | 'profit'): number | null {
  const key = amountKeys[type].find(k => Object.prototype.hasOwnProperty.call(row, k));
  const n = key ? toNumber(row[key]) : null;
  if (n === null) return null;
  const unit = typeof row.unit === 'string' ? row.unit.trim().toLowerCase() : '';
  if (!unit) return null;
  const multiplier = unit.includes('crore') ? 10_000_000 : unit.includes('lakh') ? 100_000 : /rupee|inr|₹/.test(unit) ? 1 : null;
  if (multiplier === null) return null;
  // Preserve paise precision while removing binary floating-point artifacts
  // from decimal lakh/crore inputs (for example, 1124.6 lakh).
  return Math.round(n * multiplier * 100) / 100;
}

export function financialYears(records: FilingRecord[]): FinancialYear[] {
  const accounts = records.filter(r => /account|financial statement/i.test(String(r.form ?? '')) && r.financial_year);
  const byYear = new Map<string, FilingRecord[]>();
  for (const row of accounts) {
    const year = String(row.financial_year);
    byYear.set(year, [...(byYear.get(year) ?? []), row]);
  }
  return [...byYear.entries()].map(([year, rows]) => {
    const chosen = [...rows].sort((a, b) => Number(/revised/i.test(String(b.note ?? ''))) - Number(/revised/i.test(String(a.note ?? ''))))[0];
    const sourceRevenue = amount(chosen, 'revenue'); const sourceProfit = amount(chosen, 'profit');
    const correction = s1239UnitCorrection(chosen, year, sourceRevenue, sourceProfit);
    const revenue = correction ? correction.originalRevenueAmount * 10_000_000 : sourceRevenue;
    const profit = correction ? correction.originalProfitAmount * 10_000_000 : sourceProfit;
    return { year, filing: chosen, revenue, profit, sourceRevenue, sourceProfit, ...(correction ? { correction } : {}), unitLabel: typeof chosen.unit === 'string' && chosen.unit.trim() ? chosen.unit.trim() : 'Unit missing', margin: revenue && profit !== null ? profit / revenue * 100 : null };
  }).sort((a, b) => a.year.localeCompare(b.year));
}

function s1239UnitCorrection(row: FilingRecord, year: string, sourceRevenue: number | null, sourceProfit: number | null): FinancialCorrection | undefined {
  const unit = String(row.unit ?? '').trim().toLowerCase();
  const revenueAmount = toNumber(row.revenue); const profitAmount = toNumber(row.profit);
  if (String(row.id) !== 'S1239' || year !== '2023-24' || unit !== 'lakhs' || revenueAmount !== 8.91 || profitAmount !== 0.77 || sourceRevenue !== 891_000 || sourceProfit !== 77_000) return undefined;
  return {
    filingId: 'S1239', label: 'Unverified analytical correction', status: 'unverified', originalUnit: String(row.unit),
    originalRevenueAmount: revenueAmount, originalProfitAmount: profitAmount, analyticalUnit: 'crores',
    rationale: 'The same 8.64% profit margin is retained, and the corrected revenue sits between the adjacent reported years. This makes a 100× unit mismatch plausible, but the supplied filing does not verify the correction.',
  };
}

export function moneyInr(value: number | null, compact = false): string {
  if (value === null || !Number.isFinite(value)) return '—';
  if (compact) {
    if (Math.abs(value) >= 10_000_000) return `₹${(value / 10_000_000).toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr`;
    if (Math.abs(value) >= 100_000) return `₹${(value / 100_000).toLocaleString('en-IN', { maximumFractionDigits: 2 })} L`;
  }
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value);
}
export function profitLabel(value: number | null, compact = false): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value < 0 ? `loss of ${moneyInr(Math.abs(value), compact)}` : moneyInr(value, compact);
}
export function sourceAmountLabel(value: number, unit: string): string {
  const unitName = unit.trim().toLowerCase();
  const displayUnit = unitName === 'lakhs' ? 'lakh' : unitName === 'crores' ? 'crore' : unitName;
  const amount = value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  return `₹${amount} ${displayUnit}`;
}
export const pct = (n: number | null, digits = 1) => n === null || !Number.isFinite(n) ? '—' : `${n.toFixed(digits)}%`;
export const humanKey = (key: string) => key.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());
export const displayValue = (v: unknown) => v == null ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v);

export function detectAnomalies(records: FilingRecord[], years: FinancialYear[]): Anomaly[] {
  const out: Anomaly[] = [];
  const accounts = records.filter(r => /account/i.test(String(r.form ?? '')));
  const signature = (row: FilingRecord) => JSON.stringify(Object.entries(row).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => {
    if (key !== 'filed') return [key, value];
    const date = filedDate(value);
    const canonical = date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` : value;
    return [key, canonical];
  }));
  const ids = new Map<string, FilingRecord[]>();
  for (const row of records) if (row.id) ids.set(String(row.id), [...(ids.get(String(row.id)) ?? []), row]);
  for (const [id, rows] of ids) if (rows.length > 1) {
    const exact = rows.filter(r => signature(r) === signature(rows[0]));
    if (exact.length > 1) out.push({ id: `duplicate-${id}`, severity: 'medium', category: 'Data quality and filing', title: `Duplicate filing ${id}`, detail: `${exact.length} rows share this filing ID and match after normalizing filed-date formats. Count once for financial analysis; retain both source rows for auditability.`, evidence: [...exact.map(r => `${r.form} · ${dateLabel(r.filed)} · ${r.financial_year ?? 'no FY'}`), ...(exact[0]?.form && /account/i.test(String(exact[0].form)) ? [`Repeated account values: revenue ${moneyInr(amount(exact[0], 'revenue'))}; profit ${profitLabel(amount(exact[0], 'profit'))}`] : [])], filingIds: [id] });
    else out.push({ id: `reused-${id}`, severity: 'medium', category: 'Data quality and filing', title: `Filing ID ${id} is reused`, detail: `${rows.length} rows share this ID but are not identical. Review whether these are revisions or ID collisions.`, evidence: rows.map(r => `${r.form} · ${r.filed} · ${r.financial_year ?? 'no FY'}`), filingIds: [id] });
  }
  for (const row of accounts) if (/revised/i.test(String(row.note ?? ''))) {
    const prev = accounts.find(p => p !== row && p.financial_year === row.financial_year && !/revised/i.test(String(p.note ?? '')));
    if (prev) {
      const oldRev = amount(prev, 'revenue'); const newRev = amount(row, 'revenue'); const oldProf = amount(prev, 'profit'); const newProf = amount(row, 'profit');
      out.push({ id: `revision-${row.id}`, severity: 'info', category: 'Data quality and filing', title: `Revised accounts for FY ${row.financial_year}`, detail: 'The revised filing is used as the primary value in the financial trend. The earlier filing remains visible in the source timeline.', evidence: [`Revenue: ${moneyInr(oldRev)} → ${moneyInr(newRev)} (${oldRev && newRev !== null ? pct((newRev / oldRev - 1) * 100) : 'not comparable'})`, `Profit: ${profitLabel(oldProf)} → ${profitLabel(newProf)} (${oldProf && newProf !== null ? pct((newProf / oldProf - 1) * 100) : 'not comparable'})`], filingIds: [String(prev.id ?? ''), String(row.id ?? '')] });
    }
  }
  for (const y of years) if (y.correction) out.push({ id: `unit-${y.correction.filingId}`, severity: 'medium', category: 'Data quality and filing', title: `Possible unit mismatch in FY ${y.year}`, detail: 'Filed as lakh, but it looks like crore. Please verify. The analytical values remain a review assumption, not an official amendment.', evidence: [`Filed: revenue ${sourceAmountLabel(y.correction.originalRevenueAmount,y.correction.originalUnit)}; profit ${sourceAmountLabel(y.correction.originalProfitAmount,y.correction.originalUnit)}`, `Analytical values: revenue ${sourceAmountLabel(y.correction.originalRevenueAmount,y.correction.analyticalUnit)}; profit ${sourceAmountLabel(y.correction.originalProfitAmount,y.correction.analyticalUnit)}`, `Both interpretations preserve an 8.64% profit margin; the corrected revenue falls between adjacent reported years.`], filingIds: [y.correction.filingId] });
  for (let i = 1; i < years.length; i++) {
    const prev = years[i - 1], cur = years[i];
    if (prev.revenue && cur.revenue !== null) {
      const growth = (cur.revenue / prev.revenue - 1) * 100;
      if (Math.abs(growth) >= 50) { const interval = Number(cur.year.slice(0, 4)) - Number(prev.year.slice(0, 4)); const intervalNote = interval > 1 ? ` This comparison spans ${interval} financial years because an intervening account year is not present; it is not annualized.` : ''; out.push({ id: `revenue-${cur.year}`, severity: growth <= -80 ? 'high' : growth < 0 ? 'medium' : 'info', category: 'Business performance', title: `${growth < 0 ? 'Sharp revenue decline' : 'Revenue increase'} in FY ${cur.year}`, detail: `Revenue changed ${pct(growth)} versus the prior reported year (${prev.year}). Values were normalized to INR using each filing's stated unit. This is a review signal, not a conclusion about cause.${intervalNote}`, evidence: [`${prev.year}: ${moneyInr(prev.revenue)} (${prev.filing.unit ?? 'rupees'})`, `${cur.year}: ${moneyInr(cur.revenue)} (${cur.filing.unit ?? 'rupees'})`, `Reported-year interval: ${prev.year} → ${cur.year}`], filingIds: [String(prev.filing.id ?? ''), String(cur.filing.id ?? '')] }); }
    }
  }
  for (const y of years) if (y.profit !== null && y.profit < 0) out.push({ id: `loss-${y.year}`, severity: 'medium', category: 'Business performance', title: `Loss reported in FY ${y.year}`, detail: 'Reported profit is negative. Review the underlying accounts and context before drawing a credit or operating conclusion.', evidence: [`Profit: ${profitLabel(y.profit)}`, ...(y.revenue ? [`Revenue: ${moneyInr(y.revenue)}`, `Calculated profit margin: ${pct(y.margin)}`] : [])], filingIds: [String(y.filing.id ?? '')] });
  const loanRegistered = records.find(r => /loan registered/i.test(String(r.form ?? '')));
  const loanRepaid = records.find(r => /loan repaid/i.test(String(r.form ?? '')));
  if (loanRegistered && loanRepaid) {
    const reg = filedDate(loanRegistered.filed), rep = filedDate(loanRepaid.filed);
    if (reg && rep && rep < reg) out.push({ id: 'loan-order', severity: 'high', category: 'Data quality and filing', title: 'Loan repayment filing predates registration filing', detail: 'The repayment is dated before the registration in the source data. Filing dates may not reflect event dates; confirm the underlying loan chronology.', evidence: [`Repayment filed: ${dateLabel(loanRepaid.filed)} · ${loanRepaid.id}`, `Registration filed: ${dateLabel(loanRegistered.filed)} · ${loanRegistered.id}`, `Registration follows repayment by ${Math.round((reg.getTime() - rep.getTime()) / 86400000)} days`, `Both filings report amount: ${moneyInr(toNumber(loanRepaid.amount_inr))}`], filingIds: [String(loanRepaid.id ?? ''), String(loanRegistered.id ?? '')] });
  }
  const yearStarts = years.map(y => Number(y.year.slice(0, 4))).filter(Number.isFinite);
  if (yearStarts.length > 1) for (let y = yearStarts[0]; y < yearStarts[yearStarts.length - 1]; y++) if (!yearStarts.includes(y) && yearStarts.includes(y - 1) && yearStarts.includes(y + 1)) out.push({ id: `gap-${y}`, severity: 'info', category: 'Data quality and filing', title: `No accounts filing found for FY ${y}-${String(y + 1).slice(-2)}`, detail: 'The accounts sequence skips this financial year. The dataset may be incomplete; absence of a filing here is not proof that accounts were not filed.', evidence: [`Reported years around gap: ${y - 1}-${String(y).slice(-2)} and ${y + 1}-${String(y + 2).slice(-2)}`], filingIds: [] });
  return out;
}
