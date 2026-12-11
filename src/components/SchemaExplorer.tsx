import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import type {
  ColumnProfile,
  DatasetProfile,
  GeminiAnalysisResult,
  InferredColumnType,
} from '../types/dataset.ts';

interface SchemaExplorerProps {
  profile: DatasetProfile;
  analysis: GeminiAnalysisResult | null;
  isAnalyzing: boolean;
}

type TypeFilter = 'all' | 'numeric' | 'categorical' | 'datetime' | 'text_id';

const TYPE_LABELS: Record<InferredColumnType, string> = {
  numeric_continuous: 'Numeric (Float)',
  numeric_discrete: 'Numeric (Int)',
  categorical: 'Categorical',
  boolean: 'Boolean',
  datetime: 'Datetime',
  text: 'Free Text',
  identifier: 'Identifier',
  empty: 'Empty',
};

function formatNumber(n: number): string {
  if (Math.abs(n) >= 10000 || (Math.abs(n) > 0 && Math.abs(n) < 0.01)) {
    return n.toLocaleString(undefined, { maximumFractionDigits: 3 });
  }
  return Number.isInteger(n) ? n.toLocaleString() : n.toFixed(2);
}

function summarizeColumnStats(col: ColumnProfile): string {
  if (col.numericStats) {
    return `Med ${formatNumber(col.numericStats.median)} · Range ${formatNumber(col.numericStats.min)} to ${formatNumber(col.numericStats.max)}`;
  }
  if (col.datetimeStats) {
    return `${col.datetimeStats.minDate} to ${col.datetimeStats.maxDate} (${col.datetimeStats.spanDays}d)`;
  }
  if (col.topCategories && col.topCategories.length > 0) {
    const top = col.topCategories[0];
    return `Top: "${top.value}" (${top.percentage}%)`;
  }
  if (col.textStats) {
    return `Avg ${col.textStats.avgLength} chars · ${col.textStats.avgWordCount} words`;
  }
  return col.sampleValues.slice(0, 2).join(', ') || 'No non-null values';
}

