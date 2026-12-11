import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type {
  ColumnProfile,
  CorrelationPair,
  DatasetProfile,
  DatasetQualityFlag,
  DatetimeStats,
  InferredColumnType,
  NumericStats,
  TextStats,
  TopCategory,
} from '../types/dataset.ts';

const MISSING_TOKENS = new Set(['', 'na', 'n/a', 'null', 'nan', 'none', 'nil', 'undefined', '-']);

export interface ParsedWorkbookData {
  fileName: string;
  fileFormat: 'csv' | 'excel';
  fileSizeBytes: number;
  sheetNames: string[];
  workbook?: XLSX.WorkBook;
  csvRows?: Record<string, unknown>[];
  csvHeaders?: string[];
}

function isMissingValue(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'number') return Number.isNaN(val);
  if (typeof val === 'string') {
    return MISSING_TOKENS.has(val.trim().toLowerCase());
  }
  return false;
}

function parseNumericCandidate(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  // Avoid misclassifying zip codes / IDs with leading zero like "00123"
  if (/^0\d+$/.test(trimmed)) return null;
  // Strip common currency symbols and thousands separators carefully
  const cleaned = trimmed.replace(/^[$€£¥]\s*/, '').replace(/,/g, '').replace(/%$/, '');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function parseBooleanCandidate(val: unknown): boolean | null {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const low = val.trim().toLowerCase();
    if (low === 'true' || low === 'yes' || low === 'y') return true;
    if (low === 'false' || low === 'no' || low === 'n') return false;
  }
  return null;
}

