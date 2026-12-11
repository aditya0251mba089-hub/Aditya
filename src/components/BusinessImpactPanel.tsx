import type { GeminiAnalysisResult } from '../types/dataset.ts';
import { AnalysisErrorBanner, AnalysisLoadingBanner } from './AnalysisStatusBanner.tsx';

interface BusinessImpactPanelProps {
  analysis: GeminiAnalysisResult | null;
  fallbackAnalysis: GeminiAnalysisResult | null;
  isAnalyzing: boolean;
  statusMessage: string;
  errorMessage: string | null;
  onRetry: () => void;
}

export function BusinessImpactPanel({
  analysis,
  fallbackAnalysis,
  isAnalyzing,
  statusMessage,
  errorMessage,
  onRetry,
}: BusinessImpactPanelProps) {
  const displayData = analysis ?? fallbackAnalysis;

  if (isAnalyzing && !displayData) {
    return (
      <div className="space-y-6">
        <AnalysisLoadingBanner statusMessage={statusMessage} />
        <div className="h-44 animate-pulse rounded-lg border border-slate-200 bg-white" />
        <div className="h-44 animate-pulse rounded-lg border border-slate-200 bg-white" />
      </div>
    );
  }

  if (!displayData) {
    return null;
  }

  const { businessApplications, expectedOutcomes, limitationsAndRisks } =
    displayData.businessInsightsAndLimitations;

  return (
    <div className="space-y-8">
      {isAnalyzing && <AnalysisLoadingBanner statusMessage={statusMessage} />}

      {errorMessage && (
        <AnalysisErrorBanner
          errorMessage={errorMessage}
          isAnalyzing={isAnalyzing}
          onRetry={onRetry}
          contextNote="Showing baseline governance considerations and expected workflow framing."
        />
      )}

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Business Applications &amp; Decision Workflows
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            How the recommended models and statistical analyses translate into operational decisions.
          </p>
        </div>
        <div className="divide-y divide-slate-200">
          {businessApplications.map((app, idx) => (
            <div key={idx} className="grid grid-cols-1 gap-5 p-5 lg:grid-cols-12">
              <div className="lg:col-span-4 space-y-1">
                <h3 className="text-sm font-semibold text-slate-900">{app.useCase}</h3>
                <p className="text-xs text-slate-500">Stakeholders: {app.stakeholders}</p>
              </div>
              <div className="lg:col-span-4 space-y-1">
                <p className="text-xs font-semibold text-slate-700">Decision Supported</p>
                <p className="text-sm leading-relaxed text-slate-600">{app.decisionSupported}</p>
              </div>
              <div className="lg:col-span-4 space-y-1">
                <p className="text-xs font-semibold text-slate-700">Operational Workflow</p>
                <p className="text-sm leading-relaxed text-slate-600">{app.operationalWorkflow}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Expected Outcomes &amp; Value Measurement
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Anticipated analytical outcomes and how to validate business lift in production.
          </p>
        </div>
        <div className="grid grid-cols-1 divide-y divide-slate-200 md:grid-cols-2 md:divide-y-0 md:gap-px md:bg-slate-200">
          {expectedOutcomes.map((item, idx) => (
            <div key={idx} className="bg-white p-5 space-y-2">
              <p className="text-xs font-medium text-blue-700">{item.valueDriver}</p>
              <h3 className="text-sm font-semibold text-slate-900">{item.outcome}</h3>
              <p className="text-xs leading-relaxed text-slate-600">
                <span className="font-medium text-slate-800">Measurement: </span>
                {item.measurementApproach}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Methodological &amp; Data Limitations
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Critical assumptions, biases, leakage hazards, and governance safeguards to address before deployment.
          </p>
        </div>
        <div className="divide-y divide-slate-200">
          {limitationsAndRisks.map((risk, idx) => (
            <div key={idx} className="grid grid-cols-1 gap-5 p-5 lg:grid-cols-12">
              <div className="lg:col-span-4 space-y-1">
                <p className="text-xs font-medium text-amber-700">{risk.category}</p>
                <h3 className="text-sm font-semibold text-slate-900">{risk.riskTitle}</h3>
              </div>
              <div className="lg:col-span-4 space-y-1">
                <p className="text-xs font-semibold text-slate-700">Limitation / Risk</p>
                <p className="text-sm leading-relaxed text-slate-600">{risk.description}</p>
              </div>
              <div className="lg:col-span-4 space-y-1">
                <p className="text-xs font-semibold text-slate-700">Recommended Mitigation</p>
                <p className="text-sm leading-relaxed text-slate-600">{risk.mitigation}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
