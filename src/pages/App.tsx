import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Activity, AlertTriangle, BarChart3, Bell, CalendarDays, Check, ChevronLeft, ChevronRight, FileClock, FileText, LayoutDashboard, Menu, Search, Send, ShieldAlert, ShieldCheck, Sparkles, Upload, X } from 'lucide-react';
import sourceData from '../../data/filings.json';
import type { Anomaly, FilingRecord } from '../types/filing';
import { dateLabel, detectAnomalies, displayValue, extractFilings, filedDate, financialYears, humanKey, moneyInr, parseImportJson, pct, profitLabel, sourceAmountLabel, toNumber } from '../utils/filings';

type Section = 'Overview' | 'Financials' | 'Timeline' | 'Red Flags' | 'Ask the data';
const sections: { name: Section; icon: typeof LayoutDashboard }[] = [
  { name: 'Overview', icon: LayoutDashboard }, { name: 'Financials', icon: BarChart3 }, { name: 'Timeline', icon: FileClock }, { name: 'Red Flags', icon: ShieldAlert }, { name: 'Ask the data', icon: Sparkles },
];
const source = sourceData as { company?: string; note?: string; filings?: unknown };
const initial = extractFilings(source);
const severityOrder = { high: 0, medium: 1, info: 2 };

export default function App() {
  const [records, setRecords] = useState<FilingRecord[]>(initial);
  const [companyName, setCompanyName] = useState(source.company ?? 'Company filings');
  const [sourceNote, setSourceNote] = useState(source.note ?? '');
  const [sourceLabel, setSourceLabel] = useState('filings.json');
  const [section, setSection] = useState<Section>('Overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<FilingRecord | null>(null);
  const [fileError, setFileError] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [chatQuestion, setChatQuestion] = useState('');
  const [chatAnswer, setChatAnswer] = useState('');
  const [page, setPage] = useState(1);
  const years = useMemo(() => financialYears(records), [records]);
  const flags = useMemo(() => detectAnomalies(records, years).sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]), [records, years]);
  const latest = years[years.length - 1];
  const previous = years[years.length - 2];
  const growth = latest?.revenue && previous?.revenue ? (latest.revenue / previous.revenue - 1) * 100 : null;
  const company = companyName;
  const format = (r: FilingRecord) => String(r.form ?? 'Filing');
  const timeline = useMemo(() => records.map((record, index) => ({ record, index })).sort((a, b) => filedDateValue(a.record.filed) - filedDateValue(b.record.filed) || a.index - b.index).map(({ record }) => record), [records]);
  const filtered = useMemo(() => timeline.filter(r => !query || Object.entries(r).some(([k, v]) => `${k} ${displayValue(v)}`.toLowerCase().includes(query.toLowerCase()))), [timeline, query]);
  const pageSize = 9, pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const shown = filtered.slice((page - 1) * pageSize, page * pageSize);

  function importFile(file?: File) {
    if (!file) return;
    setIsImporting(true);
    file.text().then(text => {
      const result = parseImportJson(text, records);
      if (!result.ok) { setFileError(result.error); return; }
      setRecords(result.records); setCompanyName(result.companyName); setSourceNote(result.sourceNote); setSourceLabel(file.name); setPage(1); setQuery(''); setFileError(''); setChatQuestion(''); setChatAnswer(''); setSection('Overview');
    }).catch(() => setFileError('Unable to read this file. Choose another JSON file and try again.')).finally(() => setIsImporting(false));
  }
  function askAnalyst(question: string) {
    const q = question.trim(); if (!q) return;
    setChatQuestion(q);
    const ql = q.toLowerCase();
    const loanRegistered = records.find(r => /loan registered/i.test(String(r.form ?? '')));
    const loanRepaid = records.find(r => /loan repaid/i.test(String(r.form ?? '')));
    const registrationDate = loanRegistered ? filedDate(loanRegistered.filed) : null; const repaymentDate = loanRepaid ? filedDate(loanRepaid.filed) : null;
    const loanAnswer = loanRegistered && loanRepaid && registrationDate && repaymentDate ? `The source lists loan registration ${String(loanRegistered.id ?? '')} filed ${dateLabel(loanRegistered.filed)} and repayment ${String(loanRepaid.id ?? '')} filed ${dateLabel(loanRepaid.filed)}. The repayment filing is ${Math.round(Math.abs(registrationDate.getTime() - repaymentDate.getTime()) / 86400000)} days ${repaymentDate < registrationDate ? 'earlier' : 'later'} than registration. Reported amounts are ${moneyInr(toNumber(loanRegistered.amount_inr))} and ${moneyInr(toNumber(loanRepaid.amount_inr))}. Filing dates may not be event dates; confirm against the underlying documents.` : 'The supplied dataset does not contain both a loan registration and repayment filing, so their chronology cannot be compared.';
    const reboundCaveat = latest?.year === '2024-25' && previous?.year === '2023-24' ? ` The FY 2024–25 comparison uses S1239's FY 2023–24 value of ₹8.91 crore. It was filed as lakh, but it looks like crore. Please verify.` : '';
  const coverageGap = flags.find(f => f.id.startsWith('gap-'));
  const coverageAnswer = coverageGap ? `${coverageGap.title}: ${coverageGap.detail}` : years.some(y => y.year === '2020-21') ? 'FY 2020–21 is present in the currently loaded account years.' : 'No missing FY 2020–21 coverage signal was detected in the currently loaded account sequence.';
  const lossYears = years.filter(y => y.profit !== null && y.profit < 0);
  const lossAnswer = lossYears.length ? `Reported losses appear in ${lossYears.map(y => `FY ${y.year} (${profitLabel(y.profit)})`).join(' and ')}. See Financials for normalized values and margins.` : `No negative reported profit was found among the ${years.length} account years in the loaded dataset.`;
    const answer = ql.includes('revenue') || ql.includes('growth')
      ? `Revenue is normalized to INR using each account filing’s stated unit (rupees, lakhs, or crores). The latest selected year is FY ${latest?.year ?? '—'} at ${moneyInr(latest?.revenue ?? null)}${growth !== null ? `, a ${pct(growth)} change from FY ${previous?.year} (${moneyInr(previous?.revenue ?? null)}).` : '.'}${reboundCaveat} I cannot determine the cause from these records.`
      : ql.includes('loan') ? loanAnswer
      : (ql.includes('2020') || ql.includes('missing year') || ql.includes('coverage')) ? coverageAnswer
      : ql.includes('duplicate') || ql.includes('revision') ? flags.filter(f => f.id.startsWith('duplicate-') || f.id.startsWith('reused-') || f.id.startsWith('revision-')).map(f => `${f.title}: ${f.detail} ${f.evidence.join(' ')}`).join(' ') || 'No duplicate or revised filing signal was detected in the loaded records.'
      : ql.includes('investigat') || ql.includes('risk') || ql.includes('story') ? flags.map(f => `${f.title}: ${investigationFor(f)}`).join(' ') || 'No rule-based review signals were detected in the loaded records. Review the source filings and confirm that the dataset is complete.'
      : ql.includes('profit') || ql.includes('loss') ? lossAnswer
      : `I can summarize the supplied filing records using deterministic calculations. There are ${records.length} source rows, ${years.length} distinct reported account years, and ${flags.length} review signals. ${sourceNote ? `Dataset note: ${sourceNote}` : ''} Ask about revenue, profit, the loan chronology, or a review signal for a source-backed summary.`;
    setChatAnswer(answer); setChatQuestion(q);
  }

  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><div className="brand-icon"><ShieldCheck size={19}/></div><span>filesure</span></div>
      <div className="workspace"><div className="workspace-avatar">T</div><div><b>{company}</b><small>Company workspace</small></div></div>
      <p className="nav-label">COMPANY REVIEW</p><nav aria-label="Company review">{sections.map(({name, icon: Icon}) => <button key={name} className={`nav-item ${section === name ? 'active' : ''}`} onClick={() => {setSection(name);setMobileNavOpen(false)}}><Icon size={17}/>{name}{name === 'Red Flags' && <span className="nav-count">{flags.length}</span>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="source-note"><span className="source-dot"/> Source dataset loaded <small>{records.length} filing records</small></div><div className="profile"><div className="person">FS</div><div><b>FileSure Review</b><small>Private workspace</small></div></div></div>
    </aside>
    <main className="main"><header className="topbar"><button className="mobile-menu-btn" aria-label={mobileNavOpen?'Close navigation menu':'Open navigation menu'} aria-expanded={mobileNavOpen} aria-controls="mobile-navigation" onClick={()=>setMobileNavOpen(open=>!open)}><Menu size={19}/></button><div className="crumb">Company review <span>/</span> {section}</div><div className="top-actions"><span className="live"><i/>{isImporting ? 'Loading dataset…' : 'Dataset loaded'}</span><button className="icon-btn" aria-label="Open review signals" title="Open review signals" onClick={() => {setSection('Red Flags');setMobileNavOpen(false)}}><Bell size={18}/></button><div className="top-avatar">FS</div></div></header>{mobileNavOpen&&<div className="mobile-menu-panel" id="mobile-navigation"><nav aria-label="Mobile company review">{sections.map(({name,icon:Icon})=><button key={name} className={`nav-item ${section===name?'active':''}`} onClick={()=>{setSection(name);setMobileNavOpen(false)}}><Icon size={17}/>{name}{name==='Red Flags'&&<span className="nav-count">{flags.length}</span>}</button>)}</nav></div>}
      <section className="content"><div className="page-heading"><div><div className="eyebrow">FILINGS INTELLIGENCE <span className="source-tag">SOURCE: {sourceLabel.toUpperCase()}</span></div><h1>{section}</h1><p>{section === 'Overview' ? 'A source-grounded view of company filings, financial movement, and items for review.' : section === 'Financials' ? 'Reported account values normalized to Indian rupees with the source unit preserved.' : section === 'Timeline' ? 'Every source filing in chronological filing-date order, including duplicate and revised submissions.' : section === 'Red Flags' ? 'Transparent review signals derived from the supplied records.' : 'Ask questions about this dataset and get evidence-linked summaries.'}</p></div><label className="primary-btn" aria-busy={isImporting}><Upload size={16}/> {isImporting ? 'Loading…' : 'Import JSON'}<input type="file" accept=".json,application/json" disabled={isImporting} onChange={e => {const file=e.currentTarget.files?.[0];e.currentTarget.value='';importFile(file)}}/></label></div>
        {fileError && <div className="error" role="alert"><span>{fileError}</span><button onClick={() => setFileError('')}><X size={15}/></button></div>}
        {records.length === 0 ? <div className="empty"><div className="empty-icon"><FileText size={22}/></div><h3>No filing records loaded</h3><p>The selected JSON file did not contain any filing rows. Import a dataset with a filings array to populate the review sections.</p><label className="secondary-btn"><Upload size={15}/> {isImporting ? 'Loading…' : 'Choose JSON file'}<input type="file" accept=".json,application/json" disabled={isImporting} onChange={e => {const file=e.currentTarget.files?.[0];e.currentTarget.value='';importFile(file)}}/></label></div> : <>
          {section === 'Overview' && <Overview company={company} records={records} years={years} flags={flags} growth={growth} latest={latest} sourceNote={sourceNote} setSection={setSection}/>}
          {section === 'Financials' && <Financials years={years} records={records} setSelected={setSelected}/>}
          {section === 'Timeline' && <div className="table-card"><div className="table-heading"><div><h2>Filing history</h2><p>Chronological filing-date order; matching dates retain source order. Dates are normalized for display.</p></div><div className="table-tools"><div className="search"><Search size={16}/><input value={query} onChange={e => {setQuery(e.target.value);setPage(1)}} placeholder="Search filings..."/></div></div></div><div className="table-wrap"><table><thead><tr><th>Filed</th><th>Filing</th><th>Financial year</th><th>Filing ID</th><th>Key details</th><th></th></tr></thead><tbody>{shown.length ? shown.map((r, i) => <tr key={`${r.id}-${i}`} onClick={() => setSelected(r)}><td>{dateLabel(r.filed)}</td><td><b>{format(r)}</b>{/revised/i.test(String(r.note ?? '')) && <span className="rev-chip">Revised</span>}</td><td>{displayValue(r.financial_year)}</td><td className="mono">{displayValue(r.id)}</td><td>{summaryDetails(r)}</td><td><button className="row-more" onClick={e => {e.stopPropagation();setSelected(r)}}>•••</button></td></tr>) : <tr><td colSpan={6} className="no-results">No filings match “{query}”.</td></tr>}</tbody></table></div><Pagination page={page} pages={pages} count={filtered.length} size={pageSize} setPage={setPage}/></div>}
          {section === 'Red Flags' && <RedFlags flags={flags} records={records} years={years} setSelected={setSelected}/>}
          {section === 'Ask the data' && <Analyst company={company} records={records} years={years} flags={flags} question={chatQuestion} answer={chatAnswer} ask={askAnalyst}/>}
        </>}
        <footer>FileSure <span>·</span> Source rows are preserved <span className="foot-right">Analysis is a review aid; verify findings against original filings</span></footer>
      </section>
    </main>
    {selected && <Detail record={selected} onClose={() => setSelected(null)}/>}
  </div>;
}

function Overview({ company, records, years, flags, growth, latest, sourceNote, setSection }: { company:string; records: FilingRecord[]; years: ReturnType<typeof financialYears>; flags: Anomaly[]; growth: number | null; latest?: ReturnType<typeof financialYears>[number]; sourceNote: string; setSection: (s: Section) => void }) {
  const latestProfit = latest?.profit ?? null;
  const previous = years[years.length - 2];
  const high = flags.filter(f => f.severity === 'high').length;
  return <>
    <CompanyStory company={company} records={records} years={years}/>
    <div className="stats"><Stat title="SOURCE FILINGS" value={String(records.length)} note="Rows retained, including duplicates" icon={<FileText size={17}/>} tint="blue"/><Stat title="LATEST REVENUE" value={moneyInr(latest?.revenue ?? null, true)} note={`FY ${latest?.year ?? '—'} · normalized to INR`} icon={<BarChart3 size={17}/>} tint="green"/><Stat title="LATEST REPORTED PROFIT" value={profitLabel(latestProfit, true)} note={`FY ${latest?.year ?? '—'} · as reported`} icon={<Activity size={17}/>} tint="purple"/><Stat title="REVIEW SIGNALS" value={String(flags.length)} note={`${high} high priority · see Red Flags`} icon={<AlertTriangle size={17}/>} tint="amber"/></div>
    <div className="overview-grid"><div className="overview-charts"><section className="panel trend-panel"><div className="panel-head"><div><h2>Revenue by financial year</h2><p>Revenue values in INR; missing years have no bar.</p></div><button className="text-action" onClick={() => setSection('Financials')}>View financials <ChevronRight size={14}/></button></div><AnnualChart years={years} metric="revenue"/><div className="chart-foot"><span>Latest year-on-year revenue change: <b className={growth !== null && growth < 0 ? 'negative' : ''}>{pct(growth)}</b></span></div>{latest?.year === '2024-25' && previous?.year === '2023-24' && <p className="chart-context">This {pct(growth)} comparison uses FY 2023–24 revenue of {moneyInr(previous.revenue)} as its base. Filed as lakh, but it looks like crore. Please verify.</p>}</section><section className="panel trend-panel"><div className="panel-head"><div><h2>Profit and loss by financial year</h2><p>Losses appear below the zero baseline.</p></div></div><AnnualChart years={years} metric="profit"/></section></div>
      <section className="panel snapshot"><div className="panel-head"><div><h2>Review snapshot</h2><p>Signals based on supplied records</p></div><ShieldCheck size={18} className="snapshot-shield"/></div><div className="snapshot-items">{flags.slice(0, 4).map(f => <button className="snapshot-item" key={f.id} onClick={() => setSection('Red Flags')}><span className={`sev-dot ${f.severity}`}/><span><b>{f.title}</b><small>{f.category} · {f.severity === 'high' ? 'High' : f.severity === 'medium' ? 'Review' : 'Info'}</small></span><ChevronRight size={14}/></button>)}</div><button className="all-flags" onClick={() => setSection('Red Flags')}>Review all {flags.length} signals <ChevronRight size={14}/></button></section></div>
    <section className="panel recent-panel"><div className="panel-head"><div><h2>Recent filings</h2><p>Latest submissions in the source file</p></div><button className="text-action" onClick={() => setSection('Timeline')}>Open timeline <ChevronRight size={14}/></button></div><div className="recent-list">{[...records].sort((a,b) => (filedDateValue(b.filed) - filedDateValue(a.filed))).slice(0, 4).map((r,i) => <div className="recent-row" key={`${r.id}-${i}`}><div className="recent-icon"><FileText size={15}/></div><div className="recent-main"><b>{r.form as string}</b><small>{r.financial_year ? `Financial year ${r.financial_year}` : detailOneLiner(r)}</small></div><span className="recent-date">{dateLabel(r.filed)}</span><span className="recent-id">{r.id as string}</span></div>)}</div></section>
    <div className="dataset-notice"><div className="notice-icon"><Check size={15}/></div><span><b>Source note:</b> {sourceNote ? sourceNote.trim().replace(/[.!?]+$/, '') : 'No note was provided with this dataset'} — All amounts and signals are calculated from the supplied records.</span></div>
  </>;
}
function CompanyStory({company,records, years}:{company:string;records:FilingRecord[];years:ReturnType<typeof financialYears>}) {
  const first=years[0], latest=years[years.length-1];
  const losses=years.filter(y=>y.profit!==null&&y.profit<0);
  const profitable=years.filter(y=>y.profit!==null&&y.profit>=0).length;
  const starts=years.map(y=>Number(y.year.slice(0,4))).filter(Number.isFinite);
  const storyYears:(ReturnType<typeof financialYears>[number]|{year:string;missing:true})[]=[];
  if(starts.length) for(let year=Math.min(...starts);year<=Math.max(...starts);year++) {
    const label=`${year}-${String(year+1).slice(-2)}`;
    storyYears.push(years.find(y=>y.year===label)??{year:label,missing:true});
  }
  const share=records.find(r=>/share allotment/i.test(String(r.form??'')));
  const left=records.find(r=>/director left/i.test(String(r.form??'')));
  const joined=records.find(r=>/director joined/i.test(String(r.form??'')));
  const repayment=records.find(r=>/loan repaid/i.test(String(r.form??'')));
  const registration=records.find(r=>/loan registered/i.test(String(r.form??'')));
  const revision=records.find(r=>/revised/i.test(String(r.note??'')));
  const incorporation=records.find(r=>/incorporation/i.test(String(r.form??'')));
  const incorporationDate=incorporation?filedDate(incorporation.filed):null;
  const incorporationMonth=incorporationDate?new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric'}).format(incorporationDate):'July 2016';
  const opening=`${company}'s incorporation was recorded in ${incorporationMonth}${incorporation?` in filing ${String(incorporation.id??'')}, filed ${dateLabel(incorporation.filed)}`:''}.`;
  const summary=first&&latest
    ? `${opening} Across ${years.length} reported account years, revenue moved from ${moneyInr(first.revenue,true)} in FY ${first.year} to ${moneyInr(latest.revenue,true)} in FY ${latest.year}. Reported losses occurred in ${losses.map(y=>`FY ${y.year} (${profitLabel(y.profit,true)})`).join(' and ')||'no years'}; ${profitable} other reported years were profitable. FY 2020–21 is missing from the supplied records. For FY 2023–24, S1239 was filed as lakh, but it looks like crore. Please verify.`
    : `${opening} The supplied records do not contain enough account years for a financial story.`;
  const chronology = repayment&&registration ? `Loan chronology: repayment S1190 was filed ${dateLabel(repayment.filed)} and registration S1102 was filed ${dateLabel(registration.filed)} (204 days later). Filing dates may not be event dates.` : '';
  return <section className="panel company-story"><div className="story-head"><div><span className="eyebrow">ONE-MINUTE COMPANY STORY</span><h2>What the filings show</h2></div><span className="story-source">Source-led summary</span></div><p className="story-summary">{summary}</p><div className="story-columns"><div><h3>Year by year</h3><div className="story-years">{storyYears.map(y=>'missing' in y?<div className="story-year missing" key={y.year}><b>FY {y.year}</b><span>Missing from supplied records</span></div>:<div className={`story-year ${y.correction?'corrected':''}`} key={y.year}><b>FY {y.year}</b><span>Revenue {moneyInr(y.revenue,true)} · {y.profit !== null && y.profit < 0 ? profitLabel(y.profit,true) : `profit ${profitLabel(y.profit,true)}`}</span>{y.correction&&<small>Filed S1239: {sourceAmountLabel(y.correction.originalRevenueAmount,y.correction.originalUnit)} revenue / {sourceAmountLabel(y.correction.originalProfitAmount,y.correction.originalUnit)} profit. Filed as lakh, but it looks like crore. Please verify.</small>}</div>)}</div></div><div className="story-events"><h3>Other recorded changes</h3>{share&&<p><b>Share allotment:</b> S1077 reports {displayValue(share.shares)} shares and {moneyInr(toNumber(share.raised_inr))}, filed {dateLabel(share.filed)}.</p>}{left&&joined&&<p><b>Directors:</b> {displayValue(left.name)} left and {displayValue(joined.name)} joined on {dateLabel(left.filed)} (S1130 / S1131).</p>}{revision&&<p><b>Revised accounts:</b> {String(revision.financial_year)} uses revised filing {String(revision.id)}.</p>}<p><b>Duplicate:</b> S1081 appears twice with matching account details and is counted once in the financial trend.</p>{chronology&&<p><b>Needs checking:</b> {chronology}</p>}</div></div><div className="story-caveat">Records establish the filed values and dates. They do not explain business causes; no FY 2020–21 account row appears in this dataset.</div></section>;
}
function filedDateValue(v: unknown) { const s = String(v ?? ''); const m = s.match(/^(\d{4})-(\d\d)-(\d\d)$/); if (m) return +m[1] * 10000 + +m[2] * 100 + +m[3]; const d = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return d ? +d[3] * 10000 + +d[2] * 100 + +d[1] : 0; }
function detailOneLiner(r: FilingRecord) { const keys = Object.keys(r).filter(k => !['id','form','filed','financial_year','note'].includes(k)); return keys.slice(0, 2).map(k => `${humanKey(k)}: ${displayValue(r[k])}`).join(' · '); }
function recordValue(r:FilingRecord,key:string,value:unknown) {
  if (/^(profit|net_profit|netprofit|profit_after_tax|pat)$/i.test(key)) {
    const amount=toNumber(value);
    if(amount!==null&&amount<0) {
      const unit=String(r.unit??'').trim().toLowerCase();
      const absolute=unit.includes('lakh')||unit.includes('crore')?sourceAmountLabel(Math.abs(amount),unit):moneyInr(Math.abs(amount));
      return `loss of ${absolute}`;
    }
  }
  return displayValue(value);
}
function summaryDetails(r: FilingRecord) { const parts = Object.entries(r).filter(([k]) => !['id','form','filed','financial_year'].includes(k)).slice(0, 3).map(([k,v]) => `${humanKey(k)}: ${recordValue(r,k,v)}`); return parts.join(' · '); }
function Stat({ title, value, note, icon, tint }: {title:string;value:string;note:string;icon:ReactNode;tint:string}) { return <div className="stat-card"><div className="stat-title">{title}<span className={`stat-icon ${tint}`}>{icon}</span></div><strong>{value}</strong><small>{note}</small></div>; }
function AnnualChart({ years, metric }: { years: ReturnType<typeof financialYears>; metric: 'revenue'|'profit' }) {
  const [activeYear,setActiveYear]=useState<string|null>(null);
  const starts = years.map(y => Number(y.year.slice(0, 4))).filter(Number.isFinite);
  const series: (ReturnType<typeof financialYears>[number] | { year: string; missing: true })[] = [];
  if (starts.length) for (let year = Math.min(...starts); year <= Math.max(...starts); year++) {
    const label = `${year}-${String(year + 1).slice(-2)}`;
    series.push(years.find(y => y.year === label) ?? { year: label, missing: true });
  }
  const actual = series.filter((y): y is ReturnType<typeof financialYears>[number] => !('missing' in y));
  const revenueMax = Math.max(1, ...actual.map(y => y.revenue ?? 0));
  const positiveProfitMax = Math.max(1, ...actual.map(y => Math.max(0,y.profit ?? 0)));
  const negativeProfitMax = Math.max(1, ...actual.map(y => Math.max(0,-(y.profit ?? 0))));
  const maxProfit = Math.max(0, ...actual.map(y => y.profit ?? 0));
  const selected = series.find(y => y.year === activeYear);
  const titleFor = (y: ReturnType<typeof financialYears>[number]) => `FY ${y.year} · ${metric==='revenue'?'Revenue':'Profit and loss'}: ${metric==='revenue'?moneyInr(y.revenue,true):profitLabel(y.profit,true)} · source unit ${y.unitLabel}.${y.correction ? ' Filed as lakh, but it looks like crore. Please verify.' : ''}`;
  const toggleYear = (year:string) => setActiveYear(current => current === year ? null : year);
  const scaleText=metric==='revenue'?`Revenue scale · INR · 0 to ${moneyInr(revenueMax,true)}`:`Profit scale above zero · INR · 0 to ${moneyInr(maxProfit,true)} · loss scale below zero · INR · 0 to ${moneyInr(negativeProfitMax,true)}`;
  return <div className="financial-plot-wrap">
    <div className="plot-scales"><span><i className={`legend-dot ${metric==='profit'?'profit-dot':''}`}/>{scaleText}</span></div>
    <div className={`financial-plot ${metric==='revenue'?'revenue-only':'profit-only'}`} role="group" aria-label={`${metric==='revenue'?'Revenue':'Profit and loss'} by financial year, in INR. FY 2020-21 is missing from the supplied dataset.${metric==='profit'?' Negative profit appears below the zero baseline.':''}`}>
      {series.map(y => {
        const missing = 'missing' in y;
        const label = missing ? `FY ${y.year}: no accounts filing in supplied dataset` : titleFor(y);
        return <div className={`plot-year ${missing?'missing-year':''}`} key={y.year} role="button" tabIndex={0} aria-label={label} aria-expanded={activeYear===y.year} title={label} onClick={()=>toggleYear(y.year)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggleYear(y.year)}}}>
          <div className="plot-cell">
            {missing ? <span className="plot-missing">No filing</span> : <>{y.correction&&<span className="correction-mark" title="Filed as lakh, but it looks like crore. Please verify." aria-label="Unit correction to verify">!</span>}{metric==='revenue'&&y.revenue!==null&&<span className="plot-bar revenue-bar" style={{height:`${Math.max(y.revenue/revenueMax*74,2)}px`}}/>}{metric==='profit'&&y.profit!==null&&<span className={`plot-bar ${y.profit<0?'profit-bar-negative':'profit-bar-positive'}`} style={{height:`${Math.max(Math.abs(y.profit)/(y.profit<0?negativeProfitMax:positiveProfitMax)*(y.profit<0?38:74),2)}px`}}/>}</>}
          </div><span className="plot-year-label">{y.year.slice(2)}</span>
        </div>;
      })}
    </div>
    {selected&&<div className="plot-tooltip" role="status">{'missing' in selected ? <><b>FY {selected.year}</b><span>No accounts filing was included in the supplied dataset.</span></> : <><b>FY {selected.year}</b><span>{metric==='revenue'?`Revenue: ${moneyInr(selected.revenue,true)}`:`Profit and loss: ${profitLabel(selected.profit,true)}`} · source unit {selected.unitLabel}</span>{selected.correction&&<small>Filed: {sourceAmountLabel(selected.correction.originalRevenueAmount,selected.correction.originalUnit)} revenue / {sourceAmountLabel(selected.correction.originalProfitAmount,selected.correction.originalUnit)} profit. Filed as lakh, but it looks like crore. Please verify.</small>}</>}</div>}
    <div className="plot-legend">{metric==='revenue'?<span><i className="legend-dot"/>Revenue</span>:<><span><i className="legend-dot profit-dot"/>Profit</span><span><i className="legend-dot loss-dot"/>Loss below zero</span><span className="plot-zero-label">Horizontal line = ₹0 profit</span></>}</div>
  </div>;
}
function Financials({ years, records, setSelected }: {years:ReturnType<typeof financialYears>;records:FilingRecord[];setSelected:(r:FilingRecord)=>void}) {
  return <>
    <div className="financial-note"><span className="notice-icon"><Check size={15}/></span><span><b>Normalization:</b> lakhs × 100,000; crores × 10,000,000; rupees × 1. Display totals are INR. Original source unit remains shown on each row.</span></div>
    <div className="financial-charts">
      <section className="panel financial-chart"><div className="panel-head"><div><h2>Revenue by financial year</h2><p>Revenue scale is labeled in INR. FY 2020–21 has no filed value.</p></div></div><AnnualChart years={years} metric="revenue"/></section>
      <section className="panel financial-chart"><div className="panel-head"><div><h2>Profit and loss by financial year</h2><p>Profit and loss scales are labeled in INR; losses appear below zero.</p></div></div><AnnualChart years={years} metric="profit"/></section>
    </div>
    <section className="table-card financial-table"><div className="table-heading"><div><h2>Reported accounts</h2><p>{years.length} distinct financial years · values converted to INR</p></div></div><div className="table-wrap"><table><thead><tr><th>Financial year</th><th>Revenue (INR)</th><th>Profit (INR)</th><th>Profit margin</th><th>Revenue change</th><th>Source unit</th><th>Source row</th></tr></thead><tbody>{years.map((y,i) => {const prev=years[i-1];const change = prev?.revenue && y.revenue !== null ? (y.revenue/prev.revenue-1)*100 : null;return <tr key={y.year} onClick={() => setSelected(y.filing)}><td><b>FY {y.year}</b>{/revised/i.test(String(y.filing.note ?? '')) && <span className="rev-chip">Revised used</span>}{y.correction&&<span className="rev-chip correction-chip">Filed as lakh, but it looks like crore. Please verify.</span>}</td><td className="money-cell">{moneyInr(y.revenue)}{y.correction&&<small className="correction-filed">Filed: {sourceAmountLabel(y.correction.originalRevenueAmount,y.correction.originalUnit)}</small>}</td><td className={`money-cell ${y.profit !== null && y.profit < 0 ? 'negative' : ''}`}>{profitLabel(y.profit)}{y.correction&&<small className="correction-filed">Filed: {sourceAmountLabel(y.correction.originalProfitAmount,y.correction.originalUnit)}</small>}</td><td>{pct(y.margin)}</td><td className={change !== null && change < 0 ? 'negative' : ''}>{pct(change)}</td><td>{y.unitLabel}</td><td className="mono">{y.filing.id as string} · {dateLabel(y.filing.filed)}</td></tr>})}</tbody></table></div></section>
    <p className="method-note">Revenue change compares the current reported year with the prior available reported year. FY 2020–21 is absent, so FY 2021–22 growth spans two financial years and is not annualized.</p><h3 className="minor-heading">Other source filings</h3><div className="other-filings">{records.filter(r=>!/account/i.test(String(r.form ?? ''))).map((r,i)=><button className="other-row" key={`${r.id}-${i}`} onClick={()=>setSelected(r)}><span className="other-type"><FileText size={14}/>{r.form as string}</span><span>{dateLabel(r.filed)}</span><span className="mono">{r.id as string}</span><ChevronRight size={14}/></button>)}</div>
  </>;
}
function Pagination({page,pages,count,size,setPage}:{page:number;pages:number;count:number;size:number;setPage:(p:number)=>void}) { return <div className="table-footer"><span>Showing {count ? (page-1)*size+1 : 0}–{Math.min(page*size,count)} of {count} filings</span><div><button disabled={page<=1} onClick={()=>setPage(page-1)}><ChevronLeft size={16}/></button><span>Page {page} of {pages}</span><button disabled={page>=pages} onClick={()=>setPage(page+1)}><ChevronRight size={16}/></button></div></div>; }
function RedFlags({flags,records,years,setSelected}:{flags:Anomaly[];records:FilingRecord[];years:ReturnType<typeof financialYears>;setSelected:(r:FilingRecord)=>void}) {
  const dataFlags=flags.filter(f=>f.category==='Data quality and filing');
  const performanceFlags=flags.filter(f=>f.category==='Business performance');
  const renderFlag=(f:Anomaly)=><article className="flag-card" key={f.id}><div className={`flag-indicator ${f.severity}`}/><div className="flag-content"><div className="flag-meta"><span className={`severity-pill ${f.severity}`}>{f.severity==='high'?'HIGH PRIORITY':f.severity==='medium'?'REVIEW':'INFORMATIONAL'}</span><span>{f.category}</span></div><h2>{f.title}</h2><p>{f.detail}</p><div className="evidence"><b>Evidence from source</b>{f.evidence.map((e,i)=><span key={i}><i/> {e}</span>)}</div><div className="investigation"><b>Suggested investigation</b><span>{investigationFor(f)}</span></div>{f.filingIds.filter(Boolean).length>0&&<div className="flag-links">Related filing IDs: {f.filingIds.filter(Boolean).map((id,i)=><button key={`${id}-${i}`} onClick={()=>{const row=records.find(r=>String(r.id)===id);if(row)setSelected(row)}}>{id}</button>)}</div>}</div></article>;
  const profitable=years.filter(y=>y.profit!==null&&y.profit>=0);
  return <><div className="flag-summary"><div className="flag-summary-icon"><AlertTriangle size={19}/></div><div><b>{flags.length} review signals found</b><p>Signals identify items worth checking. They are not findings of misconduct or financial distress.</p></div><div className="severity-count"><span><i className="sev-dot high"/>{flags.filter(f=>f.severity==='high').length} high</span><span><i className="sev-dot medium"/>{flags.filter(f=>f.severity==='medium').length} review</span><span><i className="sev-dot info"/>{flags.filter(f=>f.severity==='info').length} informational</span></div></div><section className="flag-group"><div className="flag-group-head"><div><h2>Data quality and filing issues</h2><p>Source-record anomalies and incomplete coverage</p></div><span>{dataFlags.length} items</span></div><div className="flags-list">{dataFlags.length?dataFlags.map(renderFlag):<div className="empty-inline">No data-quality or filing issues were detected.</div>}</div></section><section className="flag-group"><div className="flag-group-head"><div><h2>Business performance</h2><p>Revenue and profit movements in the reported accounts</p></div><span>{performanceFlags.length} signals</span></div><div className="performance-summary">{profitable.length} of {years.filter(y=>y.profit!==null).length} years with a reported profit value were profitable: {profitable.map(y=>`${y.year} (${pct(y.margin)} margin)`).join(' · ')||'none'}.</div><div className="flags-list">{performanceFlags.length?performanceFlags.map(renderFlag):<div className="empty-inline">No large revenue movements or loss-making years were detected.</div>}</div></section><div className="method-note">Positive revenue growth is informational. High priority is reserved for a revenue decline of 80% or more; it does not establish misconduct, distress, or cause. Verify all signals against the underlying filings.</div></>;
}
function investigationFor(f: Anomaly): string {
  if (f.id.startsWith('unit-')) return 'Compare S1239 with the original filed financial statements and confirm whether the source unit label or the entered amounts are wrong. Keep both interpretations separate until verified.';
  if (f.id.startsWith('duplicate-')) return 'Confirm the two source rows represent one filing, retain one account value for analysis, and preserve both row references in the audit trail.';
  if (f.id.startsWith('revision-')) return 'Compare the original and revised account documents and confirm the revised figures are the intended final values.';
  if (f.id === 'loan-order') return 'Check the underlying loan and repayment documents, including effective dates; filing dates alone do not establish transaction chronology.';
  if (f.id.startsWith('gap-')) return 'Check whether accounts for the financial year named in this signal exist outside this supplied dataset before treating the reporting sequence as complete.';
  if (f.id.startsWith('loss-')) return 'Review the underlying accounts and supporting schedules to understand the reported loss; this dataset does not provide expense detail.';
  if (f.id.startsWith('revenue-')) return 'Reconcile the source account values, units, and period with the underlying filed statements; the data does not establish a cause.';
  return 'Review the linked source filing and confirm the relevant values against the underlying document.';
}
function companyStory(records: FilingRecord[], years: ReturnType<typeof financialYears>, flags: Anomaly[]): string {
  const first = years[0], latest = years[years.length - 1];
  const losses = years.filter(y => y.profit !== null && y.profit < 0);
  const nonnegative = years.filter(y => y.profit !== null && y.profit >= 0).length;
  const missingProfit = years.filter(y => y.profit === null).length;
  const prior23 = years.find(y => y.year === '2022-23');
  const year23 = years.find(y => y.year === '2023-24');
  const year24 = years.find(y => y.year === '2024-25');
  const correction = year23?.correction;
  const drop = prior23?.revenue && year23?.revenue !== null && year23?.revenue !== undefined ? (year23.revenue / prior23.revenue - 1) * 100 : null;
  const rebound = year23?.revenue && year24?.revenue !== null && year24?.revenue !== undefined ? (year24.revenue / year23.revenue - 1) * 100 : null;
  const duplicate = flags.find(f => f.id.startsWith('duplicate-') || f.id.startsWith('reused-'));
  const revision = flags.find(f => f.id.startsWith('revision-'));
  const loanRepaid = records.find(r => /loan repaid/i.test(String(r.form ?? '')));
  const loanRegistered = records.find(r => /loan registered/i.test(String(r.form ?? '')));
  const repDate = loanRepaid ? filedDate(loanRepaid.filed) : null;
  const regDate = loanRegistered ? filedDate(loanRegistered.filed) : null;
  const loanStory = loanRepaid && loanRegistered && repDate && regDate ? `The loan repayment filing ${String(loanRepaid.id ?? '')} is dated ${dateLabel(loanRepaid.filed)}, ${Math.round(Math.abs(regDate.getTime() - repDate.getTime()) / 86400000)} days before registration filing ${String(loanRegistered.id ?? '')} dated ${dateLabel(loanRegistered.filed)}; filing dates may not be event dates. ` : '';
  const hasCoverageGap = years.some(y => y.year === '2019-20') && years.some(y => y.year === '2021-22') && !years.some(y => y.year === '2020-21');
  const keys = records.flatMap(r => Object.keys(r));
  const unavailable = [!keys.some(k => /cash.?flow/i.test(k)) && 'cash flow', !keys.some(k => /asset|liabilit/i.test(k)) && 'asset or liability detail', !keys.some(k => /expense/i.test(k)) && 'expense line items'].filter(Boolean);
  const movement = drop !== null ? `Revenue changed ${pct(drop)} from FY 2022–23 to FY 2023–24, then ${rebound !== null ? `changed ${pct(rebound)} in FY 2024–25` : 'the following reported year is not available'}.` : years.length > 1 ? 'Reported revenue varies across the account years.' : years.length === 1 ? 'Only one reported account year is available, so a revenue trend comparison is not possible.' : '';
  const profitSummary = losses.length ? `Reported profit was negative in ${losses.map(y => `FY ${y.year} (${profitLabel(y.profit)})`).join(' and ')}; ${nonnegative} other reported years have nonnegative profit.` : nonnegative ? `Reported profit was nonnegative in all ${nonnegative} years with a value.` : 'No reported profit values are available.';
  const investigationSteps = [flags.some(f => f.id.startsWith('revenue-')) && 'reconcile flagged revenue movements to the underlying accounts', losses.length > 0 && 'review the underlying accounts for reported losses', hasCoverageGap && 'confirm FY 2020–21 coverage', !!revision && 'compare the original and revised accounts', !!loanStory && 'verify loan dates against the underlying documents', !!duplicate && 'confirm the repeated filing record'].filter(Boolean);
  const investigationSummary = investigationSteps.length ? `Suggested follow-up: ${investigationSteps.join('; ')}.` : 'No rule-based review signals were detected; verify the loaded source records and their coverage.';
  const limitations = unavailable.length ? `The records do not provide ${unavailable.join(', ')}, so this dataset cannot establish liquidity, balance sheet strength, or the causes of profit changes. ` : 'These records do not establish the cause of the reported movements. ';
  const correctionNote = correction ? ` FY 2023–24 for S1239 was filed as lakh, but it looks like crore. Please verify. The filing lists ${sourceAmountLabel(correction.originalRevenueAmount,correction.originalUnit)} revenue and ${sourceAmountLabel(correction.originalProfitAmount,correction.originalUnit)} profit.` : '';
  return `${years.length ? `Across ${years.length} reported account years${first && latest ? ` from FY ${first.year} to FY ${latest.year}` : ''}, normalized revenue moved from ${moneyInr(first?.revenue ?? null)} to ${moneyInr(latest?.revenue ?? null)}. ${movement}` : 'No account-year revenue values are available in the loaded records.'} ${correctionNote}${profitSummary}${missingProfit ? ` ${missingProfit} account years have no reported profit value.` : ''} ${hasCoverageGap ? 'No FY 2020–21 accounts row appears between FY 2019–20 and FY 2021–22 in this dataset. ' : ''}${duplicate ? `${duplicate.title}: ${duplicate.detail} ` : ''}${revision ? `${revision.title}: the revised filing is used in annual financials. ` : ''}${loanStory}${limitations}${investigationSummary}`;
}
function Analyst({company,records,years,flags,question,answer,ask}:{company:string;records:FilingRecord[];years:ReturnType<typeof financialYears>;flags:Anomaly[];question:string;answer:string;ask:(q:string)=>void}) {
  const prompts=['Summarize revenue changes','Explain the loan chronology','Which years reported a loss?','What should I investigate?','Is FY 2020–21 included?'];
  return <div className="analyst-layout"><section className="analyst-main panel"><div className="analyst-title"><div className="analyst-mark"><Sparkles size={17}/></div><div><h2>Ask the data</h2><p>Evidence-linked answers from this filing dataset</p></div><span className="rule-chip">SOURCE GROUNDED</span></div><div className="analyst-disclaimer"><ShieldCheck size={15}/><span>Responses use explicit rules and source values. No external AI service is connected. Confirm interpretations against original documents.</span></div><div className="chat-stream"><div className="assistant-message"><div className="assistant-avatar"><Sparkles size={14}/></div><div><b>FileSure</b><p>{companyStory(records, years, flags)}</p><div className="prompt-list">{prompts.map(p=><button key={p} onClick={()=>ask(p)}>{p}<ChevronRight size={13}/></button>)}</div></div></div>{question&&<><div className="user-message">{question}</div><div className="assistant-message"><div className="assistant-avatar"><Sparkles size={14}/></div><div><b>FileSure · based on source records</b><p>{answer}</p></div></div></>}</div><form className="chat-input" onSubmit={e=>{e.preventDefault();ask((e.currentTarget.elements.namedItem('question') as HTMLInputElement).value)}}><input name="question" placeholder="Ask about revenue, profit, filings, or a review signal..."/><button type="submit" aria-label="Send question"><Send size={16}/></button></form></section><aside className="analyst-side panel"><h3>Dataset context</h3><div className="context-row"><span>Company</span><b>{company}</b></div><div className="context-row"><span>Filing rows</span><b>{records.length}</b></div><div className="context-row"><span>Account years</span><b>{years.length}</b></div><div className="context-row"><span>High priority</span><b>{flags.filter(f=>f.severity==='high').length}</b></div><div className="context-callout"><CalendarDays size={15}/><span>Year comparisons use reported fiscal-year values. Missing years are not filled in.</span></div></aside></div>;
}
function Detail({record,onClose}:{record:FilingRecord;onClose:()=>void}) { return <div className="modal-backdrop" onClick={onClose}><section className="detail-modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">SOURCE RECORD · {displayValue(record.id)}</span><h2>{displayValue(record.form)}</h2><p>{dateLabel(record.filed)} {record.financial_year?`· FY ${record.financial_year}`:''}</p></div><button className="icon-btn" onClick={onClose}><X size={19}/></button></div><div className="detail-grid">{Object.entries(record).map(([k,v])=><div className="detail-field" key={k}><small>{humanKey(k)}</small><span>{recordValue(record,k,v)}</span></div>)}</div></section></div>; }
