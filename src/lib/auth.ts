import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';

const SECRET = new TextEncoder().encode(process.env.JWT_SECRET || 'dev_secret_change_me_32chars!!');
const COOKIE = 'lims_session';
const EXPIRY = '12h';

export type Role = 'admin' | 'receptionist';

export interface SessionPayload {
  userId: string;
  username: string;
  name: string;
  role: Role;
}

export async function signToken(payload: SessionPayload) {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(EXPIRY)
    .sign(SECRET);
}

export async function verifyToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, SECRET);
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}

export async function getSession(): Promise<SessionPayload | null> {
  const token = cookies().get(COOKIE)?.value;
  if (!token) return null;
  return verifyToken(token);
}

export function setSessionCookie(res: NextResponse, token: string) {
  res.cookies.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 12,
  });
}

export function clearSessionCookie(res: NextResponse) {
  res.cookies.set(COOKIE, '', { maxAge: 0, path: '/' });
}

export async function requireAuth(req: NextRequest, ...roles: Role[]): Promise<SessionPayload> {
  const token = req.cookies.get(COOKIE)?.value;
  if (!token) throw new AuthError('UNAUTHORIZED', 'Not authenticated', 401);
  const session = await verifyToken(token);
  if (!session) throw new AuthError('UNAUTHORIZED', 'Invalid session', 401);
  if (roles.length && !roles.includes(session.role)) {
    throw new AuthError('FORBIDDEN', 'Insufficient permissions', 403);
  }
  return session;
}

export class AuthError extends Error {
  constructor(public code: string, message: string, public status: number) {
    super(message);
  }
}

export function apiError(code: string, message: string, status = 400) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export function withAuth(...roles: Role[]) {
  return function (handler: (req: NextRequest, ctx: { session: SessionPayload; params?: Record<string, string> }, params?: Record<string, string>) => Promise<NextResponse>) {
    return async (req: NextRequest, ctx?: { params?: Record<string, string> }) => {
      try {
        const session = await requireAuth(req, ...roles);
        return handler(req, { session, params: ctx?.params }, ctx?.params);
      } catch (e) {
        if (e instanceof AuthError) return apiError(e.code, e.message, e.status);
        throw e;
      }
    };
  };
}
