import type {
  AnalyticalObjective,
  ColumnProfile,
  DatasetProfile,
  GeminiAnalysisResult,
  PreprocessingStep,
  StatisticalTechniqueItem,
} from '../types/dataset.ts';

function inferObjectiveForColumn(
  target: ColumnProfile,
  allColumns: ColumnProfile[],
): AnalyticalObjective {
  const inputs = allColumns
    .filter((c) => c.name !== target.name && !c.isPotentialId && !c.isConstant && c.inferredType !== 'empty')
    .map((c) => c.name);
  const excluded = allColumns
    .filter((c) => c.name !== target.name && (c.isPotentialId || c.isConstant || c.inferredType === 'empty'))
    .map((c) =>
      c.isPotentialId
        ? `${c.name} (identifier candidate)`
        : c.isConstant
          ? `${c.name} (zero variance)`
          : `${c.name} (empty column)`,
    );

  const isBinaryOrCategorical =
    target.inferredType === 'categorical' ||
    target.inferredType === 'boolean' ||
    (target.inferredType === 'numeric_discrete' && target.uniqueCount <= 10);

  if (isBinaryOrCategorical) {
    const taskLabel = target.uniqueCount <= 2 ? 'Binary Classification' : 'Multi-Class Classification';
    return {
      id: `fallback-${target.name}`,
      title: `Predict ${target.name} (${taskLabel})`,
      taskType: taskLabel,
      targetVariable: target.name,
      targetRationale: `Rule-based suggestion: "${target.name}" is ${target.inferredType.replace('_', ' ')} with ${target.uniqueCount} distinct classes.`,
      relevantInputVariables: inputs,
      excludedVariablesWithReason: excluded,
      evaluationMetrics:
        target.uniqueCount <= 2 ? ['ROC-AUC', 'PR-AUC', 'F1-Score', 'Log Loss'] : ['Macro F1-Score', 'Weighted F1', 'Log Loss'],
      bestAlgorithm: {
        name: 'Gradient Boosted Decision Trees (LightGBM / XGBoost)',
        family: 'Tree Ensemble',
        justification: `Handles mixed numeric and categorical predictors (${inputs.length} input features) with non-linear interactions and built-in missing-value splitting.`,
        whyItOutperformsAlternatives:
          'More robust to feature scaling differences and missing values than linear classifiers, while offering strong tabular predictive accuracy.',
      },
      rankedAlgorithms: [
        {
          rank: 1,
          name: 'Gradient Boosted Decision Trees',
          family: 'Tree Ensemble',
          fitRationale: 'Strong baseline for mixed tabular classification.',
          strengthsForDataset: ['Handles skewed numeric columns without scaling', 'Natively routes missing values'],
          tradeoffsAndRisks: ['Requires regularization on small datasets to prevent overfitting'],
          keyHyperparametersOrConfig: 'learning_rate=0.05, max_depth=4-6, early stopping',
        },
        {
          rank: 2,
          name: 'Regularized Logistic Regression',
          family: 'Linear Model',
          fitRationale: 'Interpretable probabilistic baseline with L1/L2 shrinkage.',
          strengthsForDataset: ['Low variance on smaller sample sizes', 'Direct coefficient interpretability'],
          tradeoffsAndRisks: ['Assumes linear log-odds unless engineered with interactions'],
          keyHyperparametersOrConfig: 'L2 penalty, standardized numeric inputs, class_weight=balanced',
        },
        {
          rank: 3,
          name: 'Random Forest Classifier',
          family: 'Bagged Trees',
          fitRationale: 'Stable non-parametric classifier resistant to single-tree variance.',
          strengthsForDataset: ['Minimal hyperparameter sensitivity', 'Out-of-bag error estimation'],
          tradeoffsAndRisks: ['Probabilities often require calibration (isotonic/Platt)'],
          keyHyperparametersOrConfig: 'n_estimators=300, max_features=sqrt',
        },
      ],
      businessImpactSummary: `Automates classification of ${target.name} using observed attributes.`,
      expectedOutcome: 'Ranked propensity scores or class predictions with calibrated decision thresholds.',
    };
  }

  return {
    id: `fallback-${target.name}`,
    title: `Predict ${target.name} (Regression)`,
    taskType: 'Regression',
    targetVariable: target.name,
    targetRationale: `Rule-based suggestion: "${target.name}" is a continuous/numeric target (${target.uniqueCount} unique values).`,
    relevantInputVariables: inputs,
    excludedVariablesWithReason: excluded,
    evaluationMetrics: ['RMSE', 'MAE', 'R²'],
    bestAlgorithm: {
      name: 'Gradient Boosted Regressor (LightGBM / CatBoost)',
      family: 'Tree Ensemble',
      justification: `Captures non-linear relationships across ${inputs.length} predictors without requiring monotonic feature transformations.`,
      whyItOutperformsAlternatives:
        'Outperforms ordinary least squares when predictors exhibit skewness, outliers, or threshold effects.',
    },
    rankedAlgorithms: [
      {
        rank: 1,
        name: 'Gradient Boosted Regressor',
        family: 'Tree Ensemble',
        fitRationale: 'High-accuracy non-linear tabular regressor.',
        strengthsForDataset: ['Resistant to predictor outliers', 'Handles mixed feature types'],
        tradeoffsAndRisks: ['Cannot extrapolate smoothly beyond observed target range'],
        keyHyperparametersOrConfig: 'loss=squared_error or huber, max_depth=4-6',
      },
      {
        rank: 2,
        name: 'ElasticNet / Ridge Regression',
        family: 'Regularized Linear Model',
        fitRationale: 'Transparent linear baseline controlling multicollinearity among numeric predictors.',
        strengthsForDataset: ['Handles correlated predictors via L2 shrinkage', 'Extrapolates predictably'],
        tradeoffsAndRisks: ['Requires missing-value imputation and scaling'],
        keyHyperparametersOrConfig: 'alpha tuned via k-fold CV, StandardScaler pipeline',
      },
      {
        rank: 3,
        name: 'Random Forest Regressor',
        family: 'Bagged Trees',
        fitRationale: 'Low-tuning non-linear benchmark for tabular continuous outcomes.',
        strengthsForDataset: ['Stable variance across noisy samples', 'Feature importance diagnostics'],
        tradeoffsAndRisks: ['Larger model size and slower scoring on big tables'],
        keyHyperparametersOrConfig: 'n_estimators=300, min_samples_leaf=5',
      },
    ],
    businessImpactSummary: `Estimates numeric values for ${target.name} to support planning and resource allocation.`,
    expectedOutcome: 'Continuous point predictions with residual error intervals.',
  };
}

