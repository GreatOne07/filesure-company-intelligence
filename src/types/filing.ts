export type FilingRecord = Record<string, unknown> & {
  id?: string;
  form?: string;
  filed?: string;
  financial_year?: string | null;
  unit?: string;
};

export interface FinancialYear {
  year: string;
  filing: FilingRecord;
  revenue: number | null;
  profit: number | null;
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
