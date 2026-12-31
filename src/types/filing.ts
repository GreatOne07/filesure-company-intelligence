export type FilingRecord = Record<string, unknown> & {
  id?: string;
  form?: string;
  filed?: string;
  financial_year?: string | null;
  unit?: string;
};

export interface FinancialCorrection {
  filingId: string;
  label: 'Unverified analytical correction';
  status: 'unverified';
  originalUnit: string;
  originalRevenueAmount: number;
  originalProfitAmount: number;
  analyticalUnit: 'crores';
  rationale: string;
}

export interface FinancialYear {
  year: string;
  filing: FilingRecord;
  revenue: number | null;
  profit: number | null;
  sourceRevenue: number | null;
  sourceProfit: number | null;
  correction?: FinancialCorrection;
  unitLabel: string;
  margin: number | null;
}

export interface Anomaly {
  id: string;
  severity: 'high' | 'medium' | 'info';
  category: string;
  title: string;
  detail: string;
  evidence: string[];
  filingIds: string[];
}
