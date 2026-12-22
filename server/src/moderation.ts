import { generate } from './ai/client.js';

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  source: 'rules' | 'ai' | 'none';
}

// Squash leetspeak, spacing tricks and repeated letters so "f u c k" and "fuuuck" still match.
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };
export function normalise(text: string): string {
  return text.toLowerCase().replace(/[01345 7@$!]/g, (c) => LEET[c] ?? c).replace(/[^a-z\s]/g, '').replace(/(.)\1{2,}/g, '$1$1');
}
const squash = (t: string) => t.replace(/\s+/g, '');

// Profanity and slurs are blocked outright. This list is deliberately short; the AI check covers the grey areas.
const BLOCKED = [
  'fuck', 'shit', 'bitch', 'bastard', 'asshole', 'cunt', 'dickhead', 'whore', 'slut', 'retard', 'faggot', 'nigger',
  'madarchod', 'bhenchod', 'behenchod', 'chutiya', 'gandu', 'randi', 'harami',
];
// Insults aimed at someone, and threats. Plain banter about a shot ("stupid slog") is allowed.
const INSULT = /\b(you|u|ur|your|youre|yourself)\b.{0,20}\b(idiot|moron|stupid|loser|trash|garbage|dumb|clown|useless|pathetic|ugly|fat)\b/;
const THREAT = /\b(kill|murder|hurt|beat|rape)\b.{0,15}\b(you|u|him|her|them|yourself|family)\b|\bgo (die|kill yourself)\b|\bkys\b/;

export function checkRules(text: string): ModerationResult {
  const n = normalise(text);
  const s = squash(n);
  const one = (t: string) => t.replace(/(.)\1+/g, '$1'); // fuuuck -> fuck, asshole -> ashole on both sides
  const sn = one(s), nn = one(n);
  for (const w of BLOCKED) if (n.includes(w) || s.includes(w) || nn.includes(one(w)) || sn.includes(one(w))) return { allowed: false, reason: 'abusive language', source: 'rules' };
  if (INSULT.test(n)) return { allowed: false, reason: 'personal insult', source: 'rules' };
  if (THREAT.test(n)) return { allowed: false, reason: 'threat', source: 'rules' };
  return { allowed: true, source: 'none' };
}

const SYSTEM =
  'You moderate a live cricket fan chat. Decide if the message is abusive: slurs, hate, harassment, threats, ' +
  'sexual content, or doxxing. Banter about players or the match, even harsh, is fine. ' +
  'Reply with JSON only: {"abusive": true|false, "reason": "<five words max>"}.';

/**
 * Rules first (instant, deterministic), then an AI check for what rules miss. If the AI is
 * slow, down or out of quota, the rules verdict stands: chat never waits on a provider.
 */
export async function moderate(text: string): Promise<ModerationResult> {
  const r = checkRules(text);
  if (!r.allowed) return r;
  const ai = await generate({ system: SYSTEM, prompt: text.slice(0, 300), json: true, maxTokens: 40, priority: 'high' });
  if (!ai) return r;
  try {
    const v = JSON.parse(ai.text) as { abusive?: boolean; reason?: string };
    if (v.abusive === true) return { allowed: false, reason: String(v.reason ?? 'abusive').slice(0, 60), source: 'ai' };
  } catch {
    // unparseable verdict: ignore it, the rules already passed
  }
  return r;
}

/** 5 messages per 10 seconds per fan. In memory: fine for one instance, see ARCHITECTURE.md for the scale-out path. */
const windows = new Map<number, number[]>();
export function chatRateLimit(userId: number, now = Date.now()): { ok: true } | { ok: false; retryAfterMs: number } {
  const recent = (windows.get(userId) ?? []).filter((t) => now - t < 10_000);
  if (recent.length >= 5) {
    windows.set(userId, recent);
    return { ok: false, retryAfterMs: 10_000 - (now - recent[0]!) };
  }
  recent.push(now);
  windows.set(userId, recent);
  return { ok: true };
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of windows) if (!v.some((t) => now - t < 10_000)) windows.delete(k);
}, 60_000).unref();
