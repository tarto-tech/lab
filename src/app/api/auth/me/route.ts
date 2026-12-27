import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, apiError, AuthError } from '@/lib/auth';

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    return NextResponse.json({ user: session });
  } catch (e) {
    if (e instanceof AuthError) return apiError(e.code, e.message, e.status);
    throw e;
  }
}
