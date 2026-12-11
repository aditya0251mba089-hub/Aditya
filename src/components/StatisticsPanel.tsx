import type { GeminiAnalysisResult } from '../types/dataset.ts';
import { AnalysisErrorBanner, AnalysisLoadingBanner } from './AnalysisStatusBanner.tsx';

interface StatisticsPanelProps {
  analysis: GeminiAnalysisResult | null;
  fallbackAnalysis: GeminiAnalysisResult | null;
  isAnalyzing: boolean;
  statusMessage: string;
  errorMessage: string | null;
  onRetry: () => void;
}

export function StatisticsPanel({
  analysis,
  fallbackAnalysis,
  isAnalyzing,
  statusMessage,
  errorMessage,
  onRetry,
}: StatisticsPanelProps) {
  const displayData = analysis ?? fallbackAnalysis;

  if (isAnalyzing && !displayData) {
    return (
      <div className="space-y-4">
        <AnalysisLoadingBanner statusMessage={statusMessage} />
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-lg border border-slate-200 bg-white" />
        ))}
      </div>
    );
  }

  if (!displayData) {
    return null;
  }

  return (
    <div className="space-y-6">
      {isAnalyzing && <AnalysisLoadingBanner statusMessage={statusMessage} />}

      {errorMessage && (
        <AnalysisErrorBanner
          errorMessage={errorMessage}
          isAnalyzing={isAnalyzing}
          onRetry={onRetry}
          contextNote="Showing rule-based statistical tests derived from your column types."
        />
      )}

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Recommended Statistical &amp; Analytical Techniques
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Hypothesis tests, dependency checks, decomposition methods, and diagnostic procedures mapped to exact columns.
          </p>
        </div>

        <div className="divide-y divide-slate-200">
          {displayData.statisticalTechniques.map((item, idx) => (
            <div key={idx} className="grid grid-cols-1 gap-5 p-5 lg:grid-cols-12">
              <div className="lg:col-span-4 space-y-1.5">
                <p className="text-xs font-medium text-blue-700">{item.category}</p>
                <h3 className="text-base font-semibold text-slate-900">{item.technique}</h3>
                <p className="font-mono text-xs text-slate-600 break-words">
                  Columns: {item.applicableColumns.join(', ')}
                </p>
              </div>
              <div className="lg:col-span-4 space-y-1">
                <p className="text-xs font-semibold text-slate-700">Analytical Purpose</p>
                <p className="text-sm leading-relaxed text-slate-600">{item.purpose}</p>
              </div>
              <div className="lg:col-span-4 space-y-1">
                <p className="text-xs font-semibold text-slate-700">Interpretation Guide</p>
                <p className="text-sm leading-relaxed text-slate-600">{item.interpretationGuide}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
