import type { DatasetProfile, GeminiAnalysisResult } from '../types/dataset.ts';

export function downloadAnalysisMarkdown(
  profile: DatasetProfile,
  analysis: GeminiAnalysisResult,
): void {
  const lines: string[] = [];

  lines.push(`# StrataML Analytical Report: ${profile.fileName}`);
  lines.push(`Generated: ${new Date(analysis.analyzedAtIso).toLocaleString()}`);
  lines.push('');
  lines.push('## 1. Dataset Overview');
  lines.push(`- **Format / Sheet:** ${profile.fileFormat.toUpperCase()} (${profile.activeSheet})`);
  lines.push(`- **Dimensions:** ${profile.rowCount.toLocaleString()} rows × ${profile.columnCount} columns`);
  lines.push(`- **Completeness:** ${profile.completenessPct.toFixed(1)}% (${profile.totalMissingCells.toLocaleString()} missing cells)`);
  lines.push(`- **Duplicate Rows:** ${profile.duplicateRowCount.toLocaleString()}`);
  lines.push(`- **Inferred Domain:** ${analysis.datasetCharacterization.inferredDomain}`);
  lines.push(`- **Structural Profile:** ${analysis.datasetCharacterization.structuralProfile}`);
  lines.push(`- **Dimensionality Assessment:** ${analysis.datasetCharacterization.dimensionalityAssessment}`);
  lines.push('');

  lines.push('## 2. Column Schema Summary');
  lines.push('| Column | Inferred Type | Missing | Unique | Summary |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const col of profile.columns) {
    let summary = col.sampleValues.slice(0, 3).join(', ');
    if (col.numericStats) {
      summary = `min ${col.numericStats.min.toFixed(2)}, median ${col.numericStats.median.toFixed(2)}, max ${col.numericStats.max.toFixed(2)}`;
    } else if (col.datetimeStats) {
      summary = `${col.datetimeStats.minDate} to ${col.datetimeStats.maxDate}`;
    }
    lines.push(
      `| ${col.name} | ${col.inferredType} | ${col.missingCount} (${col.missingPct.toFixed(1)}%) | ${col.uniqueCount} | ${summary.replace(/\|/g, '/')} |`,
    );
  }
  lines.push('');

  lines.push('## 3. Data Quality & Preprocessing');
  lines.push(`**Overall Readiness:** ${analysis.dataQualityAndPreprocessing.overallReadiness}`);
  lines.push(analysis.dataQualityAndPreprocessing.readinessSummary);
  lines.push('');
  lines.push('### Quality Issues');
  for (const issue of analysis.dataQualityAndPreprocessing.qualityIssues) {
    lines.push(`- **[${issue.severity}] ${issue.columnOrScope}**: ${issue.issue} — *Remediation:* ${issue.remediation}`);
  }
  lines.push('');
  lines.push('### Preprocessing Pipeline');
  for (const step of analysis.dataQualityAndPreprocessing.preprocessingPipeline) {
    lines.push(`${step.stepNumber}. **${step.stage}** (${step.targetColumns.join(', ')}): ${step.technique} — ${step.rationale}`);
  }
  lines.push('');

  lines.push('## 4. Analytical Objectives & Ranked ML Algorithms');
  for (const obj of analysis.analyticalObjectives) {
    lines.push(`### ${obj.title} (${obj.taskType})`);
    lines.push(`- **Target Variable:** ${obj.targetVariable} — ${obj.targetRationale}`);
    lines.push(`- **Relevant Input Variables:** ${obj.relevantInputVariables.join(', ')}`);
    if (obj.excludedVariablesWithReason.length > 0) {
      lines.push(`- **Excluded Variables:** ${obj.excludedVariablesWithReason.join('; ')}`);
    }
    lines.push(`- **Evaluation Metrics:** ${obj.evaluationMetrics.join(', ')}`);
    lines.push(`- **Best-Suited Algorithm:** **${obj.bestAlgorithm.name}** (${obj.bestAlgorithm.family})`);
    lines.push(`  - *Justification:* ${obj.bestAlgorithm.justification}`);
    lines.push(`  - *Why It Outperforms Alternatives:* ${obj.bestAlgorithm.whyItOutperformsAlternatives}`);
    lines.push('');
    lines.push('#### Candidate Ranking');
    for (const alg of obj.rankedAlgorithms) {
      lines.push(`${alg.rank}. **${alg.name}** (${alg.family}): ${alg.fitRationale} | *Config:* ${alg.keyHyperparametersOrConfig}`);
    }
    lines.push('');
  }

  lines.push('## 5. Statistical & Analytical Techniques');
  for (const stat of analysis.statisticalTechniques) {
    lines.push(`- **${stat.technique}** (${stat.category} · Columns: ${stat.applicableColumns.join(', ')}): ${stat.purpose} *Guide:* ${stat.interpretationGuide}`);
  }
  lines.push('');

  lines.push('## 6. Business Applications, Expected Outcomes & Limitations');
  lines.push('### Business Applications');
  for (const app of analysis.businessInsightsAndLimitations.businessApplications) {
    lines.push(`- **${app.useCase}** (${app.stakeholders}): ${app.decisionSupported} — ${app.operationalWorkflow}`);
  }
  lines.push('');
  lines.push('### Expected Outcomes');
  for (const out of analysis.businessInsightsAndLimitations.expectedOutcomes) {
    lines.push(`- **${out.outcome}** (${out.valueDriver}): ${out.measurementApproach}`);
  }
  lines.push('');
  lines.push('### Limitations & Risks');
  for (const risk of analysis.businessInsightsAndLimitations.limitationsAndRisks) {
    lines.push(`- **${risk.riskTitle}** (${risk.category}): ${risk.description} — *Mitigation:* ${risk.mitigation}`);
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${profile.fileName.replace(/\.[^.]+$/, '')}_strataml_report.md`;
  a.click();
  URL.revokeObjectURL(url);
}
