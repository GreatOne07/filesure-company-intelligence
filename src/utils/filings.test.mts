import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FilingRecord } from '../types/filing.ts';
import { dateLabel, detectAnomalies, extractFilings, financialYears, moneyInr, parseImportJson, pct, profitLabel, sourceAmountLabel } from './filings.ts';

const dataset = JSON.parse(readFileSync(fileURLToPath(new URL('../../data/filings.json', import.meta.url)), 'utf8')) as unknown;
const records = extractFilings(dataset);
const years = financialYears(records);
const flags = detectAnomalies(records, years);

test('extracts all source records and validates malformed shapes', () => {
  assert.equal(records.length, 19);
  assert.equal(extractFilings(dataset).length, 19);
  assert.throws(() => extractFilings({ filings: 'not an array' }), /Expected a filings array/);
});

test('normalizes ISO and DD/MM/YYYY dates to the same calendar day', () => {
  assert.equal(dateLabel('29/10/2019'), '29 Oct 2019');
  assert.equal(dateLabel('2019-10-29'), '29 Oct 2019');
});

test('normalizes mixed units and selects revised FY 2021–22 accounts', () => {
  assert.equal(years.length, 8);
  assert.deepEqual(years.map(y => [y.year, y.filing.id, y.revenue, y.profit]), [
    ['2016-17', 'S1014', 1_840_000, -310_000],
    ['2017-18', 'S1042', 9_640_000, 410_000],
    ['2018-19', 'S1081', 21_470_000, 1_820_000],
    ['2019-20', 'S1129', 19_830_000, -2_260_000],
    ['2021-22', 'S1171', 41_290_000, 2_980_000],
    ['2022-23', 'S1204', 63_800_000, 5_400_000],
    ['2023-24', 'S1239', 89_100_000, 7_700_000],
    ['2024-25', 'S1266', 112_460_000, 10_230_000],
  ]);
});

test('keeps S1239 source values intact and exposes unverified corrected analytical values', () => {
  const sourceRecord = records.find(r => r.id === 'S1239')!;
  const sourceBefore = JSON.stringify(sourceRecord);
  const corrected = years.find(y => y.year === '2023-24')!;
  assert.equal(corrected.filing, sourceRecord);
  assert.equal(corrected.sourceRevenue, 891_000);
  assert.equal(corrected.sourceProfit, 77_000);
  assert.equal(corrected.revenue, 89_100_000);
  assert.equal(corrected.profit, 7_700_000);
  assert.equal(corrected.margin?.toFixed(2), '8.64');
  assert.equal(corrected.correction?.filingId, 'S1239');
  assert.equal(corrected.correction?.label, 'Unverified analytical correction');
  assert.equal(corrected.correction?.status, 'unverified');
  assert.equal(sourceAmountLabel(corrected.correction!.originalRevenueAmount, corrected.correction!.originalUnit), '₹8.91 lakh');
  assert.equal(sourceAmountLabel(corrected.correction!.originalProfitAmount, corrected.correction!.originalUnit), '₹0.77 lakh');
  assert.equal(sourceAmountLabel(corrected.correction!.originalRevenueAmount, corrected.correction!.analyticalUnit), '₹8.91 crore');
  assert.equal(sourceAmountLabel(corrected.correction!.originalProfitAmount, corrected.correction!.analyticalUnit), '₹0.77 crore');
  assert.match(corrected.correction?.rationale ?? '', /does not verify/i);
  assert.equal(JSON.stringify(sourceRecord), sourceBefore);
  assert.equal((sourceRecord as FilingRecord).revenue, 8.91);
  assert.equal((sourceRecord as FilingRecord).profit, 0.77);
  const prior = years.find(y => y.year === '2022-23')!;
  const next = years.find(y => y.year === '2024-25')!;
  assert.ok(Math.abs((corrected.revenue! / prior.revenue! - 1) * 100 - 39.655172) < 0.001);
  assert.ok(Math.abs((next.revenue! / corrected.revenue! - 1) * 100 - 26.217733) < 0.001);
});

