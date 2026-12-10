import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { REMEMBER_COOKIE, rememberedId } from '@/lib/remember';

export const dynamic = 'force-dynamic';

/**
 * Says only whether this device carries a valid "remember this device" cookie. It looks nothing
 * up and reveals nothing about anyone else: the answer is about the caller's own browser.
 */
export async function GET() {
  const known = rememberedId((await cookies()).get(REMEMBER_COOKIE)?.value) !== null;
  return NextResponse.json({ known }, { headers: { 'Cache-Control': 'no-store' } });
}
