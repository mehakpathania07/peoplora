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

export function createRateLimiter(options: { windowMs: number; maxRequests: number }) {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    // Periodically prune expired entries to keep memory bounded
    if (buckets.size > 500) {
      for (const [key, entry] of buckets) {
        if (entry.resetAt <= now) buckets.delete(key);
      }
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const current = buckets.get(ip);
    if (!current || current.resetAt <= now) {
      buckets.set(ip, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (current.count >= options.maxRequests) {
      const retrySeconds = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySeconds));
      res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    current.count += 1;
    next();
  };
}
