import { NextResponse } from 'next/server';
import { noteProblem } from './db';
import { type Activated, hostNotifyEmail } from './host-billing';
import { hostWelcomeMail, ownerNewHostMail } from './host-mail';
import { isMailConfigured, sendMail, siteUrl } from './mailer';
import { SITE } from './site';
import { count, type SiteEvent } from './track';

export const notFound404 = () => new NextResponse('Not found', { status: 404 });

/** The two emails that follow a new host account. A mail problem is noted, never thrown: the account already exists. */
export async function sendNewHostMails(done: Activated, send: typeof sendMail = sendMail): Promise<void> {
  if (!done.isNew || !isMailConfigured()) return;
  const site = siteUrl();
  await send(hostWelcomeMail(done.host, site)).catch((e) => noteProblem('host-mail', `Welcome email failed: ${e instanceof Error ? e.message : 'error'}`));
  const owner = hostNotifyEmail();
  if (owner) await send(ownerNewHostMail(owner, done.host, site)).catch((e) => noteProblem('host-mail', `New-host email to the owner failed: ${e instanceof Error ? e.message : 'error'}`));
}

/**
 * Counts a host event with nothing from the visitor's request attached. Host pages carry a login
 * cookie and signed links in their addresses, and neither may ride along to the analytics.
 */
export const countHost = (event: Extract<SiteEvent, `Host ${string}`>) => count(event, {}, new Request(`${SITE}/hosts`));
