import crypto from 'crypto';
import { NextResponse } from 'next/server';

export const ADMIN_COOKIE_NAME = 'footy_arena_admin';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface AdminSessionPayload {
  id: number;
  name: string;
  username: string;
  role: 'ADMIN';
  exp: number;
}

function getSigningSecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.DATABASE_URL ||
    'footy-arena-local-dev-secret'
  );
}

export function signAdminToken(payload: Omit<AdminSessionPayload, 'exp'>): string {
  const fullPayload: AdminSessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAdminToken(token?: string | null): AdminSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AdminSessionPayload;
    if (!decoded || decoded.role !== 'ADMIN' || !decoded.id) return null;
    if (decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

export function getAdminSessionFromRequest(request: Request): AdminSessionPayload | null {
  const token = parseCookieHeader(request.headers.get('cookie'), ADMIN_COOKIE_NAME);
  return verifyAdminToken(token);
}

export function requireAdminSession(request: Request):
  | { session: AdminSessionPayload; errorResponse: null }
  | { session: null; errorResponse: NextResponse } {
  const session = getAdminSessionFromRequest(request);
  if (!session) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: 'Admin authentication required. Please unlock the Admin Control Room.' },
        { status: 401 }
      ),
    };
  }
  return { session, errorResponse: null };
}

function isHttpsRequest(request?: Request): boolean {
  if (!request) return false;
  const proto = request.headers.get('x-forwarded-proto');
  if (proto) return proto.split(',')[0].trim().toLowerCase() === 'https';
  return request.url.startsWith('https://');
}

export function attachAdminCookie(
  response: NextResponse,
  payload: Omit<AdminSessionPayload, 'exp'>,
  request?: Request
): NextResponse {
  const token = signAdminToken(payload);
  response.cookies.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsRequest(request),
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
  return response;
}

export function clearAdminCookie(response: NextResponse, request?: Request): NextResponse {
  response.cookies.set(ADMIN_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsRequest(request),
    path: '/',
    maxAge: 0,
  });
  return response;
}
