import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Download, Loader2, RefreshCw, AlertCircle } from 'lucide-react';
import { TopBar, type WorkspaceTab } from './components/TopBar.tsx';
import { UploadStage } from './components/UploadStage.tsx';
import { SchemaExplorer } from './components/SchemaExplorer.tsx';
import { QualityPrepPanel } from './components/QualityPrepPanel.tsx';
import { ObjectivesAlgorithmsPanel } from './components/ObjectivesAlgorithmsPanel.tsx';
import { StatisticsPanel } from './components/StatisticsPanel.tsx';
import { BusinessImpactPanel } from './components/BusinessImpactPanel.tsx';
import {
  parseCsvText,
  parseDatasetFile,
  profileDataset,
  type ParsedWorkbookData,
} from './lib/datasetProfiler.ts';
import type { SampleDatasetSpec } from './lib/sampleDatasets.ts';
import { downloadAnalysisMarkdown } from './lib/exportReport.ts';
import {
  buildAnalysisCacheKey,
  getCachedAnalysis,
  setCachedAnalysis,
} from './lib/analysisCache.ts';
import { buildHeuristicFallback } from './lib/heuristicFallback.ts';
import type {
  AnalysisStreamEvent,
  DatasetProfile,
  GeminiAnalysisResult,
} from './types/dataset.ts';

const MOBILE_TABS: { id: WorkspaceTab; label: string }[] = [
  { id: 'schema', label: 'Schema' },
  { id: 'quality', label: 'Quality & Prep' },
  { id: 'objectives', label: 'Algorithms' },
  { id: 'statistics', label: 'Statistics' },
  { id: 'business', label: 'Business Impact' },
];

function sanitizeFriendlyError(raw: unknown): string {
  const msg = raw instanceof Error ? raw.message : typeof raw === 'string' ? raw : '';
  const trimmed = msg.trim();
  if (!trimmed) {
    return 'The AI service is temporarily busy. Please try again in a minute.';
  }
  // Never expose raw JSON payloads, HTML pages, or stack traces
  if (
    trimmed.startsWith('{') ||
    trimmed.startsWith('[') ||
    trimmed.startsWith('<') ||
    trimmed.includes('"error"') ||
    trimmed.includes('at ')
  ) {
    return 'The AI service is temporarily busy. Please try again in a minute.';
  }
  if (
    trimmed.includes('API key') ||
    trimmed.includes('Settings > Secrets') ||
    trimmed.includes('Invalid dataset profile') ||
    trimmed.includes('maximum supported width')
  ) {
    return trimmed;
  }
  return trimmed;
}

