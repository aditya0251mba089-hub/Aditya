import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ThinkingLevel, Type } from '@google/genai';
import {
  callGeminiWithResilience,
  GEMINI_MODEL_FALLBACK_CHAIN,
  GeminiCallError,
} from './src/server/geminiClient.ts';
import type {
  AnalysisRequestPayload,
  AnalysisStreamEvent,
  GeminiAnalysisResult,
} from './src/types/dataset.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MAX_PROMPT_CHARS = 20_000;

const analysisResponseSchema = {
  type: Type.OBJECT,
  properties: {
    datasetCharacterization: {
      type: Type.OBJECT,
      properties: {
        inferredDomain: {
          type: Type.STRING,
          description: 'Concise inferred business or scientific domain of the dataset.',
        },
        structuralProfile: {
          type: Type.STRING,
          description: 'Brief 1-2 sentence summary of dataset shape and observation granularity.',
        },
        primaryDataCharacteristics: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '3 to 5 crisp structural observations.',
        },
        dimensionalityAssessment: {
          type: Type.STRING,
          description: 'Concise 1-2 sentence assessment of sample-to-feature ratio (n vs p).',
        },
      },
      required: ['inferredDomain', 'structuralProfile', 'primaryDataCharacteristics', 'dimensionalityAssessment'],
    },
    dataQualityAndPreprocessing: {
      type: Type.OBJECT,
      properties: {
        overallReadiness: {
          type: Type.STRING,
          description: 'Exactly one of: "Ready for Modeling", "Needs Preprocessing", or "Significant Cleaning Required".',
        },
        readinessSummary: {
          type: Type.STRING,
          description: 'Concise 1-2 sentence summary of data quality and cleaning effort.',
        },
        qualityIssues: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              severity: {
                type: Type.STRING,
                description: 'Exactly one of: "Critical", "Warning", or "Info".',
              },
              columnOrScope: { type: Type.STRING },
              issue: { type: Type.STRING },
              impact: { type: Type.STRING },
              remediation: { type: Type.STRING },
            },
            required: ['severity', 'columnOrScope', 'issue', 'impact', 'remediation'],
          },
        },
        preprocessingPipeline: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              stepNumber: { type: Type.INTEGER },
              stage: { type: Type.STRING },
              targetColumns: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              technique: { type: Type.STRING },
              rationale: { type: Type.STRING },
            },
            required: ['stepNumber', 'stage', 'targetColumns', 'technique', 'rationale'],
          },
        },
      },
      required: ['overallReadiness', 'readinessSummary', 'qualityIssues', 'preprocessingPipeline'],
    },
    analyticalObjectives: {
      type: Type.ARRAY,
      description: '2 to 3 distinct, high-value analytical objectives supported by this dataset.',
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          title: { type: Type.STRING },
          taskType: { type: Type.STRING },
          targetVariable: { type: Type.STRING },
          targetRationale: { type: Type.STRING },
          relevantInputVariables: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          excludedVariablesWithReason: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          evaluationMetrics: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          bestAlgorithm: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              family: { type: Type.STRING },
              justification: { type: Type.STRING },
              whyItOutperformsAlternatives: { type: Type.STRING },
            },
            required: ['name', 'family', 'justification', 'whyItOutperformsAlternatives'],
          },
          rankedAlgorithms: {
            type: Type.ARRAY,
            description: '3 to 4 ranked candidate algorithms ordered from rank 1 downward.',
            items: {
              type: Type.OBJECT,
              properties: {
                rank: { type: Type.INTEGER },
                name: { type: Type.STRING },
                family: { type: Type.STRING },
                fitRationale: { type: Type.STRING },
                strengthsForDataset: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                tradeoffsAndRisks: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                keyHyperparametersOrConfig: { type: Type.STRING },
              },
              required: [
                'rank',
                'name',
                'family',
                'fitRationale',
                'strengthsForDataset',
                'tradeoffsAndRisks',
                'keyHyperparametersOrConfig',
              ],
            },
          },
          businessImpactSummary: { type: Type.STRING },
          expectedOutcome: { type: Type.STRING },
        },
        required: [
          'id',
          'title',
          'taskType',
          'targetVariable',
          'targetRationale',
          'relevantInputVariables',
          'excludedVariablesWithReason',
          'evaluationMetrics',
          'bestAlgorithm',
          'rankedAlgorithms',
          'businessImpactSummary',
          'expectedOutcome',
        ],
      },
    },
    statisticalTechniques: {
      type: Type.ARRAY,
      description: '3 to 5 targeted statistical or exploratory techniques mapped to exact columns.',
      items: {
        type: Type.OBJECT,
        properties: {
          technique: { type: Type.STRING },
          category: { type: Type.STRING },
          applicableColumns: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          purpose: { type: Type.STRING },
          interpretationGuide: { type: Type.STRING },
        },
        required: ['technique', 'category', 'applicableColumns', 'purpose', 'interpretationGuide'],
      },
    },
    businessInsightsAndLimitations: {
      type: Type.OBJECT,
      properties: {
        businessApplications: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              useCase: { type: Type.STRING },
              decisionSupported: { type: Type.STRING },
              stakeholders: { type: Type.STRING },
              operationalWorkflow: { type: Type.STRING },
            },
            required: ['useCase', 'decisionSupported', 'stakeholders', 'operationalWorkflow'],
          },
        },
        expectedOutcomes: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              outcome: { type: Type.STRING },
              measurementApproach: { type: Type.STRING },
              valueDriver: { type: Type.STRING },
            },
            required: ['outcome', 'measurementApproach', 'valueDriver'],
          },
        },
        limitationsAndRisks: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              riskTitle: { type: Type.STRING },
              category: { type: Type.STRING },
              description: { type: Type.STRING },
              mitigation: { type: Type.STRING },
            },
            required: ['riskTitle', 'category', 'description', 'mitigation'],
          },
        },
      },
      required: ['businessApplications', 'expectedOutcomes', 'limitationsAndRisks'],
    },
  },
  required: [
    'datasetCharacterization',
    'dataQualityAndPreprocessing',
    'analyticalObjectives',
    'statisticalTechniques',
    'businessInsightsAndLimitations',
  ],
};

