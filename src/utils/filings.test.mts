import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dateLabel, detectAnomalies, extractFilings, financialYears, moneyInr, pct } from './filings.ts';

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
    ['2023-24', 'S1239', 891_000, 77_000],
    ['2024-25', 'S1266', 112_460_000, 10_230_000],
  ]);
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

test('shows every account margin and available-year revenue change from normalized source values', () => {
  const margins = [-16.847826, 4.253112, 8.477875, -11.396873, 7.217244, 8.46395, 8.642, 9.096567];
  const growth = [null, 423.913043, 122.717842, -7.638565, 108.219869, 54.516833, -98.603448, 12521.773288];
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
});

test('detects duplicate, revision, losses, revenue movements, coverage gap, and loan chronology', () => {
  assert.equal(flags.length, 12);
  assert(flags.some(f => f.id === 'duplicate-S1081'));
  assert(flags.some(f => f.id === 'revision-S1171'));
  assert(flags.some(f => f.id === 'loss-2016-17'));
  assert(flags.some(f => f.id === 'loss-2019-20'));
  assert(flags.some(f => f.id === 'revenue-2023-24'));
  assert(flags.some(f => f.id === 'revenue-2024-25'));
  assert(flags.some(f => f.id === 'gap-2020'));
  assert(flags.find(f => f.id === 'loan-order')?.evidence[2].includes('204 days'));
});
