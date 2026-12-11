import type { DatasetProfile, GeminiAnalysisResult } from '../types/dataset.ts';

const STORAGE_KEY = 'strataml_analysis_cache_v1';
const MAX_ENTRIES = 15;

const memoryCache = new Map<string, GeminiAnalysisResult>();

export function buildAnalysisCacheKey(
  profile: DatasetProfile,
  preferredTargetColumn: string,
  businessContext: string,
): string {
  const datasetPart = `${profile.fileName}::${profile.activeSheet}::${profile.rowCount}x${profile.columnCount}`;
  const targetPart = preferredTargetColumn.trim().toLowerCase() || '__auto__';
  const contextPart = businessContext.trim().toLowerCase().replace(/\s+/g, ' ') || '__default__';
  return `${datasetPart}||${targetPart}||${contextPart}`;
}

function readPersistedStore(): Record<string, GeminiAnalysisResult> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, GeminiAnalysisResult>;
    }
    return {};
  } catch {
    return {};
  }
}

function writePersistedStore(store: Record<string, GeminiAnalysisResult>): void {
  try {
    const entries = Object.entries(store);
    const trimmed = entries.slice(-MAX_ENTRIES);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(trimmed)));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

export function getCachedAnalysis(key: string): GeminiAnalysisResult | null {
  const inMemory = memoryCache.get(key);
  if (inMemory) {
    return { ...inMemory, cached: true };
  }

  const persisted = readPersistedStore();
  const hit = persisted[key];
  if (hit) {
    memoryCache.set(key, hit);
    return { ...hit, cached: true };
  }

  return null;
}

export function setCachedAnalysis(key: string, result: GeminiAnalysisResult): void {
  const cleanResult: GeminiAnalysisResult = { ...result, cached: false };
  memoryCache.set(key, cleanResult);

  if (memoryCache.size > MAX_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey !== undefined) {
      memoryCache.delete(oldestKey);
    }
  }

  const persisted = readPersistedStore();
  persisted[key] = cleanResult;
  writePersistedStore(persisted);
}
