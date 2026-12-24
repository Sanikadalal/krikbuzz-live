import { config } from '../config.js';

export interface GenOptions {
  system: string;
  prompt: string;
  /** Ask the model for a JSON object. */
  json?: boolean;
  maxTokens?: number;
  /** High priority calls (moderation, ask) may use the whole per-minute budget; commentary only part of it. */
  priority?: 'high' | 'low';
}
export interface GenResult {
  text: string;
  provider: 'gemini' | 'fallback';
}

// Free tiers have small quotas, so every call goes through a per-minute budget.
const calls: number[] = [];
function takeBudget(priority: 'high' | 'low'): boolean {
  const now = Date.now();
  while (calls.length && now - calls[0]! > 60_000) calls.shift();
  const cap = priority === 'high' ? config.ai.maxCallsPerMinute : Math.floor(config.ai.maxCallsPerMinute * 0.6);
  if (calls.length >= cap) return false;
  calls.push(now);
  return true;
}

// After three failures in a row a provider is skipped for 30 seconds instead of burning the timeout every ball.
const breaker: Record<string, { fails: number; until: number }> = {
  gemini: { fails: 0, until: 0 },
  fallback: { fails: 0, until: 0 },
};
const lastWarn: Record<string, number> = { gemini: 0, fallback: 0 };
const ok = (p: string) => (breaker[p]!.fails = 0);
const fail = (p: string) => {
  const b = breaker[p]!;
  if (++b.fails >= 3) b.until = Date.now() + 30_000;
};

async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await run(ctl.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function gemini(o: GenOptions, signal: AbortSignal): Promise<string> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${config.ai.geminiModel}:generateContent`,
    {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': config.ai.geminiKey! },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: o.system }] },
        contents: [{ role: 'user', parts: [{ text: o.prompt }] }],
        generationConfig: {
          temperature: 0.4,
          // Newer Gemini models may think first, and thinking counts against this limit.
          maxOutputTokens: Math.max(o.maxTokens ?? 120, 400),
          ...(o.json ? { responseMimeType: 'application/json' } : {}),
        },
      }),
    },
  );
  if (!res.ok) throw new Error(`gemini ${res.status}`);
  const data: any = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== 'string' || !text.trim()) throw new Error('gemini empty');
  return text.trim();
}

async function fallback(o: GenOptions, signal: AbortSignal): Promise<string> {
  const res = await fetch(`${config.ai.fallbackBaseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${config.ai.fallbackKey}` },
    body: JSON.stringify({
      model: config.ai.fallbackModel,
      temperature: 0.4,
      max_tokens: Math.max(o.maxTokens ?? 120, config.ai.fallbackMaxTokens),
      // OpenRouter: keep reasoning models short. Other providers ignore this.
      reasoning: { effort: 'low' },
      messages: [{ role: 'system', content: o.system }, { role: 'user', content: o.prompt }],
      ...(o.json ? { response_format: { type: 'json_object' } } : {}),
    }),
  });
  if (!res.ok) throw new Error(`fallback ${res.status}`);
  const data: any = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) throw new Error('fallback empty');
  return text.trim();
}

/**
 * Gemini first, the OpenAI-compatible fallback second, then null. Never throws and never waits longer than the timeout
 * per provider, so callers can always fall back to a plain line. The live feed never awaits this.
 */
export async function generate(o: GenOptions): Promise<GenResult | null> {
  if (!takeBudget(o.priority ?? 'high')) return null;
  const chain: Array<['gemini' | 'fallback', boolean, typeof gemini]> = [
    ['gemini', !!config.ai.geminiKey, gemini],
    ['fallback', !!config.ai.fallbackKey, fallback],
  ];
  for (const [name, enabled, run] of chain) {
    if (!enabled || Date.now() < breaker[name]!.until) continue;
    try {
      const text = await withTimeout(config.ai.timeoutMs, (signal) => run(o, signal));
      ok(name);
      return { text, provider: name };
    } catch (e) {
      fail(name);
      // Status or error name only, never the key. Logged at most once a minute per provider.
      if (Date.now() - lastWarn[name]! > 60_000) {
        lastWarn[name] = Date.now();
        console.warn(`ai ${name} failed: ${e instanceof Error ? e.message : 'error'}`);
      }
    }
  }
  return null;
}

export const aiConfigured = (): boolean => !!(config.ai.geminiKey || config.ai.fallbackKey);