function truncateCell(val: unknown, maxLen = 80): string | number | boolean | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  const str = String(val);
  return str.length > maxLen ? `${str.slice(0, maxLen - 3)}...` : str;
}

function sanitizeSampleRows(
  rows: Record<string, string | number | boolean | null>[],
  maxRows: number,
  allowedColumns: Set<string>,
): Record<string, string | number | boolean | null>[] {
  return rows.slice(0, maxRows).map((row) => {
    const out: Record<string, string | number | boolean | null> = {};
    for (const key of Object.keys(row)) {
      if (allowedColumns.has(key)) {
        out[key] = truncateCell(row[key]);
      }
    }
    return out;
  });
}

function buildCompactPrompt(payload: AnalysisRequestPayload): string {
  const { profile, sampleRows, businessContext, preferredTargetColumn } = payload;

  const compactColumns = profile.columns.slice(0, 100).map((col) => {
    const base: Record<string, unknown> = {
      name: col.name,
      type: col.inferredType,
      missing: col.missingCount,
      missingPct: Number(col.missingPct.toFixed(1)),
      unique: col.uniqueCount,
    };
    if (col.isConstant) base.constant = true;
    if (col.isPotentialId) base.idCandidate = true;
    if (col.hasMixedTypes) base.mixedTypes = true;
    if (col.numericStats) {
      base.stats = {
        min: Number(col.numericStats.min.toFixed(3)),
        med: Number(col.numericStats.median.toFixed(3)),
        mean: Number(col.numericStats.mean.toFixed(3)),
        max: Number(col.numericStats.max.toFixed(3)),
        sd: Number(col.numericStats.stdDev.toFixed(3)),
        skew: Number(col.numericStats.skewness.toFixed(2)),
        outliers: col.numericStats.iqrOutlierCount,
      };
    } else if (col.datetimeStats) {
      base.dates = {
        min: col.datetimeStats.minDate,
        max: col.datetimeStats.maxDate,
        days: col.datetimeStats.spanDays,
        monotonic: col.datetimeStats.isMonotonicIncreasing || col.datetimeStats.isMonotonicDecreasing,
      };
    } else if (col.topCategories && col.topCategories.length > 0) {
      base.topCats = col.topCategories.slice(0, 4).map((c) => `${c.value} (${c.percentage}%)`);
    } else if (col.sampleValues.length > 0) {
      base.samples = col.sampleValues.slice(0, 3).map((s) => truncateCell(s, 50));
    }
    return base;
  });

  const allowedCols = new Set(compactColumns.map((c) => String(c.name)));
  const buildContextJson = (rowLimit: number, colLimit: number, flagLimit: number) =>
    JSON.stringify({
      dataset: {
        fileName: profile.fileName,
        format: profile.fileFormat,
        sheet: profile.activeSheet,
        rows: profile.rowCount,
        cols: profile.columnCount,
        duplicates: profile.duplicateRowCount,
        completenessPct: Number(profile.completenessPct.toFixed(1)),
        types: profile.typeBreakdown,
      },
      guidance: {
        businessObjective: businessContext?.trim() || 'Auto-infer highest-impact objectives.',
        preferredTarget: preferredTargetColumn?.trim() || 'Auto-detect viable targets & unsupervised tasks.',
      },
      columns: compactColumns.slice(0, colLimit),
      correlations: profile.topCorrelations.slice(0, 10),
      qualityFlags: profile.deterministicFlags.slice(0, flagLimit),
      sampleRows: sanitizeSampleRows(sampleRows, rowLimit, allowedCols),
    });

  let contextJson = buildContextJson(15, 100, 15);
  if (contextJson.length > MAX_PROMPT_CHARS - 1600) {
    contextJson = buildContextJson(10, 60, 10);
  }
  if (contextJson.length > MAX_PROMPT_CHARS - 1600) {
    contextJson = buildContextJson(10, 35, 6);
  }
  if (contextJson.length > MAX_PROMPT_CHARS - 1600) {
    contextJson = `${contextJson.slice(0, MAX_PROMPT_CHARS - 1650)}... [truncated]`;
  }

  return `Analyze this compact dataset profile and 10-20 sample rows, then return concise structured JSON recommendations.

INSTRUCTIONS:
1. Ground every observation, quality issue, preprocessing step, target variable, input feature, and excluded column in ACTUAL column names and statistics below. Never invent columns.
2. Do NOT restrict algorithm recommendations to any preset list; dynamically select and rank the strongest ML, statistical, time-series, survival, clustering, anomaly, or text algorithms for this exact dataset (n=${profile.rowCount}, p=${profile.columnCount}).
3. Keep all descriptions crisp, concise, and high-signal (1-2 sentences per field).
4. Justify why the #1 best-suited algorithm outperforms alternatives for each objective, and list relevant statistical techniques, business applications, expected outcomes, and limitations.

DATASET SUMMARY:
${contextJson}`;
}

