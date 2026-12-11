import { AlertCircle, Loader2 } from 'lucide-react';

interface AnalysisErrorBannerProps {
  errorMessage: string;
  isAnalyzing: boolean;
  onRetry: () => void;
  contextNote: string;
}

export function AnalysisErrorBanner({
  errorMessage,
  isAnalyzing,
  onRetry,
  contextNote,
}: AnalysisErrorBannerProps) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        <div>
          <p className="font-medium">{errorMessage}</p>
          <p className="mt-0.5 text-xs text-amber-800">{contextNote}</p>
        </div>
      </div>
      <button
        type="button"
        disabled={isAnalyzing}
        onClick={onRetry}
        className="rounded-lg bg-amber-800 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-amber-900 disabled:cursor-not-allowed disabled:opacity-50 shrink-0 self-start sm:self-auto"
      >
        {isAnalyzing ? 'Retrying...' : 'Retry Analysis'}
      </button>
    </div>
  );
}

export function AnalysisLoadingBanner({ statusMessage }: { statusMessage: string }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-blue-200 bg-blue-50/70 px-5 py-3.5 text-xs font-medium text-blue-800">
      <Loader2 className="h-4 w-4 animate-spin shrink-0" />
      <span>{statusMessage}</span>
    </div>
  );
}
