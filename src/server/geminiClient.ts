import { GoogleGenAI, ThinkingLevel } from '@google/genai';

/**
 * Editable ordered list of Gemini models.
 * Index 0 is the primary model. If the primary model still fails after 2 retries,
 * execution falls back sequentially through the remaining models
 * (including gemini-2.5-pro -> gemini-2.5-flash -> gemini-2.5-flash-lite).
 */
export const GEMINI_MODEL_FALLBACK_CHAIN: readonly string[] = [
  'gemini-4-hydrogen',
  'gemini-2.5-pro',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.5-flash-lite',
];

export const GEMINI_RESILIENCE_CONFIG = {
  maxRetries: 5,
  baseDelayMs: 1000,
  maxJitterMs: 500,
  retriesBeforeFallback: 2,
  requestTimeoutMs: 60_000,
} as const;

export type GeminiResilienceProgressEvent =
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
    };

export interface GeminiResilientCallOptions {
  contents: string;
  systemInstruction: string;
  responseMimeType?: string;
  responseSchema?: unknown;
  thinkingLevel?: ThinkingLevel;
  models?: readonly string[];
  onProgress?: (event: GeminiResilienceProgressEvent) => void;
}

export interface GeminiResilientCallResult {
  text: string;
  modelUsed: string;
  attemptsUsed: number;
  fallbackUsed: boolean;
}