function buildCompactRequestPayload(
  targetProfile: DatasetProfile,
  contextText: string,
  targetColumn: string,
) {
  const { previewRows, ...profileWithoutRows } = targetProfile;
  const compactColumns = profileWithoutRows.columns.slice(0, 100).map((col) => ({
    ...col,
    sampleValues: col.sampleValues.slice(0, 3).map((v) => (v.length > 60 ? `${v.slice(0, 57)}...` : v)),
    topCategories: col.topCategories?.slice(0, 4),
  }));

  const compactSampleRows = previewRows.slice(0, 15).map((row) => {
    const clean: Record<string, string | number | boolean | null> = {};
    for (const [k, v] of Object.entries(row)) {
      if (typeof v === 'string' && v.length > 80) {
        clean[k] = `${v.slice(0, 77)}...`;
      } else {
        clean[k] = v;
      }
    }
    return clean;
  });

  return {
    profile: {
      ...profileWithoutRows,
      columns: compactColumns,
      topCorrelations: profileWithoutRows.topCorrelations.slice(0, 10),
      deterministicFlags: profileWithoutRows.deterministicFlags.slice(0, 15),
    },
    sampleRows: compactSampleRows,
    businessContext: contextText.trim() || undefined,
    preferredTargetColumn: targetColumn.trim() || undefined,
  };
}

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const requestIdRef = useRef(0);
  const inFlightRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [parsedWorkbook, setParsedWorkbook] = useState<ParsedWorkbookData | null>(null);
  const [profile, setProfile] = useState<DatasetProfile | null>(null);
  const [analysis, setAnalysis] = useState<GeminiAnalysisResult | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('schema');
  const [isParsing, setIsParsing] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>(
    'Analyzing dataset structure, quality risks, and candidate algorithms...',
  );
  const [parseError, setParseError] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [businessContext, setBusinessContext] = useState('');
  const [preferredTargetColumn, setPreferredTargetColumn] = useState('');

  const fallbackAnalysis = useMemo(() => {
    if (!profile || !analysisError || analysis) return null;
    return buildHeuristicFallback(profile, preferredTargetColumn);
  }, [profile, analysisError, analysis, preferredTargetColumn]);

  const runGeminiAnalysis = useCallback(
    async (
      targetProfile: DatasetProfile,
      contextText: string,
      targetColumn: string,
      options?: { bypassCache?: boolean; allowPreempt?: boolean },
    ) => {
      // Prevent duplicate concurrent requests from repeated button clicks
      if (inFlightRef.current && !options?.allowPreempt) {
        return;
      }

      const cacheKey = buildAnalysisCacheKey(targetProfile, targetColumn, contextText);
      if (!options?.bypassCache) {
        const cachedHit = getCachedAnalysis(cacheKey);
        if (cachedHit) {
          setAnalysis(cachedHit);
          setAnalysisError(null);
          setStatusMessage('Loaded analysis from cache.');
          return;
        }
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const currentRequestId = ++requestIdRef.current;
      inFlightRef.current = true;
      setIsAnalyzing(true);
      setAnalysisError(null);
      setStatusMessage('Examining dataset profile and ranking candidate algorithms...');

      try {
        const compactPayload = buildCompactRequestPayload(
          targetProfile,
          contextText,
          targetColumn,
        );

        const response = await fetch('/api/analyze', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/x-ndjson',
          },
          body: JSON.stringify(compactPayload),
          signal: controller.signal,
        });

        if (currentRequestId !== requestIdRef.current) return;

        const contentType = response.headers.get('content-type') ?? '';
        if (!response.ok && !contentType.includes('application/x-ndjson')) {
          let errMsg = 'The AI service is temporarily busy. Please try again in a minute.';
          try {
            const errJson = await response.json();
            if (errJson && typeof errJson.error === 'string') {
              errMsg = sanitizeFriendlyError(errJson.error);
            }
          } catch {
            // Keep friendly default message
          }
          throw new Error(errMsg);
        }

        if (contentType.includes('application/x-ndjson') && response.body) {
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let finalResult: GeminiAnalysisResult | null = null;
          let streamError: string | null = null;

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (currentRequestId !== requestIdRef.current) {
              reader.cancel().catch(() => undefined);
              return;
            }
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed) continue;
              let evt: AnalysisStreamEvent;
              try {
                evt = JSON.parse(trimmed) as AnalysisStreamEvent;
              } catch {
                continue;
              }

              if (evt.type === 'status' || evt.type === 'retry' || evt.type === 'fallback') {
                setStatusMessage(evt.message);
              } else if (evt.type === 'result') {
                finalResult = evt.data;
              } else if (evt.type === 'error') {
                streamError = sanitizeFriendlyError(evt.message);
              }
            }
          }

          if (buffer.trim()) {
            try {
              const evt = JSON.parse(buffer.trim()) as AnalysisStreamEvent;
              if (evt.type === 'result') finalResult = evt.data;
              if (evt.type === 'error') streamError = sanitizeFriendlyError(evt.message);
            } catch {
              // Ignore trailing incomplete chunk
            }
          }

          if (streamError) {
            throw new Error(streamError);
          }
          if (!finalResult) {
            throw new Error('The AI service is temporarily busy. Please try again in a minute.');
          }

          setCachedAnalysis(cacheKey, finalResult);
          setAnalysis(finalResult);
        } else {
          const data = (await response.json()) as GeminiAnalysisResult;
          setCachedAnalysis(cacheKey, data);
          setAnalysis(data);
        }
      } catch (err: unknown) {
        if (currentRequestId !== requestIdRef.current) return;
        if (err instanceof Error && err.name === 'AbortError') return;
        setAnalysis(null);
        setAnalysisError(sanitizeFriendlyError(err));
      } finally {
        if (currentRequestId === requestIdRef.current) {
          inFlightRef.current = false;
          setIsAnalyzing(false);
        }
      }
    },
    [],
  );

  const activateParsedWorkbook = useCallback(
    (parsed: ParsedWorkbookData, sheetName?: string) => {
      const profiled = profileDataset(parsed, sheetName);
      setParsedWorkbook(parsed);
      setProfile(profiled);
      setAnalysis(null);
      setAnalysisError(null);
      setPreferredTargetColumn('');
      setActiveTab('schema');
      void runGeminiAnalysis(profiled, '', '', { allowPreempt: true });
    },
    [runGeminiAnalysis],
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      setIsParsing(true);
      setParseError(null);
      try {
        const parsed = await parseDatasetFile(file);
        activateParsedWorkbook(parsed);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unable to parse the selected file.';
        setParseError(msg);
      } finally {
        setIsParsing(false);
      }
    },
    [activateParsedWorkbook],
  );

  const handleSampleSelected = useCallback(
    (sample: SampleDatasetSpec) => {
      setIsParsing(true);
      setParseError(null);
      try {
        const csvText = sample.csvGenerator();
        const parsed = parseCsvText(csvText, sample.fileName);
        activateParsedWorkbook(parsed);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unable to load sample dataset.';
        setParseError(msg);
      } finally {
        setIsParsing(false);
      }
    },
    [activateParsedWorkbook],
  );

  const handleSheetChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    if (!parsedWorkbook) return;
    const nextSheet = e.target.value;
    try {
      setParseError(null);
      activateParsedWorkbook(parsedWorkbook, nextSheet);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not read selected worksheet.';
      setParseError(msg);
    }
  };

  const handleTriggerFileBrowse = () => {
    fileInputRef.current?.click();
  };

  const handleHiddenFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleFileSelected(file);
      e.target.value = '';
    }
  };

  const handleResetToUpload = () => {
    abortControllerRef.current?.abort();
    requestIdRef.current++;
    inFlightRef.current = false;
    setParsedWorkbook(null);
    setProfile(null);
    setAnalysis(null);
    setParseError(null);
    setAnalysisError(null);
    setIsAnalyzing(false);
    setBusinessContext('');
    setPreferredTargetColumn('');
    setActiveTab('schema');
  };

  const handleRunAnalysisSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || isAnalyzing || inFlightRef.current) return;
    void runGeminiAnalysis(profile, businessContext, preferredTargetColumn);
  };

  const handleRetryAnalysis = () => {
    if (!profile || isAnalyzing || inFlightRef.current) return;
    void runGeminiAnalysis(profile, businessContext, preferredTargetColumn, {
      bypassCache: true,
    });
  };

  const effectiveAnalysis = analysis ?? fallbackAnalysis;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.tsv,.xlsx,.xls,.xlsm,.ods"
        onChange={handleHiddenFileChange}
        className="sr-only"
        aria-label="Upload CSV or Excel dataset"
      />

      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        hasDataset={profile !== null}
        onUploadClick={handleTriggerFileBrowse}
        onResetToUpload={handleResetToUpload}
      />

      {!profile ? (
        <main>
          <UploadStage
            onFileSelected={handleFileSelected}
            onSampleSelected={handleSampleSelected}
            isParsing={isParsing}
            errorMessage={parseError}
          />
        </main>
      ) : (
        <main className="mx-auto max-w-[1360px] px-6 py-8 space-y-6">
          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <h1 className="truncate font-mono text-base font-semibold text-slate-900">
                    {profile.fileName}
                  </h1>
                  <span className="text-xs text-slate-400">·</span>
                  <span className="text-xs font-medium text-slate-600 tabular-nums">
                    {profile.rowCount.toLocaleString()} rows × {profile.columnCount} columns
                  </span>
                  <span className="text-xs text-slate-400">·</span>
                  <span className="text-xs text-slate-500">
                    {(profile.fileSizeBytes / 1024).toFixed(1)} KB
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                  {isAnalyzing ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-blue-700">
                      <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                      <span>{statusMessage}</span>
                    </span>
                  ) : analysis ? (
                    <span>
                      Domain:{' '}
                      <strong className="font-medium text-slate-900">
                        {analysis.datasetCharacterization.inferredDomain}
                      </strong>
                      {' · '}
                      {analysis.analyticalObjectives.length} analytical objectives
                      {' · '}
                      <span className="font-mono text-slate-500">{analysis.modelUsed}</span>
                      {analysis.cached && (
                        <span className="text-slate-500"> · Served from cache</span>
                      )}
                    </span>
                  ) : analysisError ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-amber-800">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                      <span>{analysisError} Showing local rule-based baseline insights.</span>
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                {profile.sheetNames.length > 1 && (
                  <label className="flex items-center gap-2 text-xs text-slate-600">
                    <span>Sheet:</span>
                    <select
                      value={profile.activeSheet}
                      onChange={handleSheetChange}
                      disabled={isAnalyzing}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none disabled:opacity-50"
                    >
                      {profile.sheetNames.map((sheet) => (
                        <option key={sheet} value={sheet}>
                          {sheet}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {effectiveAnalysis && (
                  <button
                    type="button"
                    onClick={() => downloadAnalysisMarkdown(profile, effectiveAnalysis)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export Report
                  </button>
                )}
              </div>
            </div>

            <form
              onSubmit={handleRunAnalysisSubmit}
              className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-4 md:grid-cols-12 md:items-end"
            >
              <div className="md:col-span-6">
                <label
                  htmlFor="business-context-input"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Business Objective or Analytical Focus (Optional)
                </label>
                <input
                  id="business-context-input"
                  type="text"
                  value={businessContext}
                  onChange={(e) => setBusinessContext(e.target.value)}
                  disabled={isAnalyzing}
                  placeholder="e.g., Predict 90-day churn risk, forecast weekly SKU demand, segment high-value accounts..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none disabled:bg-slate-50"
                />
              </div>

              <div className="md:col-span-4">
                <label
                  htmlFor="target-column-select"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Target Variable Steering (Optional)
                </label>
                <select
                  id="target-column-select"
                  value={preferredTargetColumn}
                  onChange={(e) => setPreferredTargetColumn(e.target.value)}
                  disabled={isAnalyzing}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-50"
                >
                  <option value="">Auto-discover all viable objectives</option>
                  {profile.columns.map((col) => (
                    <option key={col.name} value={col.name}>
                      {col.name} ({col.inferredType})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={isAnalyzing}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-900 bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />
                  {isAnalyzing ? 'Analyzing...' : 'Run AI Analysis'}
                </button>
              </div>
            </form>
          </div>

          <div className="flex md:hidden items-center gap-1 overflow-x-auto rounded-lg bg-slate-200/70 p-1">
            {MOBILE_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {parseError && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{parseError}</span>
            </div>
          )}

          {analysisError && activeTab === 'schema' && (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <p className="font-medium">{analysisError}</p>
                  <p className="mt-0.5 text-xs text-amber-800">
                    All local data profiling, statistics, and rule-based algorithm suggestions remain available across tabs.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={handleRetryAnalysis}
                className="rounded-lg bg-amber-800 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-amber-900 disabled:cursor-not-allowed disabled:opacity-50 shrink-0 self-start sm:self-auto"
              >
                {isAnalyzing ? 'Retrying...' : 'Retry Analysis'}
              </button>
            </div>
          )}

          {activeTab === 'schema' && (
            <SchemaExplorer
              profile={profile}
              analysis={effectiveAnalysis}
              isAnalyzing={isAnalyzing}
            />
          )}

          {activeTab === 'quality' && (
            <QualityPrepPanel
              profile={profile}
              analysis={analysis}
              fallbackAnalysis={fallbackAnalysis}
              isAnalyzing={isAnalyzing}
              statusMessage={statusMessage}
              errorMessage={analysisError}
              onRetry={handleRetryAnalysis}
            />
          )}

          {activeTab === 'objectives' && (
            <ObjectivesAlgorithmsPanel
              analysis={analysis}
              fallbackAnalysis={fallbackAnalysis}
              isAnalyzing={isAnalyzing}
              statusMessage={statusMessage}
              errorMessage={analysisError}
              onRetry={handleRetryAnalysis}
            />
          )}

          {activeTab === 'statistics' && (
            <StatisticsPanel
              analysis={analysis}
              fallbackAnalysis={fallbackAnalysis}
              isAnalyzing={isAnalyzing}
              statusMessage={statusMessage}
              errorMessage={analysisError}
              onRetry={handleRetryAnalysis}
            />
          )}

          {activeTab === 'business' && (
            <BusinessImpactPanel
              analysis={analysis}
              fallbackAnalysis={fallbackAnalysis}
              isAnalyzing={isAnalyzing}
              statusMessage={statusMessage}
              errorMessage={analysisError}
              onRetry={handleRetryAnalysis}
            />
          )}
        </main>
      )}
    </div>
  );
}
