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

export async function apiDownloadBlob(
  path: string,
  fallbackFilename: string
): Promise<{ blob: Blob; filename: string }> {
  const headers = new Headers();
  const client = getSupabaseClient();
  if (client) {
    const { data } = await client.auth.getSession();
    const token = data.session?.access_token;
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30_000);
  let response: Response;
  try {
    response = await fetch(path, { method: 'GET', headers, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiClientError(408, 'Export timed out. Please try again.', 'TIMEOUT');
    }
    throw new ApiClientError(0, 'Network error while downloading report.', 'NETWORK_ERROR');
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    let message = `Export failed with status ${response.status}.`;
    let code = 'EXPORT_FAILED';
    try {
      const json = (await response.json()) as Record<string, unknown>;
      if (typeof json.error === 'string' && json.error.trim()) message = json.error;
      if (typeof json.code === 'string') code = json.code;
    } catch {
      // Non-JSON error body
    }
    throw new ApiClientError(response.status, message, code);
  }

  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/i);
  const rawName = match?.[1] || fallbackFilename;
  const filename = rawName.replace(/[^a-zA-Z0-9._-]/g, '_') || fallbackFilename;
  const blob = await response.blob();
  return { blob, filename };
}

