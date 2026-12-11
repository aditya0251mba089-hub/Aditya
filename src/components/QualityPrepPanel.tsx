import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import type { DatasetProfile, GeminiAnalysisResult } from '../types/dataset.ts';
import { AnalysisErrorBanner, AnalysisLoadingBanner } from './AnalysisStatusBanner.tsx';

interface QualityPrepPanelProps {
  profile: DatasetProfile;
  analysis: GeminiAnalysisResult | null;
  fallbackAnalysis: GeminiAnalysisResult | null;
  isAnalyzing: boolean;
  statusMessage: string;
  errorMessage: string | null;
  onRetry: () => void;
}

function SeverityIndicator({ severity }: { severity: 'Critical' | 'Warning' | 'Info' }) {
  if (severity === 'Critical') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
        Critical
      </span>
    );
  }
  if (severity === 'Warning') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        Warning
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 whitespace-nowrap">
      <Info className="h-3.5 w-3.5 shrink-0" />
      Info
    </span>
  );
}

export function QualityPrepPanel({
  profile,
  analysis,
  fallbackAnalysis,
  isAnalyzing,
  statusMessage,
  errorMessage,
  onRetry,
}: QualityPrepPanelProps) {
  const columnsWithMissing = profile.columns.filter((c) => c.missingCount > 0);
  const displayData = analysis ?? fallbackAnalysis;

  return (
    <div className="space-y-8">
      {isAnalyzing && !analysis && <AnalysisLoadingBanner statusMessage={statusMessage} />}

      {errorMessage && (
        <AnalysisErrorBanner
          errorMessage={errorMessage}
          isAnalyzing={isAnalyzing}
          onRetry={onRetry}
          contextNote="Showing deterministic missing-value profiling, structural quality flags, and baseline preprocessing steps."
        />
      )}

      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-slate-500">Modeling Readiness Assessment</p>
            {isAnalyzing && !displayData ? (
              <div className="space-y-2 pt-1">
                <div className="h-6 w-56 animate-pulse rounded bg-slate-100" />
                <div className="h-4 w-96 animate-pulse rounded bg-slate-100" />
              </div>
            ) : displayData ? (
              <>
                <div className="flex items-center gap-2.5">
                  {displayData.dataQualityAndPreprocessing.overallReadiness === 'Ready for Modeling' ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
                  ) : displayData.dataQualityAndPreprocessing.overallReadiness === 'Needs Preprocessing' ? (
                    <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0" />
                  ) : (
                    <ShieldAlert className="h-5 w-5 text-red-700 shrink-0" />
                  )}
                  <h2 className="text-lg font-semibold text-slate-900">
                    {displayData.dataQualityAndPreprocessing.overallReadiness}
                  </h2>
                </div>
                <p className="max-w-3xl text-sm leading-relaxed text-slate-600">
                  {displayData.dataQualityAndPreprocessing.readinessSummary}
                </p>
              </>
            ) : (
              <p className="text-sm text-slate-600">Run AI analysis to generate readiness diagnostics.</p>
            )}
          </div>

          <div className="shrink-0 text-left sm:text-right font-mono text-xs text-slate-600 tabular-nums space-y-1">
            <p>{columnsWithMissing.length} of {profile.columnCount} columns have missing values</p>
            <p>{profile.duplicateRowCount.toLocaleString()} exact duplicate rows</p>
            <p>{profile.completenessPct.toFixed(1)}% overall cell completeness</p>
          </div>
        </div>
      </section>

      {columnsWithMissing.length > 0 && (
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 p-5">
            <h2 className="text-base font-semibold text-slate-900">
              Missing Value Breakdown by Column
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Exact missing counts observed across {profile.rowCount.toLocaleString()} rows.
            </p>
          </div>
          <div className="divide-y divide-slate-200">
            {columnsWithMissing.map((col) => (
              <div key={col.name} className="flex items-center justify-between gap-6 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-4">
                    <span className="truncate font-mono text-xs font-medium text-slate-900">
                      {col.name}
                    </span>
                    <span className="font-mono text-xs text-slate-600 tabular-nums shrink-0">
                      {col.missingCount.toLocaleString()} missing ({col.missingPct.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full ${
                        col.missingPct >= 30
                          ? 'bg-red-600'
                          : col.missingPct >= 10
                            ? 'bg-amber-600'
                            : 'bg-blue-700'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(2, col.missingPct))}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Data Quality Issues &amp; Structural Risks
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Diagnostic audit covering missingness, type anomalies, leakage risks, and distributions.
          </p>
        </div>

        {isAnalyzing && !displayData ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : displayData && displayData.dataQualityAndPreprocessing.qualityIssues.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pl-5 pr-3">Severity</th>
                  <th className="px-3 py-2.5">Column / Scope</th>
                  <th className="px-3 py-2.5">Issue</th>
                  <th className="px-3 py-2.5">Modeling Impact</th>
                  <th className="py-2.5 pl-3 pr-5">Recommended Remediation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {displayData.dataQualityAndPreprocessing.qualityIssues.map((item, idx) => (
                  <tr key={idx} className="align-top">
                    <td className="py-3.5 pl-5 pr-3">
                      <SeverityIndicator severity={item.severity} />
                    </td>
                    <td className="px-3 py-3.5 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                      {item.columnOrScope}
                    </td>
                    <td className="px-3 py-3.5 text-xs leading-relaxed text-slate-800 min-w-[200px]">
                      {item.issue}
                    </td>
                    <td className="px-3 py-3.5 text-xs leading-relaxed text-slate-600 min-w-[200px]">
                      {item.impact}
                    </td>
                    <td className="py-3.5 pl-3 pr-5 text-xs leading-relaxed text-slate-700 min-w-[220px]">
                      {item.remediation}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-5 text-sm text-slate-600">No major structural quality flags detected.</p>
        )}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Recommended Preprocessing Pipeline
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Ordered feature engineering and cleaning sequence prior to model fitting.
          </p>
        </div>

        {isAnalyzing && !displayData ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : displayData && displayData.dataQualityAndPreprocessing.preprocessingPipeline.length > 0 ? (
          <div className="divide-y divide-slate-200">
            {displayData.dataQualityAndPreprocessing.preprocessingPipeline.map((step) => (
              <div key={step.stepNumber} className="grid grid-cols-1 gap-4 p-5 md:grid-cols-12">
                <div className="md:col-span-3 space-y-1">
                  <p className="font-mono text-xs font-medium text-blue-700 tabular-nums">
                    Step {String(step.stepNumber).padStart(2, '0')}
                  </p>
                  <h3 className="text-sm font-semibold text-slate-900">{step.stage}</h3>
                </div>
                <div className="md:col-span-4 space-y-1">
                  <p className="text-xs font-medium text-slate-500">Target Columns</p>
                  <p className="font-mono text-xs text-slate-800 break-words">
                    {step.targetColumns.join(', ')}
                  </p>
                </div>
                <div className="md:col-span-5 space-y-1">
                  <p className="text-xs font-semibold text-slate-900">{step.technique}</p>
                  <p className="text-xs leading-relaxed text-slate-600">{step.rationale}</p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="p-5 text-sm text-slate-600">No preprocessing steps required.</p>
        )}
      </section>
    </div>
  );
}
