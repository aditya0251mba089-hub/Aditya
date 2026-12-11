import React, { useState } from 'react';
import { Upload, FileSpreadsheet, ArrowRight, AlertCircle } from 'lucide-react';
import { SAMPLE_DATASETS, type SampleDatasetSpec } from '../lib/sampleDatasets.ts';

interface UploadStageProps {
  onFileSelected: (file: File) => void;
  onSampleSelected: (sample: SampleDatasetSpec) => void;
  isParsing: boolean;
  errorMessage: string | null;
}

export function UploadStage({
  onFileSelected,
  onSampleSelected,
  isParsing,
  errorMessage,
}: UploadStageProps) {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onFileSelected(file);
      e.target.value = '';
    }
  };

  return (
    <div className="mx-auto max-w-[1360px] px-6 py-12">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between space-y-8">
          <div className="space-y-4">
            <p className="text-sm font-medium text-blue-700">
              Dataset Intelligence &amp; Algorithm Selection
            </p>
            <h1 className="max-w-2xl text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl [text-wrap:balance]">
              Examine raw tabular datasets and identify the strongest modeling strategy.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-slate-600">
              Upload any CSV or Excel workbook to profile column types, missingness, distributions, and correlations, then generate dynamically ranked machine learning algorithms and statistical workflows tailored to your data.
            </p>
          </div>

          <label
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`group flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-8 py-14 text-center transition-colors ${
              isDragging
                ? 'border-blue-600 bg-blue-50/60'
                : 'border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50/60'
            }`}
          >
            <input
              type="file"
              accept=".csv,.tsv,.xlsx,.xls,.xlsm,.ods"
              onChange={handleInputChange}
              disabled={isParsing}
              className="sr-only"
            />
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 transition-colors group-hover:border-blue-200 group-hover:bg-blue-50 group-hover:text-blue-700">
              <Upload className="h-5 w-5" />
            </div>
            <p className="text-base font-semibold text-slate-900">
              {isParsing ? 'Parsing dataset structure...' : 'Drop a CSV or Excel file here, or click to browse'}
            </p>
            <p className="mt-1.5 text-sm text-slate-500">
              Supports .csv, .xlsx, and .xls workbooks including multi-sheet files
            </p>
          </label>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
          <div>
            <div className="border-b border-slate-200 pb-4">
              <h2 className="text-base font-semibold text-slate-900">
                Sample Datasets
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Load a benchmark dataset to test schema profiling and dynamic model ranking immediately.
              </p>
            </div>

            <div className="divide-y divide-slate-200">
              {SAMPLE_DATASETS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  disabled={isParsing}
                  onClick={() => onSampleSelected(sample)}
                  className="group flex w-full items-center justify-between gap-4 py-4 text-left transition-colors hover:bg-slate-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-blue-700" />
                      <span className="truncate text-sm font-semibold text-slate-900">
                        {sample.title}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 font-mono">
                      {sample.fileName}
                    </p>
                    <p className="text-xs text-slate-600">
                      {sample.subtitle}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-700" />
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 border-t border-slate-200 pt-4 text-xs leading-relaxed text-slate-500">
            Files are parsed in your browser. Only statistical column profiles, quality flags, and representative sample rows are sent to the analysis endpoint.
          </div>
        </div>
      </div>

      <div className="mt-12 grid grid-cols-1 gap-6 border-t border-slate-200 pt-10 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <p className="text-xs font-mono font-medium text-slate-400 tabular-nums">01</p>
          <h3 className="text-sm font-semibold text-slate-900">Schema &amp; Type Inference</h3>
          <p className="text-sm leading-relaxed text-slate-600">
            Detects continuous, discrete, categorical, boolean, datetime, text, and identifier columns automatically.
          </p>
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-mono font-medium text-slate-400 tabular-nums">02</p>
          <h3 className="text-sm font-semibold text-slate-900">Quality &amp; Preprocessing Audit</h3>
          <p className="text-sm leading-relaxed text-slate-600">
            Surfaces missingness, duplicate rows, skewness, outliers, leakage risks, and ordered cleaning steps.
          </p>
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-mono font-medium text-slate-400 tabular-nums">03</p>
          <h3 className="text-sm font-semibold text-slate-900">Unconstrained Model Ranking</h3>
          <p className="text-sm leading-relaxed text-slate-600">
            Identifies analytical objectives, targets, and features, then ranks the strongest ML algorithms with justification.
          </p>
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-mono font-medium text-slate-400 tabular-nums">04</p>
          <h3 className="text-sm font-semibold text-slate-900">Statistics &amp; Business Impact</h3>
          <p className="text-sm leading-relaxed text-slate-600">
            Recommends targeted statistical tests alongside real business applications, expected outcomes, and risks.
          </p>
        </div>
      </div>
    </div>
  );
}
