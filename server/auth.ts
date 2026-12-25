import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { config } from './config.js';

interface SessionPayload {
  role: 'admin';
  label: string;
  exp: number;
}

function sign(data: string): string {
  return crypto.createHmac('sha256', config.sessionSecret).update(data).digest('base64url');
}

export function createAdminToken(label = 'Administrator'): string {
  const payload: SessionPayload = {
    role: 'admin',
    label,
    exp: Date.now() + 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${encoded}.${sign(encoded)}`;
}

export function verifyAdminToken(token: string | undefined): SessionPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = sign(encoded);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (payload.exp < Date.now() || payload.role !== 'admin') return null;
    return payload;
  } catch {
    return null;
  }
}

export function checkPassphrase(input: string): boolean {
  if (!config.adminPassphrase) return false;
  const a = Buffer.from(input);
  const b = Buffer.from(config.adminPassphrase);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const auth = req.headers.authorization;
  const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : undefined;
  const session = verifyAdminToken(token);
  if (!session) {
    res.status(401).json({ error: 'Unauthorized: valid admin session required.' });
    return;
  }
  (req as Request & { admin?: SessionPayload }).admin = session;
  next();
}
