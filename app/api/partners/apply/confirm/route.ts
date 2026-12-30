import { noteProblem } from '@/lib/db';
import { isMailConfigured, sendMail, siteUrl } from '@/lib/mailer';
import { applicationById, applicationByToken, applicationNotifyEmail, applicationWaitingMail, confirmApplication } from '@/lib/partner-applications';
import { go } from '@/lib/text-http';

export const dynamic = 'force-dynamic';

/** The button on the confirm page. Puts the application in front of the owner, once. */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const token = String(form?.get('token') ?? '');
  const app = await applicationByToken(token);
  if (!app) return go(request, '/partner-program/confirm');
  try {
    const first = await confirmApplication(app.id);
    const owner = applicationNotifyEmail();
    if (first && owner && isMailConfigured()) {
      const fresh = (await applicationById(app.id)) ?? app;
      await sendMail(applicationWaitingMail(owner, fresh, siteUrl())).catch((e) => noteProblem('partner-apply', `The "application waiting" email failed: ${e instanceof Error ? e.message : 'error'}`));
    }
  } catch (e) {
    await noteProblem('partner-apply', e instanceof Error ? e.message : 'unknown error');
    return go(request, `/partner-program/confirm?token=${encodeURIComponent(token)}&say=error`);
  }
  return go(request, '/partner-program/confirm?say=done');
}
