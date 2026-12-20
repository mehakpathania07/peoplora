import type { Request, Response, NextFunction } from 'express';
import { getServerEnv } from '../lib/env.ts';

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  next();
}

export function apiCors(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  const { APP_URL } = getServerEnv();

  const allowedOrigins = new Set<string>();
  if (APP_URL) {
    try {
      allowedOrigins.add(new URL(APP_URL).origin);
    } catch {
      // Ignore malformed APP_URL
    }
  }
  const SAFE_HOST_RE = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;
  const hostCandidates = APP_URL ? [req.headers.host] : [req.headers.host, req.headers['x-forwarded-host']];
  for (const raw of hostCandidates) {
    if (typeof raw !== 'string') continue;
    const candidate = raw.split(',')[0].trim();
    if (candidate && SAFE_HOST_RE.test(candidate)) {
      allowedOrigins.add(`https://${candidate}`);
      allowedOrigins.add(`http://${candidate}`);
    }
  }

  if (origin && allowedOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  next();
}
