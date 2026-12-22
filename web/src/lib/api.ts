import { API_URL } from './config';

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T;
}

/** Thin fetch wrapper. Never throws: network failure comes back as status 0 so screens can show an error state. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- callers name the shape they expect
export async function api<T = any>(
  path: string,
  opts: { method?: string; body?: unknown; token?: string | null } = {},
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(`${API_URL}/api${path}`, {
      method: opts.method ?? (opts.body ? 'POST' : 'GET'),
      headers: {
        ...(opts.body ? { 'content-type': 'application/json' } : {}),
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data: data as T };
  } catch {
    return { ok: false, status: 0, data: {} as T };
  }
}
