export type InferredColumnType =
  | 'numeric_continuous'
  | 'numeric_discrete'
  | 'categorical'
  | 'boolean'
  | 'datetime'
  | 'text'
  | 'identifier'
  | 'empty';

export interface TopCategory {
  value: string;
  count: number;
  percentage: number;
}

export interface NumericStats {
  min: number;
  max: number;
  mean: number;
  median: number;
  stdDev: number;
  q1: number;
  q3: number;
  iqrOutlierCount: number;
  skewness: number;
  zeroCount: number;
  negativeCount: number;
}

export interface DatetimeStats {
  minDate: string;
  maxDate: string;
  spanDays: number;
  isMonotonicIncreasing: boolean;
  isMonotonicDecreasing: boolean;
}

export interface TextStats {
  avgLength: number;
  maxLength: number;
  avgWordCount: number;
}

export interface ColumnProfile {
  name: string;
  index: number;
  inferredType: InferredColumnType;
  rawTypesObserved: string[];
  totalCount: number;
  nonNullCount: number;
  missingCount: number;
  missingPct: number;
  uniqueCount: number;
  cardinalityRatio: number;
  isConstant: boolean;
  isPotentialId: boolean;
  hasMixedTypes: boolean;
  sampleValues: string[];
  topCategories?: TopCategory[];
  numericStats?: NumericStats;
  datetimeStats?: DatetimeStats;
  textStats?: TextStats;
}

export interface CorrelationPair {
  colA: string;
  colB: string;
  pearsonR: number;
}

export interface DatasetQualityFlag {
  severity: 'Critical' | 'Warning' | 'Info';
  scope: string;
  title: string;
  detail: string;
}

export interface DatasetProfile {
  fileName: string;
  fileFormat: 'csv' | 'excel';
  fileSizeBytes: number;
  sheetNames: string[];
  activeSheet: string;
  rowCount: number;
  columnCount: number;
  duplicateRowCount: number;
  totalMissingCells: number;
  completenessPct: number;
  typeBreakdown: Record<InferredColumnType, number>;
  columns: ColumnProfile[];
  topCorrelations: CorrelationPair[];
  deterministicFlags: DatasetQualityFlag[];
  previewRows: Record<string, string | number | boolean | null>[];
  columnNames: string[];
}

export interface AnalysisRequestPayload {
  profile: Omit<DatasetProfile, 'previewRows'>;
  sampleRows: Record<string, string | number | boolean | null>[];
  businessContext?: string;
  preferredTargetColumn?: string;
}

export interface QualityIssueItem {
  severity: 'Critical' | 'Warning' | 'Info';
  columnOrScope: string;
  issue: string;
  impact: string;
  remediation: string;
}

export interface PreprocessingStep {
  stepNumber: number;
  stage: string;
  targetColumns: string[];
  technique: string;
  rationale: string;
}

export interface RankedAlgorithm {
  rank: number;
  name: string;
  family: string;
  fitRationale: string;
  strengthsForDataset: string[];
  tradeoffsAndRisks: string[];
  keyHyperparametersOrConfig: string;
}

export interface BestAlgorithmSelection {
  name: string;
  family: string;
  justification: string;
  whyItOutperformsAlternatives: string;
}

export interface AnalyticalObjective {
  id: string;
  title: string;
  taskType: string;
  targetVariable: string;
  targetRationale: string;
  relevantInputVariables: string[];
  excludedVariablesWithReason: string[];
  evaluationMetrics: string[];
  bestAlgorithm: BestAlgorithmSelection;
  rankedAlgorithms: RankedAlgorithm[];
  businessImpactSummary: string;
  expectedOutcome: string;
}

export interface StatisticalTechniqueItem {
  technique: string;
  category: string;
  applicableColumns: string[];
  purpose: string;
  interpretationGuide: string;
}

export interface BusinessApplicationItem {
  useCase: string;
  decisionSupported: string;
  stakeholders: string;
  operationalWorkflow: string;
}

export interface ExpectedOutcomeItem {
  outcome: string;
  measurementApproach: string;
  valueDriver: string;
}

export interface LimitationRiskItem {
  riskTitle: string;
  category: string;
  description: string;
  mitigation: string;
}

export interface GeminiAnalysisResult {
  datasetCharacterization: {
    inferredDomain: string;
    structuralProfile: string;
    primaryDataCharacteristics: string[];
    dimensionalityAssessment: string;
  };
  dataQualityAndPreprocessing: {
    overallReadiness: 'Ready for Modeling' | 'Needs Preprocessing' | 'Significant Cleaning Required';
    readinessSummary: string;
    qualityIssues: QualityIssueItem[];
    preprocessingPipeline: PreprocessingStep[];
  };
  analyticalObjectives: AnalyticalObjective[];
  statisticalTechniques: StatisticalTechniqueItem[];
  businessInsightsAndLimitations: {
    businessApplications: BusinessApplicationItem[];
    expectedOutcomes: ExpectedOutcomeItem[];
    limitationsAndRisks: LimitationRiskItem[];
  };
  analyzedAtIso: string;
  modelUsed: string;
  attemptsUsed?: number;
  fallbackUsed?: boolean;
  cached?: boolean;
}

export type AnalysisStreamEvent =
  | {
      type: 'status';
      attempt: number;
      maxRetries: number;
      model: string;
      message: string;
    }
  | {
      type: 'retry';
      attempt: number;
      maxRetries: number;
      model: string;
      delayMs: number;
      message: string;
    }
  | {
      type: 'fallback';
      attempt: number;
      maxRetries: number;
      fromModel: string;
      toModel: string;
      message: string;
    }
  | {
      type: 'result';
      data: GeminiAnalysisResult;
    }
  | {
      type: 'error';
      code: string;
      status: number;
      message: string;
    };

