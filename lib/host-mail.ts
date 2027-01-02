import { HOST_PRICES, HOST_TIER_NAME, HOST_TRIAL_DAYS, type HostPass, type HostTier, hostSizeLine, hostYearlyLine } from './host-rules';
import type { Host } from './hosts';
import type { HostSignup } from './host-billing';
import type { Mail } from './mailer';

/** Emails to cabin hosts, and the one to the owner when a host signs up. Plain words, one button each. */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (cents: number) => `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
export const PASS_LABEL: Record<HostPass, string> = { winter: 'Winter Pass', summer: 'Summer Pass', yearly: 'Yearly' };
export const planLine = (tier: HostTier, pass: HostPass) => `${HOST_TIER_NAME[tier]}, ${PASS_LABEL[pass]}, ${money(HOST_PRICES[tier][pass])}${pass === 'yearly' ? ' a year' : ''}`;

const page = (lines: string[], button: { url: string; label: string } | null, small: string) => `<!doctype html><html><body style="margin:0;padding:24px;background:#F2F5F8;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#12202E">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:14px;padding:24px">
<p style="margin:0 0 6px;font-size:20px;font-weight:800">Live Big Bear</p>
${lines.map((l) => `<p style="margin:0 0 18px;font-size:16px;line-height:1.5">${l}</p>`).join('\n')}
${button ? `<p style="margin:0 0 18px"><a href="${button.url}" style="display:inline-block;background:#1F4E9C;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 22px;border-radius:12px">${button.label}</a></p>` : ''}
<p style="margin:0;font-size:13px;line-height:1.5;color:#4A5B6C">${small}</p>
</div></body></html>`;

/** A free promo spot: proves the address is theirs. Nothing to pay, so no payment wording. */
export function hostPromoConfirmMail(signup: HostSignup, url: string): Mail {
  const plan = `${HOST_TIER_NAME[signup.tier]}, ${PASS_LABEL[signup.pass]}`;
  const text = [`Your free guest road alerts for ${signup.name} on Live Big Bear are one step away.`, '', `Plan: ${plan}. It is free. No card is asked for and nothing renews.`, '', 'Open your guest page here (the link works for 48 hours):', url, '', 'Your spot is held only once you open this link and press the button.', '', 'If this was not you, ignore this email. No page is made.'].join('\n');
  const html = page([`Your free guest road alerts for <strong>${esc(signup.name)}</strong> are one step away.`, `Plan: ${esc(plan)}. It is free. No card is asked for and nothing renews.`], { url, label: 'Open my guest page' }, 'The link works for 48 hours. Your spot is held only once you open it and press the button. If this was not you, ignore this email. No page is made.');
  return { to: signup.email, subject: 'Your free guest road page: one more step', text, html };
}

/** Step one of signup: proves the address is theirs, and leads to payment. */
export function hostConfirmMail(signup: HostSignup, url: string, giftFrom = ''): Mail {
  if (giftFrom) {
    const text = [`${giftFrom} has given you guest road alerts for ${signup.name} on Live Big Bear.`, '', `Plan: ${HOST_TIER_NAME[signup.tier]}, ${PASS_LABEL[signup.pass]}. It is already paid for.`, '', 'Open your guest page here (the link works for 48 hours):', url, '', 'If this was not you, ignore this email. No page is made.'].join('\n');
    const html = page([`<strong>${esc(giftFrom)}</strong> has given you guest road alerts for <strong>${esc(signup.name)}</strong>.`, `Plan: ${esc(HOST_TIER_NAME[signup.tier])}, ${PASS_LABEL[signup.pass]}. It is already paid for.`], { url, label: 'Open my guest page' }, 'The link works for 48 hours. If this was not you, ignore this email. No page is made.');
    return { to: signup.email, subject: 'Your gift: a guest road page for your cabin', text, html };
  }
  // The same words as the hosts page and the payment page: what the size includes and, for yearly, the trial and what follows it.
  const trial = ` ${hostSizeLine(signup.tier)}${signup.pass === 'yearly' ? ` ${hostYearlyLine(signup.tier)}` : ''}`;
  const text = [
    `You asked to set up guest road alerts for ${signup.name} on Live Big Bear.`,
    '',
    `Plan: ${planLine(signup.tier, signup.pass)}.${trial}`,
    '',
    'Continue here to pay and get your guest page (the link works for 48 hours):',
    url,
    '',
    'If this was not you, ignore this email. Nothing is charged and no page is made.',
  ].join('\n');
  const html = page(
    [`You asked to set up guest road alerts for <strong>${esc(signup.name)}</strong>.`, `Plan: ${esc(planLine(signup.tier, signup.pass))}.${trial}`],
    { url, label: 'Continue to payment' },
    'The link works for 48 hours. If this was not you, ignore this email. Nothing is charged and no page is made.',
  );
  return { to: signup.email, subject: 'Finish setting up your guest road page', text, html };
}

/** A link that signs a host in. No passwords. */
export function hostLoginMail(to: string, url: string): Mail {
  const text = ['Here is the link to your Live Big Bear host page (it works for 30 minutes):', url, '', 'If you did not ask for this, ignore this email. Nothing has changed.'].join('\n');
  const html = page(['Here is the link to your host page, where you find your guest link and QR code and manage your plan.'], { url, label: 'Open my host page' }, 'The link works for 30 minutes. If you did not ask for this, ignore this email. Nothing has changed.');
  return { to, subject: 'Your Live Big Bear host page', text, html };
}

/** Sent once, when the account is made. */
export function hostWelcomeMail(host: Host, site: string): Mail {
  const guest = `${site}/p/${host.slug}`;
  const text = [
    `Your guest road page for ${host.name} is ready:`,
    guest,
    '',
    'Paste that link into your booking message, or print the QR code from your host page.',
    '',
    `To get back to your host page later, go to ${site}/hosts/login and enter this email address. We send you a link, so there is no password to remember.`,
  ].join('\n');
  const html = page(
    [`Your guest road page for <strong>${esc(host.name)}</strong> is ready:<br><a href="${guest}">${guest}</a>`, 'Paste that link into your booking message, or print the QR code from your host page.'],
    { url: `${site}/hosts/login`, label: 'Open my host page' },
    'To sign in, enter this email address and we send you a link. There is no password to remember.',
  );
  return { to: host.email, subject: `Your guest road page for ${host.name} is ready`, text, html };
}

/** To the owner, each time a host signs up by themselves. */
export function ownerNewHostMail(to: string, host: Host, site: string): Mail {
  const lines = [
    `A new cabin host signed up: ${host.name}`,
    `Email: ${host.email}`,
    `Plan: ${planLine(host.tier, host.pass)}${host.status === 'trialing' ? ' (on the free trial)' : ''}`,
    `Guest page: ${site}/p/${host.slug}`,
    '',
    `If the name should not be on a road page, switch them off at ${site}/partners/admin#hosts. That takes their name down at once. Refunds are made in Stripe.`,
  ];
  return { to, subject: `New cabin host: ${host.name}`, text: lines.join('\n'), html: page(lines.filter(Boolean).map(esc), null, 'Sent by Live Big Bear because a host signed up.') };
}