test('requires a valid form and filed date and preserves existing records after rejected imports', () => {
  const current = records;
  const currentBefore = JSON.stringify(current);
  const valid = parseImportJson(JSON.stringify({ company: 'New Company', note: 'Example', filings: [{ id: 'N1', form: 'Accounts', filed: '2024-10-01' }] }), current);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.records.length, 1);
    assert.equal(valid.companyName, 'New Company');
    assert.equal(valid.sourceNote, 'Example');
  }

  const expectedError = "This file doesn't contain any valid filings. Please upload a valid filings JSON file.";
  for (const text of [
    JSON.stringify({ filings: [{ id: 'NO-FORM', filed: '2024-10-01' }] }),
    JSON.stringify({ filings: [{ id: 'NO-DATE', form: 'Accounts' }] }),
    JSON.stringify({ filings: [{ id: 'BLANK-FORM', form: '  ', filed: '2024-10-01' }] }),
    JSON.stringify({ filings: [{ id: 'BAD-DATE', form: 'Accounts', filed: '2024-02-31' }] }),
    JSON.stringify({ filings: [{ id: 'NO-FIELDS' }, { form: 'Accounts' }, { filed: 'not a date' }] }),
    '{broken json',
    '{"filings":"not an array"}',
    '{"other":[]}',
  ]) {
    const failed = parseImportJson(text, current);
    assert.equal(failed.ok, false);
    assert.equal(failed.records, current, `failed import should retain existing records: ${text}`);
    if (!failed.ok) assert.equal(failed.error, expectedError);
    assert.equal(JSON.stringify(current), currentBefore);
  }
});

test('does not assume rupees for missing or unsupported units', () => {
  const uncertain = financialYears([
    { id: 'U1', form: 'Accounts', financial_year: '2023-24', revenue: 10, profit: 1 },
    { id: 'U2', form: 'Accounts', financial_year: '2024-25', unit: 'points', revenue: 12, profit: 2 },
  ]);
  assert.equal(uncertain[0].revenue, null);
  assert.equal(uncertain[0].profit, null);
  assert.equal(uncertain[0].unitLabel, 'Unit missing');
  assert.equal(uncertain[1].revenue, null);
  assert.equal(uncertain[1].profit, null);
  assert.equal(uncertain[1].unitLabel, 'points');
});

test('shows every account margin and available-year revenue change from analytical values', () => {
  const margins = [-16.847826, 4.253112, 8.477875, -11.396873, 7.217244, 8.46395, 8.642, 9.096567];
  const growth = [null, 423.913043, 122.717842, -7.638565, 108.219869, 54.516833, 39.655172, 26.217733];
  years.forEach((year, i) => {
    assert.ok(Math.abs((year.margin ?? 0) - margins[i]) < 0.001, `margin mismatch for ${year.year}`);
    const prior = years[i - 1];
    const actualGrowth = i && prior?.revenue ? (year.revenue! / prior.revenue - 1) * 100 : null;
    if (growth[i] === null) assert.equal(actualGrowth, null);
    else assert.ok(Math.abs((actualGrowth ?? 0) - growth[i]!) < 0.001, `growth mismatch for ${year.year}`);
  });
});

test('calculates margin and renders INR values', () => {
  assert.equal(years.find(y => y.year === '2016-17')?.margin?.toFixed(2), '-16.85');
  assert.equal(moneyInr(112_460_000, true), '₹11.25 Cr');
  assert.equal(pct(9.099, 1), '9.1%');
  assert.equal(profitLabel(-310_000, true), 'loss of ₹3.1 L');
  assert.equal(profitLabel(410_000, true), '₹4.1 L');
});

test('detects duplicate, revision, losses, revenue movements, coverage gap, and loan chronology', () => {
  assert.equal(flags.length, 11);
  assert(flags.some(f => f.id === 'duplicate-S1081'));
  assert(flags.some(f => f.id === 'revision-S1171'));
  assert(flags.some(f => f.id === 'loss-2016-17'));
  assert(flags.some(f => f.id === 'loss-2019-20'));
  assert(!flags.some(f => f.id === 'revenue-2023-24'));
  assert(!flags.some(f => f.id === 'revenue-2024-25'));
  const unit = flags.find(f => f.id === 'unit-S1239');
  assert.equal(unit?.category, 'Data quality and filing');
  assert.match(unit?.evidence[0] ?? '', /₹8\.91 lakh/);
  assert.match(unit?.evidence[0] ?? '', /₹0\.77 lakh/);
  assert.match(unit?.evidence[1] ?? '', /₹0\.77 crore/);
  assert.match(unit?.evidence[1] ?? '', /₹8\.91 crore/);
  assert.equal(flags.find(f => f.id === 'revenue-2017-18')?.severity, 'info');
  assert.equal(flags.find(f => f.id === 'loss-2016-17')?.category, 'Business performance');
  assert(flags.some(f => f.id === 'gap-2020'));
  assert(flags.find(f => f.id === 'loan-order')?.evidence[2].includes('204 days'));
});