export function SchemaExplorer({ profile, analysis, isAnalyzing }: SchemaExplorerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [expandedColumn, setExpandedColumn] = useState<string | null>(null);
  const [previewSearch, setPreviewSearch] = useState('');

  const filteredColumns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return profile.columns.filter((col) => {
      const matchesQuery =
        !q ||
        col.name.toLowerCase().includes(q) ||
        TYPE_LABELS[col.inferredType].toLowerCase().includes(q);
      if (!matchesQuery) return false;
      if (typeFilter === 'all') return true;
      if (typeFilter === 'numeric') {
        return col.inferredType === 'numeric_continuous' || col.inferredType === 'numeric_discrete';
      }
      if (typeFilter === 'categorical') {
        return col.inferredType === 'categorical' || col.inferredType === 'boolean';
      }
      if (typeFilter === 'datetime') {
        return col.inferredType === 'datetime';
      }
      return col.inferredType === 'text' || col.inferredType === 'identifier' || col.inferredType === 'empty';
    });
  }, [profile.columns, searchQuery, typeFilter]);

  const filteredPreviewRows = useMemo(() => {
    const q = previewSearch.trim().toLowerCase();
    if (!q) return profile.previewRows;
    return profile.previewRows.filter((row) =>
      Object.values(row).some((v) => v !== null && String(v).toLowerCase().includes(q)),
    );
  }, [profile.previewRows, previewSearch]);

  const numericColCount =
    profile.typeBreakdown.numeric_continuous + profile.typeBreakdown.numeric_discrete;
  const categoricalColCount =
    profile.typeBreakdown.categorical + profile.typeBreakdown.boolean;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Records</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {profile.rowCount.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {profile.duplicateRowCount === 0
              ? 'No duplicate rows'
              : `${profile.duplicateRowCount.toLocaleString()} duplicate rows`}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Columns Detected</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {profile.columnCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {numericColCount} numeric · {categoricalColCount} categorical · {profile.typeBreakdown.datetime} date
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Cell Completeness</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {profile.completenessPct.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {profile.totalMissingCells.toLocaleString()} missing cells
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Inferred Domain</p>
          {isAnalyzing && !analysis ? (
            <div className="mt-2.5 h-6 w-40 animate-pulse rounded bg-slate-100" />
          ) : (
            <p className="mt-1.5 truncate text-base font-semibold text-slate-900" title={analysis?.datasetCharacterization.inferredDomain}>
              {analysis?.datasetCharacterization.inferredDomain ?? 'Pending analysis'}
            </p>
          )}
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {profile.fileFormat.toUpperCase()} · {profile.activeSheet}
          </p>
        </div>
      </div>

      {analysis && (
        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-2">
              <h2 className="text-base font-semibold text-slate-900">
                Dataset Structural Characterization
              </h2>
              <p className="text-sm leading-relaxed text-slate-600">
                {analysis.datasetCharacterization.structuralProfile}
              </p>
              <p className="pt-1 text-sm leading-relaxed text-slate-600">
                <span className="font-medium text-slate-800">Dimensionality Assessment: </span>
                {analysis.datasetCharacterization.dimensionalityAssessment}
              </p>
            </div>
            <div className="lg:col-span-5 border-t border-slate-200 pt-4 lg:border-t-0 lg:border-l lg:pl-6 lg:pt-0">
              <h3 className="text-xs font-semibold text-slate-700">
                Observed Structural Signals
              </h3>
              <ul className="mt-2.5 space-y-2 text-sm text-slate-600">
                {analysis.datasetCharacterization.primaryDataCharacteristics.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="font-mono text-xs text-slate-400 tabular-nums pt-0.5">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-col gap-4 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Column Schema &amp; Statistical Profile
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Click any column row to inspect quantiles, outliers, skew, or category frequencies.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'numeric', label: 'Numeric' },
                  { id: 'categorical', label: 'Categorical' },
                  { id: 'datetime', label: 'Date' },
                  { id: 'text_id', label: 'Text / ID' },
                ] as { id: TypeFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTypeFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    typeFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter columns..."
                aria-label="Filter columns"
                className="w-44 rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 pl-5 pr-3">Column</th>
                <th className="px-3 py-2.5">Inferred Type</th>
                <th className="px-3 py-2.5 text-right">Missing</th>
                <th className="px-3 py-2.5 text-right">Unique</th>
                <th className="px-3 py-2.5">Distribution Summary</th>
                <th className="py-2.5 pl-3 pr-5">Sample Values</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredColumns.map((col) => {
                const isExpanded = expandedColumn === col.name;
                return (
                  <ColumnTableRow
                    key={col.name}
                    col={col}
                    isExpanded={isExpanded}
                    onToggle={() => setExpandedColumn(isExpanded ? null : col.name)}
                  />
                );
              })}
              {filteredColumns.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-slate-500">
                    No columns match your active filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {profile.topCorrelations.length > 0 && (
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 p-5">
            <h2 className="text-base font-semibold text-slate-900">
              Notable Linear Correlations
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Numeric feature pairs with Pearson |r| ≥ 0.35 (potential predictors or collinearity candidates).
            </p>
          </div>
          <div className="grid grid-cols-1 divide-y divide-slate-200 sm:grid-cols-2 sm:divide-y-0 sm:gap-px sm:bg-slate-200 lg:grid-cols-3">
            {profile.topCorrelations.slice(0, 9).map((pair) => (
              <div key={`${pair.colA}-${pair.colB}`} className="flex items-center justify-between bg-white px-5 py-3.5">
                <div className="min-w-0 pr-3">
                  <p className="truncate font-mono text-xs font-medium text-slate-800">
                    {pair.colA} × {pair.colB}
                  </p>
                </div>
                <span
                  className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                    Math.abs(pair.pearsonR) >= 0.7
                      ? 'text-blue-700'
                      : 'text-slate-700'
                  }`}
                >
                  r = {pair.pearsonR > 0 ? `+${pair.pearsonR.toFixed(3)}` : pair.pearsonR.toFixed(3)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Data Sample Preview
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              Showing {filteredPreviewRows.length} of first {profile.previewRows.length} parsed rows
            </p>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={previewSearch}
              onChange={(e) => setPreviewSearch(e.target.value)}
              placeholder="Search preview rows..."
              aria-label="Search preview rows"
              className="w-52 rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="max-h-[400px] overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 font-medium text-slate-600">
              <tr>
                <th className="py-2.5 pl-5 pr-3 font-mono text-slate-400">#</th>
                {profile.columns.map((col) => {
                  const isNumeric =
                    col.inferredType === 'numeric_continuous' || col.inferredType === 'numeric_discrete';
                  return (
                    <th
                      key={col.name}
                      className={`px-3 py-2.5 font-mono whitespace-nowrap ${isNumeric ? 'text-right' : 'text-left'}`}
                    >
                      {col.name}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredPreviewRows.map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50/80">
                  <td className="py-2 pl-5 pr-3 font-mono text-slate-400 tabular-nums">{idx + 1}</td>
                  {profile.columns.map((col) => {
                    const val = row[col.name];
                    const isNumeric =
                      col.inferredType === 'numeric_continuous' || col.inferredType === 'numeric_discrete';
                    return (
                      <td
                        key={col.name}
                        className={`max-w-[220px] truncate px-3 py-2 whitespace-nowrap ${
                          isNumeric ? 'text-right font-mono tabular-nums' : 'text-left'
                        } ${val === null ? 'text-slate-400 italic' : 'text-slate-700'}`}
                        title={val === null ? 'null' : String(val)}
                      >
                        {val === null ? 'null' : String(val)}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {filteredPreviewRows.length === 0 && (
                <tr>
                  <td colSpan={profile.columns.length + 1} className="py-8 text-center text-slate-500">
                    No preview rows match your search term.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function ColumnTableRow({
  col,
  isExpanded,
  onToggle,
}: {
  col: ColumnProfile;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <tr
        onClick={onToggle}
        className="cursor-pointer transition-colors hover:bg-slate-50"
      >
        <td className="py-2.5 pl-5 pr-3 font-mono text-xs font-medium text-slate-900">
          <div className="flex items-center gap-2">
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            )}
            <span className="truncate max-w-[200px]" title={col.name}>
              {col.name}
            </span>
          </div>
        </td>
        <td className="px-3 py-2.5 text-xs text-slate-700 whitespace-nowrap">
          <span>{TYPE_LABELS[col.inferredType]}</span>
          {col.hasMixedTypes && (
            <span className="ml-1.5 text-amber-700 font-medium">· Mixed</span>
          )}
          {col.isConstant && (
            <span className="ml-1.5 text-amber-700 font-medium">· Constant</span>
          )}
        </td>
        <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
          <span className={col.missingCount > 0 ? 'font-medium text-amber-700' : 'text-slate-500'}>
            {col.missingCount.toLocaleString()} ({col.missingPct.toFixed(1)}%)
          </span>
        </td>
        <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
          {col.uniqueCount.toLocaleString()}
        </td>
        <td className="px-3 py-2.5 text-xs text-slate-600 tabular-nums">
          {summarizeColumnStats(col)}
        </td>
        <td className="py-2.5 pl-3 pr-5 font-mono text-xs text-slate-500 max-w-[220px] truncate">
          {col.sampleValues.slice(0, 3).join(', ') || '—'}
        </td>
      </tr>

      {isExpanded && (
        <tr className="bg-slate-50/70">
          <td colSpan={6} className="px-10 py-4 text-xs text-slate-700">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              <div className="space-y-1.5">
                <p className="font-semibold text-slate-900">Type &amp; Cardinality</p>
                <p>Observed raw types: {col.rawTypesObserved.join(', ') || 'none'}</p>
                <p className="tabular-nums">
                  Non-null: {col.nonNullCount.toLocaleString()} / {col.totalCount.toLocaleString()}
                </p>
                <p className="tabular-nums">
                  Cardinality ratio: {(col.cardinalityRatio * 100).toFixed(1)}%
                  {col.isPotentialId ? ' (Identifier candidate)' : ''}
                </p>
              </div>

              {col.numericStats && (
                <div className="space-y-1.5 font-mono tabular-nums">
                  <p className="font-sans font-semibold text-slate-900">Numeric Distribution</p>
                  <p>
                    Mean {formatNumber(col.numericStats.mean)} · SD {formatNumber(col.numericStats.stdDev)}
                  </p>
                  <p>
                    Q1 {formatNumber(col.numericStats.q1)} · Med {formatNumber(col.numericStats.median)} · Q3{' '}
                    {formatNumber(col.numericStats.q3)}
                  </p>
                  <p>
                    Skew {col.numericStats.skewness.toFixed(2)} · IQR Outliers {col.numericStats.iqrOutlierCount} · Zeros{' '}
                    {col.numericStats.zeroCount}
                  </p>
                </div>
              )}

              {col.datetimeStats && (
                <div className="space-y-1.5 font-mono tabular-nums">
                  <p className="font-sans font-semibold text-slate-900">Temporal Coverage</p>
                  <p>
                    Start {col.datetimeStats.minDate} · End {col.datetimeStats.maxDate}
                  </p>
                  <p>Span: {col.datetimeStats.spanDays.toLocaleString()} days</p>
                  <p>
                    Order:{' '}
                    {col.datetimeStats.isMonotonicIncreasing
                      ? 'Monotonic ascending'
                      : col.datetimeStats.isMonotonicDecreasing
                        ? 'Monotonic descending'
                        : 'Unsorted / multi-series'}
                  </p>
                </div>
              )}

              {col.topCategories && col.topCategories.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-semibold text-slate-900">Top Category Frequencies</p>
                  <div className="space-y-1">
                    {col.topCategories.slice(0, 5).map((cat) => (
                      <div key={cat.value} className="flex items-center justify-between gap-4">
                        <span className="truncate font-mono text-slate-700">{cat.value}</span>
                        <span className="font-mono text-slate-500 tabular-nums shrink-0">
                          {cat.count.toLocaleString()} ({cat.percentage}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!col.numericStats && !col.datetimeStats && (!col.topCategories || col.topCategories.length === 0) && (
                <div className="space-y-1.5">
                  <p className="font-semibold text-slate-900">Sample Distinct Values</p>
                  <p className="font-mono text-slate-600 break-words">
                    {col.sampleValues.join(' · ') || 'No values'}
                  </p>
                </div>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
