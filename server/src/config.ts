const need = (k: string): string => {
  const v = process.env[k];
  if (!v) throw new Error(`Missing env var ${k}`);
  return v;
};

export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: need('DATABASE_URL'),
  jwtSecret: need('JWT_SECRET'),
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
  seed: {
    fanEmail: process.env.SEED_FAN_EMAIL,
    fanPassword: process.env.SEED_FAN_PASSWORD,
    adminEmail: process.env.SEED_ADMIN_EMAIL,
    adminPassword: process.env.SEED_ADMIN_PASSWORD,
  },
  sim: {
    // Brief: at least one ball every 3 seconds.
    defaultIntervalMs: Number(process.env.SIM_INTERVAL_MS ?? 3000),
    enabled: process.env.SIM_ENABLED !== 'false',
  },
  ai: {
    geminiKey: process.env.GEMINI_API_KEY,
    geminiModel: process.env.GEMINI_MODEL ?? 'gemini-flash-latest',
    // Second provider: any OpenAI-compatible chat endpoint (Groq by default, or NVIDIA NIM, OpenRouter...).
    // The old GROQ_* names still work.
    fallbackKey: process.env.FALLBACK_AI_KEY ?? process.env.GROQ_API_KEY,
    fallbackBaseUrl: process.env.FALLBACK_AI_BASE_URL ?? 'https://api.groq.com/openai/v1',
    // Reasoning models spend tokens thinking before they answer, so this needs headroom over the 60-token line.
    fallbackMaxTokens: Number(process.env.FALLBACK_AI_MAX_TOKENS ?? 600),
    fallbackModel: process.env.FALLBACK_AI_MODEL ?? process.env.GROQ_MODEL ?? 'llama-3.1-8b-instant',
    timeoutMs: Number(process.env.AI_TIMEOUT_MS ?? 2500),
    // Hard cap on AI calls per minute so the free tiers last. Over budget = plain line.
    maxCallsPerMinute: Number(process.env.AI_MAX_CALLS_PER_MIN ?? 12),
  },
};