function parseDateCandidate(val: unknown): number | null {
  if (val instanceof Date) {
    const t = val.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (trimmed.length < 6 || trimmed.length > 40) return null;
  // Must contain a date separator or month token so plain numbers aren't parsed as dates
  if (!/[-/:T]/.test(trimmed) && !/[a-zA-Z]{3}/.test(trimmed)) return null;
  if (/^\d+$/.test(trimmed)) return null;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  // Sanity bounds (1900 - 2100)
  if (parsed < -2208988800000 || parsed > 4102444800000) return null;
  return parsed;
}

function formatCellValue(val: unknown): string | number | boolean | null {
  if (isMissingValue(val)) return null;
  if (val instanceof Date) {
    const iso = val.toISOString();
    return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso.slice(0, 19).replace('T', ' ');
  }
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  return String(val).trim();
}

function normalizeHeaders(rawHeaders: string[]): string[] {
  const seen = new Map<string, number>();
  return rawHeaders.map((h, idx) => {
    const base = (h ?? '').trim() || `column_${idx + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });
}

export async function parseDatasetFile(file: File): Promise<ParsedWorkbookData> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'csv' || ext === 'tsv' || file.type === 'text/csv') {
    const text = await file.text();
    return parseCsvText(text, file.name, file.size);
  }

  if (ext === 'xlsx' || ext === 'xls' || ext === 'xlsm' || ext === 'ods') {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
      throw new Error('The Excel workbook contains no readable worksheets.');
    }
    return {
      fileName: file.name,
      fileFormat: 'excel',
      fileSizeBytes: file.size,
      sheetNames: workbook.SheetNames,
      workbook,
    };
  }

  throw new Error('Unsupported file format. Please upload a .csv, .xlsx, or .xls dataset.');
}

export function parseCsvText(text: string, fileName: string, fileSizeBytes?: number): ParsedWorkbookData {
  const parsed = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim(),
  });

  if (parsed.errors.length > 0 && (!parsed.data || parsed.data.length === 0)) {
    throw new Error(`Could not parse CSV file: ${parsed.errors[0].message}`);
  }

  const rawFields = parsed.meta.fields ?? [];
  if (rawFields.length === 0 || parsed.data.length === 0) {
    throw new Error('The CSV file appears to be empty or missing a header row.');
  }

  const headers = normalizeHeaders(rawFields);
  const rows = parsed.data.map((row) => {
    const normalized: Record<string, unknown> = {};
    rawFields.forEach((origKey, idx) => {
      normalized[headers[idx]] = row[origKey];
    });
    return normalized;
  });

  return {
    fileName,
    fileFormat: 'csv',
    fileSizeBytes: fileSizeBytes ?? new Blob([text]).size,
    sheetNames: ['CSV Data'],
    csvRows: rows,
    csvHeaders: headers,
  };
}

function extractRowsFromExcelSheet(
  workbook: XLSX.WorkBook,
  sheetName: string,
): { headers: string[]; rows: Record<string, unknown>[] } {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) {
    throw new Error(`Worksheet "${sheetName}" was not found.`);
  }
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: null,
    blankrows: false,
  });

  if (matrix.length < 2) {
    throw new Error(`Worksheet "${sheetName}" must contain a header row and at least one data row.`);
  }

  const rawHeaders = (matrix[0] ?? []).map((cell) => (cell == null ? '' : String(cell)));
  const headers = normalizeHeaders(rawHeaders);

  const rows: Record<string, unknown>[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const arr = matrix[r] ?? [];
    const hasAnyValue = arr.some((c) => !isMissingValue(c));
    if (!hasAnyValue) continue;
    const obj: Record<string, unknown> = {};
    headers.forEach((h, cIdx) => {
      obj[h] = arr[cIdx] ?? null;
    });
    rows.push(obj);
  }

  if (rows.length === 0) {
    throw new Error(`Worksheet "${sheetName}" has headers but no non-empty data rows.`);
  }

  return { headers, rows };
}

function computeNumericStats(values: number[]): NumericStats {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const min = sorted[0];
  const max = sorted[n - 1];

  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sum / n;

  const quantile = (p: number): number => {
    const pos = (n - 1) * p;
    const base = Math.floor(pos);
    const rest = pos - base;
    if (sorted[base + 1] !== undefined) {
      return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
    }
    return sorted[base];
  };

  const q1 = quantile(0.25);
  const median = quantile(0.5);
  const q3 = quantile(0.75);
  const iqr = q3 - q1;
  const lowerFence = q1 - 1.5 * iqr;
  const upperFence = q3 + 1.5 * iqr;

  let sqDiffSum = 0;
  let cubeDiffSum = 0;
  let iqrOutlierCount = 0;
  let zeroCount = 0;
  let negativeCount = 0;

  for (const v of sorted) {
    const d = v - mean;
    sqDiffSum += d * d;
    cubeDiffSum += d * d * d;
    if (iqr > 0 && (v < lowerFence || v > upperFence)) iqrOutlierCount++;
    if (v === 0) zeroCount++;
    if (v < 0) negativeCount++;
  }

  const variance = n > 1 ? sqDiffSum / (n - 1) : 0;
  const stdDev = Math.sqrt(variance);
  const skewness = stdDev > 0 && n > 2 ? cubeDiffSum / n / Math.pow(stdDev, 3) : 0;

  return {
    min,
    max,
    mean,
    median,
    stdDev,
    q1,
    q3,
    iqrOutlierCount,
    skewness,
    zeroCount,
    negativeCount,
  };
}

function computeDatetimeStats(timestamps: number[]): DatetimeStats {
  let minT = timestamps[0];
  let maxT = timestamps[0];
  let inc = true;
  let dec = true;

  for (let i = 0; i < timestamps.length; i++) {
    const t = timestamps[i];
    if (t < minT) minT = t;
    if (t > maxT) maxT = t;
    if (i > 0) {
      if (t < timestamps[i - 1]) inc = false;
      if (t > timestamps[i - 1]) dec = false;
    }
  }

  return {
    minDate: new Date(minT).toISOString().slice(0, 10),
    maxDate: new Date(maxT).toISOString().slice(0, 10),
    spanDays: Math.round((maxT - minT) / (1000 * 60 * 60 * 24)),
    isMonotonicIncreasing: timestamps.length > 1 && inc,
    isMonotonicDecreasing: timestamps.length > 1 && dec,
  };
}

function computeTextStats(strings: string[]): TextStats {
  let totalLen = 0;
  let maxLength = 0;
  let totalWords = 0;
  for (const s of strings) {
    totalLen += s.length;
    if (s.length > maxLength) maxLength = s.length;
    totalWords += s.split(/\s+/).filter(Boolean).length;
  }
  const n = strings.length || 1;
  return {
    avgLength: Number((totalLen / n).toFixed(1)),
    maxLength,
    avgWordCount: Number((totalWords / n).toFixed(1)),
  };
}

function isLikelyIdName(colName: string): boolean {
  const low = colName.toLowerCase().trim();
  return (
    low === 'id' ||
    low.endsWith('_id') ||
    low.endsWith('id') && low.length <= 14 ||
    low.includes('uuid') ||
    low.includes('guid') ||
    low.includes('record_key') ||
    low.includes('customer_code') ||
    low.includes('account_number') ||
    low.includes('transaction_id')
  );
}

function pearsonCorrelation(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  if (n < 5) return null;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  if (den === 0) return null;
  return num / den;
}

export function profileDataset(parsed: ParsedWorkbookData, sheetName?: string): DatasetProfile {
  const activeSheet = sheetName ?? parsed.sheetNames[0];
  let headers: string[];
  let rawRows: Record<string, unknown>[];

  if (parsed.fileFormat === 'csv') {
    headers = parsed.csvHeaders ?? [];
    rawRows = parsed.csvRows ?? [];
  } else {
    if (!parsed.workbook) {
      throw new Error('Workbook data is missing.');
    }
    const extracted = extractRowsFromExcelSheet(parsed.workbook, activeSheet);
    headers = extracted.headers;
    rawRows = extracted.rows;
  }

  const rowCount = rawRows.length;
  const columnCount = headers.length;

  // Duplicate row detection
  const rowHashes = new Set<string>();
  let duplicateRowCount = 0;
  const formattedRows: Record<string, string | number | boolean | null>[] = new Array(rowCount);

  for (let r = 0; r < rowCount; r++) {
    const src = rawRows[r];
    const cleanRow: Record<string, string | number | boolean | null> = {};
    const keyParts: string[] = [];
    for (let c = 0; c < columnCount; c++) {
      const h = headers[c];
      const formatted = formatCellValue(src[h]);
      cleanRow[h] = formatted;
      keyParts.push(formatted === null ? '\u0000' : String(formatted));
    }
    formattedRows[r] = cleanRow;
    const signature = keyParts.join('\u0001');
    if (rowHashes.has(signature)) {
      duplicateRowCount++;
    } else {
      rowHashes.add(signature);
    }
  }

  let totalMissingCells = 0;
  const numericVectorByCol = new Map<string, (number | null)[]>();
  const columns: ColumnProfile[] = [];
  const typeBreakdown: Record<InferredColumnType, number> = {
    numeric_continuous: 0,
    numeric_discrete: 0,
    categorical: 0,
    boolean: 0,
    datetime: 0,
    text: 0,
    identifier: 0,
    empty: 0,
  };

  for (let c = 0; c < columnCount; c++) {
    const colName = headers[c];
    let missingCount = 0;
    const freqMap = new Map<string, number>();
    const rawTypesSet = new Set<string>();
    const numericVals: number[] = [];
    const numericVector: (number | null)[] = new Array(rowCount).fill(null);
    const boolVals: boolean[] = [];
    const dateVals: number[] = [];
    const stringVals: string[] = [];
    const sampleValues: string[] = [];
    const sampleSeen = new Set<string>();

    for (let r = 0; r < rowCount; r++) {
      const raw = rawRows[r][colName];
      if (isMissingValue(raw)) {
        missingCount++;
        continue;
      }

      const formatted = formattedRows[r][colName];
      const strRepr = String(formatted);
      freqMap.set(strRepr, (freqMap.get(strRepr) ?? 0) + 1);
      if (sampleValues.length < 6 && !sampleSeen.has(strRepr)) {
        sampleSeen.add(strRepr);
        sampleValues.push(strRepr);
      }

      const bVal = parseBooleanCandidate(raw);
      const nVal = parseNumericCandidate(raw);
      const dVal = nVal === null ? parseDateCandidate(raw) : null;

      if (bVal !== null) {
        boolVals.push(bVal);
        rawTypesSet.add('boolean');
      } else if (nVal !== null) {
        numericVals.push(nVal);
        numericVector[r] = nVal;
        rawTypesSet.add(Number.isInteger(nVal) ? 'integer' : 'float');
      } else if (dVal !== null) {
        dateVals.push(dVal);
        rawTypesSet.add('datetime');
      } else {
        stringVals.push(strRepr);
        rawTypesSet.add('string');
      }
    }

    totalMissingCells += missingCount;
    const nonNullCount = rowCount - missingCount;
    const missingPct = rowCount > 0 ? (missingCount / rowCount) * 100 : 0;
    const uniqueCount = freqMap.size;
    const cardinalityRatio = nonNullCount > 0 ? uniqueCount / nonNullCount : 0;
    const isConstant = nonNullCount > 0 && uniqueCount <= 1;

    let inferredType: InferredColumnType = 'text';
    const hasMixedTypes =
      [boolVals.length > 0, numericVals.length > 0, dateVals.length > 0, stringVals.length > 0].filter(Boolean).length >
      1;

    if (nonNullCount === 0) {
      inferredType = 'empty';
    } else if (boolVals.length / nonNullCount >= 0.9) {
      inferredType = 'boolean';
    } else if (dateVals.length / nonNullCount >= 0.85) {
      inferredType = 'datetime';
    } else if (numericVals.length / nonNullCount >= 0.85) {
      const allIntegers = numericVals.every((v) => Number.isInteger(v));
      const idHeuristic = isLikelyIdName(colName) && allIntegers && cardinalityRatio >= 0.92 && uniqueCount > 15;
      if (idHeuristic) {
        inferredType = 'identifier';
      } else if (allIntegers) {
        inferredType = 'numeric_discrete';
      } else {
        inferredType = 'numeric_continuous';
      }
    } else {
      const allStrings = Array.from(freqMap.keys());
      const tStats = computeTextStats(allStrings);
      const idHeuristic =
        (isLikelyIdName(colName) && cardinalityRatio >= 0.85) ||
        (cardinalityRatio >= 0.98 && uniqueCount > 25 && tStats.avgWordCount <= 1.5 && tStats.maxLength <= 48);

      if (idHeuristic) {
        inferredType = 'identifier';
      } else if (uniqueCount <= 35 || (cardinalityRatio < 0.25 && tStats.avgLength < 36)) {
        inferredType = 'categorical';
      } else {
        inferredType = 'text';
      }
    }

    const isPotentialId =
      inferredType === 'identifier' || (isLikelyIdName(colName) && cardinalityRatio >= 0.8 && uniqueCount > 10);

    typeBreakdown[inferredType]++;

    let numericStats: NumericStats | undefined;
    if (
      (inferredType === 'numeric_continuous' || inferredType === 'numeric_discrete') &&
      numericVals.length > 0
    ) {
      numericStats = computeNumericStats(numericVals);
      if (!isPotentialId && !isConstant) {
        numericVectorByCol.set(colName, numericVector);
      }
    }

    let datetimeStats: DatetimeStats | undefined;
    if (inferredType === 'datetime' && dateVals.length > 0) {
      datetimeStats = computeDatetimeStats(dateVals);
    }

    let textStats: TextStats | undefined;
    if ((inferredType === 'text' || inferredType === 'categorical') && freqMap.size > 0) {
      textStats = computeTextStats(stringVals.length > 0 ? stringVals : Array.from(freqMap.keys()));
    }

    let topCategories: TopCategory[] | undefined;
    if (inferredType === 'categorical' || inferredType === 'boolean' || (inferredType === 'numeric_discrete' && uniqueCount <= 12)) {
      topCategories = Array.from(freqMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([value, count]) => ({
          value,
          count,
          percentage: nonNullCount > 0 ? Number(((count / nonNullCount) * 100).toFixed(1)) : 0,
        }));
    }

    columns.push({
      name: colName,
      index: c,
      inferredType,
      rawTypesObserved: Array.from(rawTypesSet),
      totalCount: rowCount,
      nonNullCount,
      missingCount,
      missingPct,
      uniqueCount,
      cardinalityRatio,
      isConstant,
      isPotentialId,
      hasMixedTypes,
      sampleValues,
      topCategories,
      numericStats,
      datetimeStats,
      textStats,
    });
  }

  // Pairwise Pearson correlations for non-ID numeric columns (cap at first 25 numeric cols for speed)
  const numericCols = Array.from(numericVectorByCol.keys()).slice(0, 25);
  const topCorrelations: CorrelationPair[] = [];
  for (let i = 0; i < numericCols.length; i++) {
    for (let j = i + 1; j < numericCols.length; j++) {
      const colA = numericCols[i];
      const colB = numericCols[j];
      const vecA = numericVectorByCol.get(colA)!;
      const vecB = numericVectorByCol.get(colB)!;
      const xs: number[] = [];
      const ys: number[] = [];
      for (let r = 0; r < rowCount; r++) {
        const va = vecA[r];
        const vb = vecB[r];
        if (va !== null && vb !== null) {
          xs.push(va);
          ys.push(vb);
        }
      }
      const rVal = pearsonCorrelation(xs, ys);
      if (rVal !== null && Math.abs(rVal) >= 0.35) {
        topCorrelations.push({
          colA,
          colB,
          pearsonR: Number(rVal.toFixed(3)),
        });
      }
    }
  }
  topCorrelations.sort((a, b) => Math.abs(b.pearsonR) - Math.abs(a.pearsonR));

  // Deterministic quality flags
  const deterministicFlags: DatasetQualityFlag[] = [];
  if (rowCount < 100) {
    deterministicFlags.push({
      severity: 'Warning',
      scope: 'Dataset-wide',
      title: 'Small Sample Size',
      detail: `Only ${rowCount} rows detected. Complex deep/ensemble models may overfit without strong regularization or cross-validation.`,
    });
  }
  if (duplicateRowCount > 0) {
    deterministicFlags.push({
      severity: duplicateRowCount / rowCount > 0.05 ? 'Critical' : 'Warning',
      scope: 'Dataset-wide',
      title: 'Duplicate Records Detected',
      detail: `${duplicateRowCount} exact duplicate rows (${((duplicateRowCount / rowCount) * 100).toFixed(1)}%) found; deduplication is needed before train/test splitting.`,
    });
  }

  for (const col of columns) {
    if (col.missingPct >= 40) {
      deterministicFlags.push({
        severity: 'Critical',
        scope: col.name,
        title: 'High Missingness',
        detail: `${col.missingPct.toFixed(1)}% missing values (${col.missingCount} of ${rowCount} rows). Evaluate dropping or missingness-indicator encoding.`,
      });
    } else if (col.missingPct > 0) {
      deterministicFlags.push({
        severity: 'Info',
        scope: col.name,
        title: 'Missing Values Present',
        detail: `${col.missingPct.toFixed(1)}% missing values (${col.missingCount} rows) require imputation.`,
      });
    }

    if (col.isConstant) {
      deterministicFlags.push({
        severity: 'Warning',
        scope: col.name,
        title: 'Zero-Variance Column',
        detail: `Column contains only ${col.uniqueCount} distinct non-null value and carries no predictive signal.`,
      });
    }

    if (col.hasMixedTypes) {
      deterministicFlags.push({
        severity: 'Warning',
        scope: col.name,
        title: 'Mixed Data Types',
        detail: `Observed heterogeneous types (${col.rawTypesObserved.join(', ')}) requiring type coercion or string normalization.`,
      });
    }

    if (col.numericStats && Math.abs(col.numericStats.skewness) > 2) {
      deterministicFlags.push({
        severity: 'Info',
        scope: col.name,
        title: 'Strong Numeric Skewness',
        detail: `Skewness of ${col.numericStats.skewness.toFixed(2)} with ${col.numericStats.iqrOutlierCount} IQR outliers; consider log/Box-Cox transform or tree-based models.`,
      });
    }
  }

  const totalCells = rowCount * columnCount;
  const completenessPct = totalCells > 0 ? ((totalCells - totalMissingCells) / totalCells) * 100 : 100;

  return {
    fileName: parsed.fileName,
    fileFormat: parsed.fileFormat,
    fileSizeBytes: parsed.fileSizeBytes,
    sheetNames: parsed.sheetNames,
    activeSheet,
    rowCount,
    columnCount,
    duplicateRowCount,
    totalMissingCells,
    completenessPct,
    typeBreakdown,
    columns,
    topCorrelations: topCorrelations.slice(0, 20),
    deterministicFlags: deterministicFlags.slice(0, 25),
    previewRows: formattedRows.slice(0, 50),
    columnNames: headers,
  };
}
