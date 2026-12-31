# Development notes

## Dataset review

Source file: `data/filings.json`. It contains a note stating that the company and every figure are made up, company `Tarangini Packaging Private Limited`, and 19 filing records. These are synthetic example data, not verified real-world company information.

The source has 10 account rows and 8 distinct financial years. Duplicate `S1081` account rows appear twice for FY 2018–19. Their filed dates use different formats (`29/10/2019` and `2019-10-29`) but normalize to the same date; the other fields match. FY 2021–22 has an original accounts row `S1166` and revised row `S1171`; trends use the revised row while the timeline retains both.

## Normalized accounts (INR)

| Financial year | Selected source | Revenue | Profit | Reported profit margin |
|---|---|---:|---:|---:|
| 2016–17 | S1014 | ₹18.40 lakh | −₹3.10 lakh | −16.85% |
| 2017–18 | S1042 | ₹96.40 lakh | ₹4.10 lakh | 4.25% |
| 2018–19 | S1081 | ₹2.147 crore | ₹18.20 lakh | 8.48% |
| 2019–20 | S1129 | ₹1.983 crore | −₹22.60 lakh | −11.40% |
| 2021–22 | S1171 (revised) | ₹4.129 crore | ₹29.80 lakh | 7.22% |
| 2022–23 | S1204 | ₹6.38 crore | ₹54.00 lakh | 8.46% |
| 2023–24 | S1239 | ₹8.91 lakh | ₹77,000 | 8.64% |
| 2024–25 | S1266 | ₹11.246 crore | ₹1.023 crore | 9.10% |

Margins use the reported profit divided by reported revenue after unit conversion. Figures are rounded for display; source values are retained unchanged. Missing or unsupported units leave normalized revenue and profit unavailable rather than assuming rupees.

## Review signals in this dataset

- **Revenue movements:** revenue goes from ₹18.40 lakh to ₹96.40 lakh (+424%) in FY 2017–18, then to ₹2.147 crore (+123%) in FY 2018–19, and from ₹1.983 crore in FY 2019–20 to ₹4.129 crore in FY 2021–22 (+108% across the reported-year gap). It then rises 54.5% in FY 2022–23. Revenue falls 98.6% from ₹6.38 crore in FY 2022–23 to ₹8.91 lakh in FY 2023–24, then rises to ₹11.246 crore in FY 2024–25 (about +12,522% year over year). The very large dip and rebound merit checking against source accounts; the data alone does not establish a cause.
- **Losses:** FY 2016–17 reports a ₹3.10 lakh loss (−16.85% margin); FY 2019–20 reports a ₹22.60 lakh loss (−11.40% margin).
- **Duplicate:** S1081 appears twice with identical FY 2018–19 account values. The app retains both source records but uses one year in financial calculations.
- **Revision:** FY 2021–22 S1171 is marked “Revised”. Revenue changes from ₹4.029 crore to ₹4.129 crore (+2.48%); profit changes from ₹31.50 lakh to ₹29.80 lakh (−5.40%). The revised row is selected in the trend.
- **Loan chronology:** S1190 repayment (`₹1.20 crore`, filed 2019-06-30) is dated 204 days before S1102 registration (`₹1.20 crore`, filed 2020-01-20). Filing dates may differ from transaction/event dates; confirm against the underlying documents.
- **Coverage:** no accounts row is present for FY 2020–21 between FY 2019–20 and FY 2021–22. This may indicate incomplete source coverage; it does not prove a filing was missed.
- **Units:** account values use rupees, lakhs, and crores. The application normalizes each row before comparisons and displays the original unit.
- **Date formats:** the source mixes ISO dates and `DD/MM/YYYY`; both are parsed for display and sorting.

## Architecture

- `src/pages/App.tsx`: section navigation, dataset import and import status, dashboard, record detail, chronological timeline, review signal presentation and rule-based analyst. The current UI remains in one page module; calculation and detection rules are separated into `src/utils/filings.ts`.
- `src/utils/filings.ts`: record extraction, date parsing, unit normalization, year selection, formatting and anomaly rules.
- `src/types/filing.ts`: source record, normalized year and anomaly types.
- `src/styles/index.css`: responsive dashboard, cards, tables, chart and mobile layout.
- `data/filings.json`: source dataset bundled into the Vite app.

## Anomaly rule boundaries

- Revenue movement alerts trigger at absolute change ≥50%; movement ≥80% is marked high. Comparisons use the previous available reported year; skipped-year intervals are explicitly disclosed and not annualized. Missing and unsupported units produce unavailable normalized values rather than a rupee assumption.
- Negative reported profit creates a loss signal.
- Duplicate IDs are reported when complete row values match after normalizing filed-date formats; other reused IDs are called out for review.
- A revised filing is surfaced when the same year has a non-revised counterpart.
- Loan chronology signal compares filed dates for the first matching registration and repayment rows.
- A one-year accounts gap is shown only when reported years exist on both sides.

These rules are heuristic review aids. They do not establish fraud, solvency, or cause. The source dataset's own note says its company and figures are made up.

## macOS build and verification

Host inspected: macOS 26.7.5 (build 25G450), x86_64. The standard Rollup native module had no `com.apple.quarantine` attribute; it only had `com.apple.provenance`. The installed x64 Mach-O module was unsigned, and macOS rejected it with “no cdhash.” No macOS security attribute or system protection was changed.

The lockfile's native package URL and SHA-512 integrity matched the official npm registry metadata for `@rollup/rollup-darwin-x64@4.71.1`. Rollup's official `@rollup/wasm-node` 4.71.1 package is its Node API/CLI distribution with a WASM implementation and no native code. The package manifest uses that same-version package as the `rollup` npm alias so Vite resolves it in place of the blocked native implementation. See the [Rollup architecture notes](https://github.com/rollup/rollup/blob/master/ARCHITECTURE.md) and [migration guide](https://github.com/rollup/rollup/blob/master/docs/migration/index.md).

Verification: `npm test` passes all 7 dataset tests, including missing/unsupported-unit behavior. `npm run build` passes TypeScript and Vite production bundling (1,581 modules). The documented Vite dev command binds to loopback at `http://127.0.0.1:5173/`; browser inspection confirmed all five sections, chronological filing order, Timeline search for S1190, Red Flags evidence and investigation suggestions, and the Analyst narrative and follow-up response. Desktop, tablet (768 px), and mobile (390 px) layouts were inspected; document width remained within the viewport, with chart and account table scrolling contained on mobile. No production deployment was performed.

## Final product audit fixes

- Overview calls out the FY 2024–25 12,521.8% comparison base (FY 2023–24 revenue ₹8.91 lakh) and shows FY 2020–21 as an explicit no-filing chart slot.
- Timeline is ordered by filing date and preserves source order for matching dates; duplicate S1081 remains visible twice in the source history but is counted once in account-year calculations.
- Each review signal now includes a suggested investigation. Revenue movement alerts disclose when a comparison spans multiple financial years and is not annualized; severity is described as a triage threshold, not a finding of business risk or misconduct.
- The analyst opening narrative is calculated from loaded records and states data limits. Dataset company, source note, and source filename labels update after import; prior chat answers clear on successful import. Import shows a loading state and allows the same file to be selected again after an error.
- A chart overflow into the Overview review snapshot was corrected. Mobile chart and table overflow stay within their scroll containers.
