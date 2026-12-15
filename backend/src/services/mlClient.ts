import { env } from '../config/env.js';

export type SentimentLabel = 'positive' | 'neutral' | 'negative';
export type MealType = 'breakfast' | 'lunch' | 'snacks' | 'dinner';

export interface SentimentResult {
  label: SentimentLabel;
  confidence: number;
  source: 'ml_service' | 'fallback_rule';
}

export interface AttendanceHistoryPoint {
  log_date: string;
  meal_type: MealType;
  actual_count: number;
}

export interface TurnoutResult {
  predicted_count: number;
  method: 'ml_model' | 'fallback_average';
  source: 'ml_service' | 'fallback_sql';
}

export interface CircuitBreakerState {
  state: 'closed' | 'open';
  consecutiveFailures: number;
  openUntil: number | null;
}

const POSITIVE_KEYWORDS = [
  'good',
  'great',
  'tasty',
  'delicious',
  'fresh',
  'clean',
  'awesome',
  'nice',
  'love',
  'loved',
  'amazing',
  'best',
  'mast',
  'badiya',
  'badhiya',
  'swadisht',
  'lazawab',
  'sahi',
  'achha',
  'accha',
  'garam',
  'kadak',
  'crispy',
];

const NEGATIVE_KEYWORDS = [
  'bad',
  'worst',
  'waste',
  'useless',
  'pathetic',
  'horrible',
  'terrible',
  'disgusting',
  'awful',
  'inedible',
  'trash',
  'garbage',
  'tasteless',
  'stale',
  'cold',
  'dirty',
  'unhygienic',
  'bland',
  'salty',
  'oily',
  'raw',
  'undercooked',
  'less',
  'bekar',
  'bakwas',
  'kharab',
  'ganda',
  'gandi',
  'ghatiya',
  'wahiyat',
  'kachra',
  'thanda',
  'kaccha',
  'namak',
  'bhookha',
  'kam',
  'smell',
];

const NEGATIONS = ['not', 'no', 'never', 'nahi', 'nhi', 'mat', 'na'];

/**
 * Fallback Hinglish/English sentiment classifier used when ml-service is unreachable or times out.
 */
export function fallbackSentiment(text: string, rating?: number): SentimentResult {
  const normalized = text
    .toLowerCase()
    .replace(/([a-z])\1{2,}/g, '$1$1')
    .replace(/[^a-z0-9\s]/g, ' ');
  const tokens = normalized.split(/\s+/).filter(Boolean);

  let score = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    const prev = i > 0 ? tokens[i - 1] : '';
    const next = i + 1 < tokens.length ? tokens[i + 1] : '';
    const negated = NEGATIONS.includes(prev) || NEGATIONS.includes(next);

    if (POSITIVE_KEYWORDS.includes(token)) {
      score += negated ? -1.5 : 1.5;
    } else if (NEGATIVE_KEYWORDS.includes(token)) {
      score += negated ? 1.0 : -1.5;
    }
  }

  if (typeof rating === 'number') {
    if (rating >= 4) score += 1.2;
    else if (rating <= 2) score -= 1.2;
  }

  if (score >= 0.75) {
    return {
      label: 'positive',
      confidence: Math.min(0.92, Number((0.62 + score * 0.08).toFixed(2))),
      source: 'fallback_rule',
    };
  }
  if (score <= -0.75) {
    return {
      label: 'negative',
      confidence: Math.min(0.92, Number((0.62 + Math.abs(score) * 0.08).toFixed(2))),
      source: 'fallback_rule',
    };
  }
  return {
    label: 'neutral',
    confidence: 0.6,
    source: 'fallback_rule',
  };
}

export class MlClient {
  private consecutiveFailures = 0;
  private openUntil: number | null = null;

  constructor(
    private readonly baseUrl: string = env.mlServiceUrl,
    private readonly timeoutMs: number = env.mlTimeoutMs,
    private readonly failureThreshold: number = env.mlCircuitBreakerThreshold,
    private readonly cooldownMs: number = env.mlCircuitBreakerCooldownMs
  ) {}

  getBreakerState(): CircuitBreakerState {
    if (this.openUntil !== null && Date.now() >= this.openUntil) {
      this.openUntil = null;
      this.consecutiveFailures = 0;
    }
    return {
      state: this.openUntil !== null ? 'open' : 'closed',
      consecutiveFailures: this.consecutiveFailures,
      openUntil: this.openUntil,
    };
  }

  private recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.openUntil = null;
  }

  private recordFailure(): void {
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= this.failureThreshold) {
      this.openUntil = Date.now() + this.cooldownMs;
    }
  }

  private isCircuitOpen(): boolean {
    return this.getBreakerState().state === 'open';
  }

  private async postJson<T>(path: string, body: unknown): Promise<T> {
    if (this.isCircuitOpen()) {
      throw new Error('ML circuit breaker is open');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`ML service responded with status ${response.status}`);
      }

      const data = (await response.json()) as T;
      this.recordSuccess();
      return data;
    } catch (error) {
      this.recordFailure();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async checkHealth(): Promise<{ reachable: boolean; status: string }> {
    if (this.isCircuitOpen()) {
      return { reachable: false, status: 'circuit_open' };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(this.timeoutMs, 1500));
    try {
      const res = await fetch(`${this.baseUrl}/health`, { signal: controller.signal });
      if (!res.ok) {
        return { reachable: false, status: `http_${res.status}` };
      }
      return { reachable: true, status: 'ok' };
    } catch {
      return { reachable: false, status: 'unreachable' };
    } finally {
      clearTimeout(timer);
    }
  }

  async predictSentiment(text: string, rating?: number): Promise<SentimentResult> {
    try {
      const data = await this.postJson<{ label: SentimentLabel; confidence: number }>(
        '/predict/sentiment',
        { text, rating }
      );
      if (
        data &&
        ['positive', 'neutral', 'negative'].includes(data.label) &&
        typeof data.confidence === 'number'
      ) {
        return {
          label: data.label,
          confidence: Number(Math.max(0, Math.min(1, data.confidence)).toFixed(4)),
          source: 'ml_service',
        };
      }
      return fallbackSentiment(text, rating);
    } catch {
      return fallbackSentiment(text, rating);
    }
  }

  async predictTurnout(params: {
    messId: number;
    mealType: MealType;
    targetDate: string;
    history: AttendanceHistoryPoint[];
    historicalAverage: number;
  }): Promise<TurnoutResult> {
    try {
      const data = await this.postJson<{
        predicted_count: number;
        method: 'ml_model' | 'fallback_average';
      }>('/predict/turnout', {
        mess_id: params.messId,
        meal_type: params.mealType,
        target_date: params.targetDate,
        history: params.history,
      });

      if (data && typeof data.predicted_count === 'number' && !Number.isNaN(data.predicted_count)) {
        return {
          predicted_count: Math.max(0, Math.round(data.predicted_count)),
          method: data.method === 'ml_model' ? 'ml_model' : 'fallback_average',
          source: 'ml_service',
        };
      }
    } catch {
      // Fallback below when ML service is offline or times out
    }

    return {
      predicted_count: Math.max(0, Math.round(params.historicalAverage)),
      method: 'fallback_average',
      source: 'fallback_sql',
    };
  }
}

export const mlClient = new MlClient();