export class GeminiCallError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;

  constructor(message: string, status: number, code: string, retryable: boolean) {
    super(message);
    this.name = 'GeminiCallError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    throw new GeminiCallError(
      'The AI service API key is not configured. Please add your Gemini API key in Settings > Secrets.',
      401,
      'MISSING_API_KEY',
      false,
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractStatusCode(err: unknown): number | null {
  if (err && typeof err === 'object') {
    const rec = err as Record<string, unknown>;
    if (typeof rec.status === 'number') return rec.status;
    if (typeof rec.statusCode === 'number') return rec.statusCode;
    if (typeof rec.code === 'number') return rec.code;
    if (rec.error && typeof rec.error === 'object') {
      const nested = rec.error as Record<string, unknown>;
      if (typeof nested.code === 'number') return nested.code;
    }
  }
  const msg = err instanceof Error ? err.message : String(err);
  const match = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : null;
}

function classifyError(err: unknown): {
  status: number;
  code: string;
  retryable: boolean;
  switchModelImmediately: boolean;
  friendlyReason: string;
} {
  if (err instanceof GeminiCallError) {
    return {
      status: err.status,
      code: err.code,
      retryable: err.retryable,
      switchModelImmediately: false,
      friendlyReason: err.message,
    };
  }

  const raw = err instanceof Error ? err.message : String(err);
  const upper = raw.toUpperCase();
  const statusCode = extractStatusCode(err);

  // Non-retryable client/auth errors (400, 401, 403)
  if (
    statusCode === 401 ||
    statusCode === 403 ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('UNAUTHENTICATED')
  ) {
    return {
      status: statusCode ?? 403,
      code: 'AUTH_ERROR',
      retryable: false,
      switchModelImmediately: false,
      friendlyReason: 'AI authentication failed. Please verify your Gemini API key in Settings > Secrets.',
    };
  }

  if (statusCode === 400 || upper.includes('INVALID_ARGUMENT')) {
    return {
      status: 400,
      code: 'BAD_REQUEST',
      retryable: false,
      switchModelImmediately: false,
      friendlyReason: 'The dataset summary could not be processed by the AI model. Try selecting fewer columns or simplifying the objective.',
    };
  }

  // Model not found: switch immediately if another fallback model exists
  if (statusCode === 404 || upper.includes('NOT_FOUND')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      retryable: true,
      switchModelImmediately: true,
      friendlyReason: 'Requested model was unavailable',
    };
  }

  // Timeout errors
  if (
    (err instanceof Error && err.name === 'AbortError') ||
    upper.includes('REQUEST_TIMEOUT') ||
    upper.includes('TIMEOUT') ||
    upper.includes('ABORTED')
  ) {
    return {
      status: 504,
      code: 'TIMEOUT',
      retryable: true,
      switchModelImmediately: false,
      friendlyReason: 'Request timed out after 60 seconds',
    };
  }

  // 429 Rate limit / quota
  if (statusCode === 429 || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('RATE_LIMIT')) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      retryable: true,
      switchModelImmediately: false,
      friendlyReason: 'Rate limit reached (429)',
    };
  }

  // 503 Unavailable / 500 Internal / 502 / 504 / Network failures
  if (
    statusCode === 503 ||
    statusCode === 500 ||
    statusCode === 502 ||
    statusCode === 504 ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('INTERNAL') ||
    upper.includes('ECONNRESET') ||
    upper.includes('ECONNREFUSED') ||
    upper.includes('ENOTFOUND') ||
    upper.includes('ETIMEDOUT') ||
    upper.includes('FETCH FAILED') ||
    upper.includes('NETWORK') ||
    upper.includes('EMPTY_RESPONSE')
  ) {
    return {
      status: statusCode ?? 503,
      code: statusCode === 500 ? 'INTERNAL_ERROR' : 'SERVICE_UNAVAILABLE',
      retryable: true,
      switchModelImmediately: false,
      friendlyReason: `Model service busy (${statusCode ?? 503})`,
    };
  }

  // Default: treat unknown transient transport failure as retryable
  return {
    status: 503,
    code: 'TRANSIENT_FAILURE',
    retryable: true,
    switchModelImmediately: false,
    friendlyReason: 'Temporary connection issue',
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function supportsThinkingLevel(modelName: string): boolean {
  return modelName.startsWith('gemini-3') || modelName.startsWith('gemini-4');
}

async function invokeModelWithTimeout(
  ai: GoogleGenAI,
  model: string,
  options: GeminiResilientCallOptions,
  timeoutMs: number,
): Promise<string> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new GeminiCallError('REQUEST_TIMEOUT: Gemini request exceeded 60s limit', 504, 'TIMEOUT', true));
    }, timeoutMs);
  });

  const config: Record<string, unknown> = {
    systemInstruction: options.systemInstruction,
    abortSignal: controller.signal,
  };
  if (options.responseMimeType) {
    config.responseMimeType = options.responseMimeType;
  }
  if (options.responseSchema) {
    config.responseSchema = options.responseSchema;
  }
  if (options.thinkingLevel && supportsThinkingLevel(model)) {
    config.thinkingConfig = { thinkingLevel: options.thinkingLevel };
  }

  const callPromise = ai.models
    .generateContent({
      model,
      contents: options.contents,
      config,
    })
    .then((response) => {
      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('EMPTY_RESPONSE: Gemini returned empty text.');
      }
      return text;
    });

  try {
    return await Promise.race([callPromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Central resilient wrapper for every Gemini API call.
 * - Up to 5 retries with exponential backoff (1s, 2s, 4s, 8s, 16s) + 0-500ms jitter
 * - Never retries 400 / 401 / 403 errors
 * - Switches down GEMINI_MODEL_FALLBACK_CHAIN after 2 retries on the primary model (or immediately on 404)
 * - Enforces a 60s request timeout treated as retryable
 * - Logs every retry and model fallback to the console
 */
export async function callGeminiWithResilience(
  options: GeminiResilientCallOptions,
): Promise<GeminiResilientCallResult> {
  const ai = createGeminiClient();
  const models = options.models && options.models.length > 0 ? options.models : GEMINI_MODEL_FALLBACK_CHAIN;
  const { maxRetries, baseDelayMs, maxJitterMs, retriesBeforeFallback, requestTimeoutMs } =
    GEMINI_RESILIENCE_CONFIG;

  let modelIndex = 0;
  let retriesOnCurrentModel = 0;
  let lastClassified = {
    status: 503,
    code: 'SERVICE_UNAVAILABLE',
    friendlyReason: 'The AI service is temporarily busy. Please try again in a minute.',
  };

  for (let retryIndex = 0; retryIndex <= maxRetries; retryIndex++) {
    const attemptNumber = retryIndex + 1;
    const currentModel = models[modelIndex];

    options.onProgress?.({
      type: 'status',
      attempt: attemptNumber,
      maxRetries,
      model: currentModel,
      message:
        retryIndex === 0
          ? `Analyzing dataset with ${currentModel}...`
          : `Retrying with ${currentModel} (attempt ${retryIndex} of ${maxRetries})...`,
    });

    try {
      const text = await invokeModelWithTimeout(ai, currentModel, options, requestTimeoutMs);
      if (retryIndex > 0 || modelIndex > 0) {
        console.info(
          `[GeminiResilience] Succeeded on model="${currentModel}" after ${attemptNumber} attempt(s).`,
        );
      }
      return {
        text,
        modelUsed: currentModel,
        attemptsUsed: attemptNumber,
        fallbackUsed: modelIndex > 0,
      };
    } catch (err: unknown) {
      const classified = classifyError(err);
      lastClassified = {
        status: classified.status,
        code: classified.code,
        friendlyReason: classified.friendlyReason,
      };

      console.warn(
        `[GeminiResilience] Attempt ${attemptNumber} failed on model="${currentModel}" | code=${classified.code} status=${classified.status} retryable=${classified.retryable} | ${err instanceof Error ? err.message : String(err)}`,
      );

      // Fail fast on 400 / 401 / 403
      if (!classified.retryable) {
        throw new GeminiCallError(classified.friendlyReason, classified.status, classified.code, false);
      }

      // If 404 MODEL_NOT_FOUND and no fallback models remain, stop immediately
      if (classified.switchModelImmediately && modelIndex >= models.length - 1) {
        break;
      }

      // No retries left
      if (retryIndex === maxRetries) {
        break;
      }

      const nextRetryNumber = retryIndex + 1;
      const shouldFallback =
        modelIndex < models.length - 1 &&
        (classified.switchModelImmediately || retriesOnCurrentModel >= retriesBeforeFallback);

      if (shouldFallback) {
        const previousModel = currentModel;
        modelIndex += 1;
        retriesOnCurrentModel = 0;
        const nextModel = models[modelIndex];
        console.warn(
          `[GeminiResilience] Switching fallback model: "${previousModel}" -> "${nextModel}" before retry ${nextRetryNumber}/${maxRetries}.`,
        );
        options.onProgress?.({
          type: 'fallback',
          attempt: nextRetryNumber,
          maxRetries,
          fromModel: previousModel,
          toModel: nextModel,
          message: `Model is busy, switching to ${nextModel} and retrying (attempt ${nextRetryNumber} of ${maxRetries})...`,
        });
      } else {
        retriesOnCurrentModel += 1;
      }

      if (classified.switchModelImmediately) {
        // Immediate switch to next model on 404 without waiting out exponential backoff
        continue;
      }

      const exponentialMs = baseDelayMs * Math.pow(2, retryIndex);
      const jitterMs = Math.floor(Math.random() * (maxJitterMs + 1));
      const delayMs = exponentialMs + jitterMs;

      console.info(
        `[GeminiResilience] Waiting ${delayMs}ms (base=${exponentialMs}ms + jitter=${jitterMs}ms) before retry ${nextRetryNumber}/${maxRetries} on model="${models[modelIndex]}".`,
      );

      options.onProgress?.({
        type: 'retry',
        attempt: nextRetryNumber,
        maxRetries,
        model: models[modelIndex],
        delayMs,
        message: `Model is busy, retrying (attempt ${nextRetryNumber} of ${maxRetries})...`,
      });

      await sleep(delayMs);
    }
  }

  console.error(
    `[GeminiResilience] Exhausted all ${maxRetries} retries across fallback chain [${models.join(' -> ')}]. Last error: ${lastClassified.code} (${lastClassified.status}).`,
  );

  throw new GeminiCallError(
    'The AI service is temporarily busy. Please try again in a minute.',
    lastClassified.status >= 500 || lastClassified.status === 429 ? lastClassified.status : 503,
    lastClassified.code,
    true,
  );
}
