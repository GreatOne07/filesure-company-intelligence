# FileSure Company Intelligence

FileSure is a source-grounded workspace for reviewing a company's supplied filing records. It converts reported account values to INR, presents filing history, and highlights items that deserve verification. It is intended for chartered accountants, lawyers, business owners, and developers who need a traceable first-pass review of structured filings.

The included `data/filings.json` is fictional assignment data for Tarangini Packaging Private Limited. It is not a real company's financial record. FileSure is a review aid: its alerts and summaries are not assurance, legal advice, credit advice, or evidence of misconduct.

## What the application does

- **Overview:** filing count, latest selected revenue and reported profit, revenue history, recent filings, and review signals.
- **Financials:** INR-normalized accounts, reported profit margins, available-year revenue changes, original units, and the chosen source filing for each financial year.
- **Timeline:** filing records in filing-date order, with search, pagination, and source details.
- **Red Flags:** deterministic signals with evidence, linked filing IDs where available, and suggested follow-up checks.
- **AI Analyst:** deterministic summaries and prompts calculated from the loaded records. No external AI service or model API is used.
- **JSON import:** replaces the data in the current browser session. The bundled dataset is loaded again after a page reload.

## Project structure

```text
FileSure/
├── data/
│   └── filings.json            # Fictional assignment source data
├── src/
│   ├── pages/App.tsx           # Application shell and section UI
│   ├── styles/index.css        # Authored responsive styles
│   ├── types/filing.ts         # Filing, financial-year, and signal types
│   └── utils/
│       ├── filings.ts          # Parsing, normalization, selection, and rules
│       └── filings.test.mts    # Dataset and calculation tests
├── README.md
├── DEVELOPMENT_NOTES.md
├── package.json
├── package-lock.json
├── tsconfig*.json
└── vite.config.ts
```

The project is a client-side React + TypeScript single-page application built with Vite. This keeps local review fast and makes financial transformations pure functions that can be tested without rendering the UI. The section components currently live together in `src/pages/App.tsx`; the data rules and formatters are kept in `src/utils/filings.ts`. This is a deliberately small project and does not include a backend, database, or server-side account storage.

## Financial data processing

Records can be supplied as a top-level array or under `filings`, `data`, `results`, `items`, or `records`. Account rows are grouped by `financial_year`. If a row in a year is marked `Revised` in its note, it is selected for annual financial calculations; source rows remain available in the Timeline and the earlier/revised values are called out by a signal.

Revenue and profit are read from supported source fields and converted using each row's `unit`:

| Source unit | Conversion to INR |
| --- | ---: |
| rupees / INR | × 1 |
| lakhs | × 100,000 |
| crores | × 10,000,000 |

Missing or unrecognized units produce an unavailable normalized value (`—`); FileSure does not silently assume that an unknown unit is rupees. Original units remain visible in the Financials table. Margins are reported profit ÷ reported revenue × 100. Revenue change is current selected revenue ÷ previous available selected revenue − 1. Missing years are shown as gaps and are never filled with zero or interpolated. A comparison across a missing year is disclosed and is not annualized.

Duplicate IDs whose row contents match after date-format normalization remain visible in source history but contribute one selected account-year value. Distinct rows sharing an ID are surfaced for review. A revised filing is preferred over its earlier filing for annual trends while both remain in source history.

## Review signal rules and boundaries

Signals are deterministic triage rules, not conclusions:

- Absolute revenue change of at least 50% versus the previous available reported year creates a movement signal; at least 80% is marked high priority. The percentage may span multiple financial years and is disclosed as non-annualized when so.
- Negative reported profit creates a loss signal.
- Matching duplicate IDs, revisions, a one-year accounts coverage gap, and a repayment filing dated before a registration filing are surfaced with source evidence.
- Loan chronology compares the filing dates in this dataset. Filing dates may not be transaction dates.

A high-priority label reflects a rule threshold; it does not establish business distress, fraud, or cause. The included dataset reports a large fall in FY 2023–24 revenue and a large following rebound. The source data alone cannot explain those movements.

## Requirements and local development

Use Node.js **22.6 or newer** and npm. The test script uses Node's TypeScript type stripping.

```bash
npm ci
npm run dev
```

The dev server binds to `127.0.0.1` (default URL `http://127.0.0.1:5173/`). The Vite server is local-only by default. Use the JSON import control to load a different dataset for the current browser session.

Run the existing dataset and calculation tests:

```bash
npm test
```

Create and locally preview the production bundle:

```bash
npm run build
npm run preview
```

`npm run build` runs TypeScript project checks and then Vite. The generated static site is written to `dist/`, which is ignored by Git.

## Deployment configuration

The project contains a `vercel.json` SPA rewrite and uses Vite's `dist` output. For a Vercel project, use `npm ci` for installation, `npm run build` for the build command, and `dist` as the output directory. No environment variables or secrets are needed. Deployment has not been performed as part of this handover.

## Data limitations

The supplied JSON says the company and every figure are made up. It contains 19 records, including 10 account rows, duplicate S1081, revised FY 2021–22 filing S1171, and no account row for FY 2020–21. The account records do not provide cash flow, balance-sheet assets or liabilities, or expense line items. FileSure therefore cannot assess liquidity, balance-sheet strength, or explain profit and revenue changes. Verify review signals against the underlying filings before relying on them.

## Repository workflow

The repository is named `filesure-company-intelligence` for hosting. Clone it, run `npm ci`, then use the commands above. Keep `package-lock.json` committed so dependency resolution is reproducible. Do not commit `.env` files, credentials, `node_modules`, or `dist`.