function getFriendlyErrorResponse(err: unknown): { status: number; code: string; message: string } {
  if (err instanceof GeminiCallError) {
    return {
      status: err.status,
      code: err.code,
      message: err.message,
    };
  }
  return {
    status: 503,
    code: 'SERVICE_UNAVAILABLE',
    message: 'The AI service is temporarily busy. Please try again in a minute.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, models: GEMINI_MODEL_FALLBACK_CHAIN });
  });

  app.post('/api/analyze', async (req: Request, res: Response) => {
    const wantsStream = req.headers.accept?.includes('application/x-ndjson') ?? false;

    const sendStreamEvent = (event: AnalysisStreamEvent) => {
      if (wantsStream && !res.writableEnded) {
        res.write(`${JSON.stringify(event)}\n`);
      }
    };

    try {
      const body = req.body as Partial<AnalysisRequestPayload> | undefined;
      if (
        !body ||
        !body.profile ||
        !Array.isArray(body.profile.columns) ||
        body.profile.columns.length === 0 ||
        typeof body.profile.rowCount !== 'number' ||
        body.profile.rowCount < 1
      ) {
        res.status(400).json({
          error: 'Invalid dataset profile. Please upload a valid CSV or Excel file with at least one row and one column.',
        });
        return;
      }

      if (body.profile.columns.length > 300) {
        res.status(400).json({
          error: 'Dataset exceeds the maximum supported width of 300 columns for interactive analysis.',
        });
        return;
      }

      const payload: AnalysisRequestPayload = {
        profile: body.profile,
        sampleRows: Array.isArray(body.sampleRows) ? body.sampleRows.slice(0, 20) : [],
        businessContext: typeof body.businessContext === 'string' ? body.businessContext.slice(0, 500) : undefined,
        preferredTargetColumn:
          typeof body.preferredTargetColumn === 'string' ? body.preferredTargetColumn.slice(0, 120) : undefined,
      };

      if (wantsStream) {
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();
      }

      const prompt = buildCompactPrompt(payload);

      const resilientResult = await callGeminiWithResilience({
        contents: prompt,
        systemInstruction:
          'You are a Principal Machine Learning Architect and Applied Statistician. ' +
          'Examine the dataset schema, column statistics, missingness, and sample rows to produce concise, structured JSON recommendations. ' +
          'Never restrict algorithms to a preset list; choose the strongest models from across classical ML, gradient boosting, generalized linear/additive models, time-series, survival analysis, clustering, anomaly detection, or text pipelines.',
        responseMimeType: 'application/json',
        responseSchema: analysisResponseSchema,
        thinkingLevel: ThinkingLevel.MEDIUM,
        onProgress: (event) => {
          sendStreamEvent(event);
        },
      });

      let parsed: Omit<GeminiAnalysisResult, 'analyzedAtIso' | 'modelUsed' | 'attemptsUsed' | 'fallbackUsed'>;
      try {
        parsed = JSON.parse(resilientResult.text);
      } catch (parseErr) {
        console.error('[/api/analyze] Failed to parse structured JSON from model:', parseErr);
        throw new GeminiCallError(
          'The AI service returned an unreadable response. Please try again in a minute.',
          502,
          'INVALID_MODEL_OUTPUT',
          true,
        );
      }

      const result: GeminiAnalysisResult = {
        ...parsed,
        analyzedAtIso: new Date().toISOString(),
        modelUsed: resilientResult.modelUsed,
        attemptsUsed: resilientResult.attemptsUsed,
        fallbackUsed: resilientResult.fallbackUsed,
      };

      if (wantsStream) {
        sendStreamEvent({ type: 'result', data: result });
        res.end();
      } else {
        res.json(result);
      }
    } catch (err: unknown) {
      const friendly = getFriendlyErrorResponse(err);
      console.error('[/api/analyze] Terminal failure:', friendly.code, friendly.status, friendly.message);
      if (wantsStream) {
        sendStreamEvent({
          type: 'error',
          code: friendly.code,
          status: friendly.status,
          message: friendly.message,
        });
        res.end();
      } else {
        res.status(friendly.status).json({ error: friendly.message, code: friendly.code });
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StrataML server listening on http://localhost:${PORT}`);
  });
}

startServer();