export function buildHeuristicFallback(
  profile: DatasetProfile,
  preferredTargetColumn: string,
): GeminiAnalysisResult {
  const objectives: AnalyticalObjective[] = [];
  const preferredCol = preferredTargetColumn
    ? profile.columns.find((c) => c.name === preferredTargetColumn)
    : undefined;

  if (preferredCol) {
    objectives.push(inferObjectiveForColumn(preferredCol, profile.columns));
  } else {
    const categoricalCandidate = profile.columns.find(
      (c) =>
        !c.isPotentialId &&
        !c.isConstant &&
        (c.inferredType === 'boolean' ||
          (c.inferredType === 'categorical' && c.uniqueCount >= 2 && c.uniqueCount <= 12) ||
          (c.inferredType === 'numeric_discrete' && c.uniqueCount === 2)),
    );
    if (categoricalCandidate) {
      objectives.push(inferObjectiveForColumn(categoricalCandidate, profile.columns));
    }

    const numericCandidate = [...profile.columns]
      .reverse()
      .find(
        (c) =>
          !c.isPotentialId &&
          !c.isConstant &&
          (c.inferredType === 'numeric_continuous' ||
            (c.inferredType === 'numeric_discrete' && c.uniqueCount > 10)),
      );
    if (numericCandidate) {
      objectives.push(inferObjectiveForColumn(numericCandidate, profile.columns));
    }
  }

  // Always include unsupervised clustering / segmentation fallback if fewer than 2 objectives
  if (objectives.length === 0) {
    const featureCols = profile.columns
      .filter((c) => !c.isPotentialId && !c.isConstant && c.inferredType !== 'empty')
      .map((c) => c.name);
    objectives.push({
      id: 'fallback-clustering',
      title: 'Unsupervised Record Segmentation',
      taskType: 'Unsupervised Clustering',
      targetVariable: 'Unsupervised (No target variable)',
      targetRationale: 'Rule-based suggestion: No explicit target selected; clustering uncovers natural cohorts.',
      relevantInputVariables: featureCols,
      excludedVariablesWithReason: profile.columns
        .filter((c) => c.isPotentialId || c.isConstant)
        .map((c) => `${c.name} (ID or constant column)`),
      evaluationMetrics: ['Silhouette Score', 'Davies-Bouldin Index', 'Calinski-Harabasz Index'],
      bestAlgorithm: {
        name: 'HDBSCAN / K-Means (with Mixed-Type Encoding)',
        family: 'Clustering',
        justification: 'Groups records by shared behavioral and quantitative attributes without labeled outcomes.',
        whyItOutperformsAlternatives:
          'Provides clear cluster centroids (K-Means) or arbitrary-shape density clusters with outlier detection (HDBSCAN).',
      },
      rankedAlgorithms: [
        {
          rank: 1,
          name: 'K-Means (on Scaled / Embedded Features)',
          family: 'Centroid Clustering',
          fitRationale: 'Fast, interpretable cohort partitioning.',
          strengthsForDataset: ['Scales cleanly across rows', 'Produces actionable cluster profiles'],
          tradeoffsAndRisks: ['Requires choosing k and scaling skewed numeric features'],
          keyHyperparametersOrConfig: 'k=3..8 chosen via Elbow + Silhouette',
        },
        {
          rank: 2,
          name: 'HDBSCAN',
          family: 'Density Clustering',
          fitRationale: 'Detects irregular clusters and isolates anomalous records as noise.',
          strengthsForDataset: ['No upfront k required', 'Identifies outlier points naturally'],
          tradeoffsAndRisks: ['Sensitive to distance metric on mixed categorical/numeric tables'],
          keyHyperparametersOrConfig: 'min_cluster_size tuned to ~2-5% of rows',
        },
      ],
      businessImpactSummary: 'Discovers distinct operational segments across the dataset.',
      expectedOutcome: 'Interpretable segment labels for targeted workflows.',
    });
  }

  const missingCols = profile.columns.filter((c) => c.missingCount > 0).map((c) => c.name);
  const idCols = profile.columns.filter((c) => c.isPotentialId).map((c) => c.name);
  const numericCols = profile.columns
    .filter((c) => c.inferredType === 'numeric_continuous' || c.inferredType === 'numeric_discrete')
    .filter((c) => !c.isPotentialId);
  const categoricalCols = profile.columns.filter(
    (c) => c.inferredType === 'categorical' || c.inferredType === 'boolean',
  );
  const dateCols = profile.columns.filter((c) => c.inferredType === 'datetime');

  const preprocessingPipeline: PreprocessingStep[] = [];
  let stepNum = 1;
  if (idCols.length > 0) {
    preprocessingPipeline.push({
      stepNumber: stepNum++,
      stage: 'Drop Identifiers',
      targetColumns: idCols,
      technique: 'Exclude unique ID columns from model predictors',
      rationale: 'Prevents memorization and target leakage during training.',
    });
  }
  if (profile.duplicateRowCount > 0) {
    preprocessingPipeline.push({
      stepNumber: stepNum++,
      stage: 'Deduplication',
      targetColumns: ['All columns'],
      technique: `Remove ${profile.duplicateRowCount} duplicate rows prior to splitting`,
      rationale: 'Prevents identical records from appearing in both train and validation folds.',
    });
  }
  if (missingCols.length > 0) {
    preprocessingPipeline.push({
      stepNumber: stepNum++,
      stage: 'Missing Value Imputation',
      targetColumns: missingCols,
      technique: 'Median imputation for numeric columns; mode or "Missing" category for categoricals',
      rationale: 'Preserves sample size while avoiding distortion from skewed distributions.',
    });
  }
  if (categoricalCols.length > 0) {
    preprocessingPipeline.push({
      stepNumber: stepNum++,
      stage: 'Categorical Encoding',
      targetColumns: categoricalCols.map((c) => c.name),
      technique: 'One-hot encoding for low-cardinality features; target/frequency encoding for high-cardinality',
      rationale: 'Converts categorical labels into model-ready numeric representations.',
    });
  }
  if (numericCols.length > 0) {
    preprocessingPipeline.push({
      stepNumber: stepNum++,
      stage: 'Scaling & Skew Check',
      targetColumns: numericCols.map((c) => c.name),
      technique: 'RobustScaler / log1p transform for skewed features when using linear or distance-based models',
      rationale: 'Stabilizes gradient convergence and prevents high-magnitude features from dominating distances.',
    });
  }

  const statisticalTechniques: StatisticalTechniqueItem[] = [];
  if (numericCols.length >= 2) {
    statisticalTechniques.push({
      technique: 'Spearman & Pearson Correlation Matrix',
      category: 'Dependency & Collinearity',
      applicableColumns: numericCols.slice(0, 8).map((c) => c.name),
      purpose: 'Quantify linear and monotonic relationships between numeric features and potential targets.',
      interpretationGuide: 'Flag feature pairs with |r| >= 0.70 for multicollinearity review before fitting linear models.',
    });
  }
  if (categoricalCols.length >= 1 && numericCols.length >= 1) {
    statisticalTechniques.push({
      technique: 'Kruskal-Wallis / ANOVA Group Comparison',
      category: 'Group Hypothesis Testing',
      applicableColumns: [categoricalCols[0].name, numericCols[0].name],
      purpose: 'Test whether numeric distributions differ significantly across categorical segments.',
      interpretationGuide: 'Use Kruskal-Wallis when numeric columns show strong skewness or outliers.',
    });
  }
  if (dateCols.length >= 1) {
    statisticalTechniques.push({
      technique: 'Seasonal & Trend Decomposition (STL)',
      category: 'Temporal Diagnostics',
      applicableColumns: dateCols.map((c) => c.name),
      purpose: 'Separate underlying trend, seasonal cycles, and residuals across time-indexed records.',
      interpretationGuide: 'Enforces chronological train/test splits rather than random shuffling.',
    });
  }

  return {
    datasetCharacterization: {
      inferredDomain: 'Deterministic Structural Profile (Offline Baseline)',
      structuralProfile: `${profile.rowCount.toLocaleString()} records across ${profile.columnCount} columns with ${profile.completenessPct.toFixed(1)}% cell completeness.`,
      primaryDataCharacteristics: [
        `${numericCols.length} numeric, ${categoricalCols.length} categorical/boolean, and ${dateCols.length} datetime columns detected.`,
        `${missingCols.length} columns contain missing values totaling ${profile.totalMissingCells.toLocaleString()} cells.`,
        `${profile.duplicateRowCount.toLocaleString()} exact duplicate rows observed.`,
      ],
      dimensionalityAssessment: `Sample-to-feature ratio is ${(profile.rowCount / Math.max(1, profile.columnCount)).toFixed(1)}:1.`,
    },
    dataQualityAndPreprocessing: {
      overallReadiness:
        profile.completenessPct < 85 || profile.duplicateRowCount > profile.rowCount * 0.05
          ? 'Significant Cleaning Required'
          : missingCols.length > 0 || profile.duplicateRowCount > 0
            ? 'Needs Preprocessing'
            : 'Ready for Modeling',
      readinessSummary:
        'Rule-based audit generated locally from deterministic column profiling while the AI service is temporarily unavailable.',
      qualityIssues: profile.deterministicFlags.map((flag) => ({
        severity: flag.severity,
        columnOrScope: flag.scope,
        issue: flag.title,
        impact: flag.detail,
        remediation: 'Apply corresponding cleaning step in the preprocessing pipeline before training.',
      })),
      preprocessingPipeline,
    },
    analyticalObjectives: objectives,
    statisticalTechniques,
    businessInsightsAndLimitations: {
      businessApplications: [
        {
          useCase: objectives[0].title,
          decisionSupported: 'Prioritize operational actions using baseline predictions or segment assignments.',
          stakeholders: 'Analytics & Operations Teams',
          operationalWorkflow: 'Score new records after running the deterministic preprocessing pipeline.',
        },
      ],
      expectedOutcomes: [
        {
          outcome: 'Baseline Predictive & Segment Visibility',
          measurementApproach: 'Validate with out-of-sample cross-validation using the recommended metrics.',
          valueDriver: 'Data-driven prioritization',
        },
      ],
      limitationsAndRisks: [
        {
          riskTitle: 'AI Synthesis Temporarily Unavailable',
          category: 'Fallback Mode',
          description:
            'These baseline recommendations were generated via deterministic rules (numeric target -> regression, categorical target -> classification).',
          mitigation: 'Click Retry Analysis once the AI service recovers for domain-deep recommendations.',
        },
      ],
    },
    analyzedAtIso: new Date().toISOString(),
    modelUsed: 'rule-based-fallback',
  };
}
