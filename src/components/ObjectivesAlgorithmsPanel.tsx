import { useState } from 'react';
import { Award, Check } from 'lucide-react';
import type { GeminiAnalysisResult } from '../types/dataset.ts';
import { AnalysisErrorBanner, AnalysisLoadingBanner } from './AnalysisStatusBanner.tsx';

interface ObjectivesAlgorithmsPanelProps {
  analysis: GeminiAnalysisResult | null;
  fallbackAnalysis: GeminiAnalysisResult | null;
  isAnalyzing: boolean;
  statusMessage: string;
  errorMessage: string | null;
  onRetry: () => void;
}

export function ObjectivesAlgorithmsPanel({
  analysis,
  fallbackAnalysis,
  isAnalyzing,
  statusMessage,
  errorMessage,
  onRetry,
}: ObjectivesAlgorithmsPanelProps) {
  const [selectedObjectiveIdx, setSelectedObjectiveIdx] = useState(0);
  const displayData = analysis ?? fallbackAnalysis;

  if (isAnalyzing && !displayData) {
    return (
      <div className="space-y-6">
        <AnalysisLoadingBanner statusMessage={statusMessage} />
        <div className="h-14 animate-pulse rounded-lg border border-slate-200 bg-white" />
        <div className="h-48 animate-pulse rounded-lg border border-slate-200 bg-white" />
        <div className="h-72 animate-pulse rounded-lg border border-slate-200 bg-white" />
      </div>
    );
  }

  if (!displayData || displayData.analyticalObjectives.length === 0) {
    return (
      <div className="space-y-6">
        {errorMessage && (
          <AnalysisErrorBanner
            errorMessage={errorMessage}
            isAnalyzing={isAnalyzing}
            onRetry={onRetry}
            contextNote="Unable to infer candidate objectives for this schema."
          />
        )}
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          No analytical objectives have been generated yet.
        </div>
      </div>
    );
  }

  const safeIdx = Math.min(selectedObjectiveIdx, displayData.analyticalObjectives.length - 1);
  const objective = displayData.analyticalObjectives[safeIdx];

  return (
    <div className="space-y-8">
      {isAnalyzing && <AnalysisLoadingBanner statusMessage={statusMessage} />}

      {errorMessage && (
        <AnalysisErrorBanner
          errorMessage={errorMessage}
          isAnalyzing={isAnalyzing}
          onRetry={onRetry}
          contextNote="Showing rule-based baseline objectives and model families inferred from your column types."
        />
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {analysis ? 'Discovered Analytical Objectives' : 'Rule-Based Baseline Objectives'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Select an objective to examine its target variable, input features, best algorithm justification, and ranked candidates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {displayData.analyticalObjectives.map((obj, idx) => (
            <button
              key={obj.id || idx}
              type="button"
              onClick={() => setSelectedObjectiveIdx(idx)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                safeIdx === idx
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {String(idx + 1).padStart(2, '0')}. {obj.taskType}
            </button>
          ))}
        </div>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-6">
        <div className="border-b border-slate-200 pb-5">
          <p className="text-xs font-medium text-blue-700">
            {objective.taskType} · Objective {safeIdx + 1} of {displayData.analyticalObjectives.length}
          </p>
          <h3 className="mt-1 text-xl font-bold tracking-tight text-slate-900">
            {objective.title}
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {objective.businessImpactSummary}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-2">
            <p className="text-xs font-semibold text-slate-500">Target Variable</p>
            <p className="font-mono text-sm font-semibold text-slate-900">
              {objective.targetVariable}
            </p>
            <p className="text-xs leading-relaxed text-slate-600">
              {objective.targetRationale}
            </p>
          </div>

          <div className="lg:col-span-5 space-y-2 border-t border-slate-200 pt-4 lg:border-t-0 lg:border-l lg:pl-6 lg:pt-0">
            <p className="text-xs font-semibold text-slate-500">
              Relevant Input Variables ({objective.relevantInputVariables.length})
            </p>
            <p className="font-mono text-xs leading-relaxed text-slate-800">
              {objective.relevantInputVariables.join(', ')}
            </p>
            {objective.excludedVariablesWithReason.length > 0 && (
              <div className="pt-2">
                <p className="text-xs font-semibold text-slate-500">Excluded Variables</p>
                <ul className="mt-1 space-y-1 text-xs text-slate-600">
                  {objective.excludedVariablesWithReason.map((ex, i) => (
                    <li key={i}>{ex}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="lg:col-span-3 space-y-2 border-t border-slate-200 pt-4 lg:border-t-0 lg:border-l lg:pl-6 lg:pt-0">
            <p className="text-xs font-semibold text-slate-500">Evaluation Metrics</p>
            <ul className="space-y-1.5 text-xs font-medium text-slate-800">
              {objective.evaluationMetrics.map((metric, i) => (
                <li key={i} className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                  <span>{metric}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-blue-200 bg-blue-50/40 p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2 lg:max-w-3xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-800">
              <Award className="h-4 w-4 shrink-0" />
              <span>Best-Suited Algorithm for This Objective</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h3 className="text-xl font-bold text-slate-900">
                {objective.bestAlgorithm.name}
              </h3>
              <span className="text-xs font-medium text-slate-600">
                · {objective.bestAlgorithm.family}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-slate-700">
              {objective.bestAlgorithm.justification}
            </p>
            <p className="pt-1 text-sm leading-relaxed text-slate-700">
              <span className="font-semibold text-slate-900">Why It Outperforms Alternatives: </span>
              {objective.bestAlgorithm.whyItOutperformsAlternatives}
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 p-5">
          <h3 className="text-base font-semibold text-slate-900">
            Ranked Algorithm Candidates
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Selected and ranked for this dataset&apos;s feature types, sample size, and distributional properties.
          </p>
        </div>

        <div className="divide-y divide-slate-200">
          {objective.rankedAlgorithms
            .slice()
            .sort((a, b) => a.rank - b.rank)
            .map((alg) => (
              <div key={`${alg.rank}-${alg.name}`} className="p-5 space-y-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-baseline sm:justify-between">
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-sm font-bold text-blue-700 tabular-nums">
                      #{alg.rank}
                    </span>
                    <h4 className="text-base font-semibold text-slate-900">{alg.name}</h4>
                    <span className="text-xs text-slate-500">· {alg.family}</span>
                  </div>
                  <p className="font-mono text-xs text-slate-600">
                    Focus: {alg.keyHyperparametersOrConfig}
                  </p>
                </div>

                <p className="text-sm leading-relaxed text-slate-700">{alg.fitRationale}</p>

                <div className="grid grid-cols-1 gap-4 pt-1 md:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-700">Strengths for This Dataset</p>
                    <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-slate-600">
                      {alg.strengthsForDataset.map((s, idx) => (
                        <li key={idx}>• {s}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-700">Trade-offs &amp; Risks</p>
                    <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-slate-600">
                      {alg.tradeoffsAndRisks.map((t, idx) => (
                        <li key={idx}>• {t}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ))}
        </div>
      </section>
    </div>
  );
}
