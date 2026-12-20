import { getSupabaseClient } from './supabase.ts';

export class ApiClientError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }

  const client = getSupabaseClient();
  if (client) {
    const { data } = await client.auth.getSession();
    const token = data.session?.access_token;
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20_000);
  if (init.signal) {
    if (init.signal.aborted) {
      controller.abort();
    } else {
      init.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }
  }

  let response: Response;
  try {
    response = await fetch(path, { ...init, headers, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiClientError(408, 'Request timed out. Please check your connection and try again.', 'TIMEOUT');
    }
    throw new ApiClientError(0, 'Network error. Please check your connection and try again.', 'NETWORK_ERROR');
  } finally {
    clearTimeout(timeoutId);
  }
  const text = await response.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = {};
    }
  }

  if (!response.ok) {
    const message =
      typeof json.error === 'string' && json.error.trim()
        ? json.error
        : `Request failed with status ${response.status}.`;
    const code = typeof json.code === 'string' ? json.code : 'REQUEST_FAILED';
    throw new ApiClientError(response.status, message, code);
  }

  return json as T;
}
