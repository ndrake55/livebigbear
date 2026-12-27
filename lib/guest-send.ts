import type { Guest, GuestDeps } from './guests';
import { guestManageToken } from './guests';
import { HOST_TIER_NAME } from './host-rules';
import type { Host } from './hosts';
import { isMailConfigured, type Mail, sendMail, siteUrl } from './mailer';
import { isSmsConfigured, sendText } from './sms';

/** The emails guests get, the emails hosts get about their allowance, and the real senders. */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const day = (d: Date | null) => (d ? new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'long', month: 'long', day: 'numeric' }).format(d) : '');
export const stayEndText = day;

const page = (lines: string[], button: { url: string; label: string } | null, small: string) => `<!doctype html><html><body style="margin:0;padding:24px;background:#F2F5F8;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#12202E">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:14px;padding:24px">
<p style="margin:0 0 6px;font-size:20px;font-weight:800">Live Big Bear</p>
${lines.map((l) => `<p style="margin:0 0 18px;font-size:16px;line-height:1.5">${l}</p>`).join('\n')}
${button ? `<p style="margin:0 0 18px"><a href="${button.url}" style="display:inline-block;background:#1F4E9C;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 22px;border-radius:12px">${button.label}</a></p>` : ''}
<p style="margin:0;font-size:13px;line-height:1.5;color:#4A5B6C">${small}</p>
</div></body></html>`;

/** Sent when a guest asks for email alerts. Nothing is sent after it until the link is used. */
export function guestConfirmMail(guest: Guest, host: Host, url: string): Mail {
  const text = [
    `You asked for road alerts for your stay in Big Bear, from the guest page of ${host.name}.`,
    '',
    `Confirm here and they start now, for ${guest.stayDays} days (the link works for 48 hours):`,
    url,
    '',
    'If this was not you, ignore this email. You will not hear from us again.',
  ].join('\n');
  const html = page([`You asked for road alerts for your stay in Big Bear, from the guest page of <strong>${esc(host.name)}</strong>.`, `Confirm and they start now, for ${guest.stayDays} days.`], { url, label: 'Turn on my road alerts' }, 'The link works for 48 hours. If this was not you, ignore this email. You will not hear from us again.');
  return { to: guest.email, subject: 'Confirm road alerts for your Big Bear stay', text, html };
}

/** A road alert, or the morning summary, for one guest. Every one carries a way to stop. */
export function guestAlertMail(guest: Guest, host: Host, subject: string, lines: string[], site: string): Mail {
  const manage = `${site}/guest/manage?token=${encodeURIComponent(guestManageToken(guest.id))}`;
  const guestPage = `${site}/p/${host.slug}`;
  const until = day(guest.endsAt);
  const text = [...lines, '', `Live road conditions: ${guestPage}`, '', `You get these because you asked for road alerts for your stay, through ${until}, on the guest page of ${host.name}.`, `Change your dates or stop these emails: ${manage}`].join('\n');
  const html = page(
    [...lines.map((l) => `<strong>${esc(l)}</strong>`)],
    { url: guestPage, label: 'See live road conditions' },
    `You get these because you asked for road alerts for your stay, through ${esc(until)}, on the guest page of ${esc(host.name)}. <a href="${manage}">Change your dates or stop these emails</a>.`,
  );
  return { to: guest.email, subject: `Live Big Bear: ${subject}`.slice(0, 140), text, html, unsubscribeUrl: `${site}/api/guest/stop?token=${encodeURIComponent(guestManageToken(guest.id))}` };
}

/** To a host: most of the month's guest texts are used, all are used, or the trial's are used. */
export function hostAllowanceMail(host: Host, what: 'warn' | 'month' | 'trial', used: number, cap: number, site: string): Mail {
  const dash = `${site}/hosts/login`;
  if (what === 'warn') {
    const lines = [`Your guests have been sent ${used} of the ${cap} guest texts included this month with ${HOST_TIER_NAME[host.tier]}.`, 'If they run out, guest texts pause until the first of next month. Your guest page and guest emails keep working, and you are never charged extra.'];
    return { to: host.email, subject: `${used} of ${cap} guest texts used this month`, text: [...lines, '', `Your host page: ${dash}`].join('\n'), html: page(lines.map(esc), { url: dash, label: 'Open my host page' }, 'Sent once a month at most, when your guest texts are nearly used.') };
  }
  if (what === 'month') {
    const lines = [`All ${cap} guest texts included this month with ${HOST_TIER_NAME[host.tier]} have been used.`, 'Guest texts are paused until the first of next month. Your guest page keeps working, guests who chose email still get alerts, and new guests are offered email. You are not charged extra.', 'If this happens often, the larger plan includes more. Reply to this email and we will sort it out.'];
    return { to: host.email, subject: 'Guest texts are paused until next month', text: [...lines, '', `Your host page: ${dash}`].join('\n'), html: page(lines.map(esc), { url: dash, label: 'Open my host page' }, 'Sent once, when this month’s guest texts ran out.') };
  }
  const lines = ['Your free trial’s guest texts have been used.', 'Guest texts are paused for the rest of the trial. Your guest page keeps working and guests who chose email still get alerts.', 'To switch guest texts back on today, start your paid plan now from your host page. Otherwise they resume by themselves when the trial ends and the plan begins.'];
  return { to: host.email, subject: 'Your trial’s guest texts are used up', text: [...lines, '', `Start now: ${dash}`].join('\n'), html: page(lines.map(esc), { url: dash, label: 'Start my plan now' }, 'Sent once, when the trial’s guest texts ran out.') };
}

/** The real senders, for the scheduled check. */
export function liveGuestDeps(): GuestDeps {
  const site = siteUrl();
  return {
    site,
    text: sendText,
    mail: (guest, host, subject, lines) => sendMail(guestAlertMail(guest, host, subject, lines, site)),
    tellHost: async (host, what, used, cap) => {
      if (isMailConfigured()) await sendMail(hostAllowanceMail(host, what, used, cap, site));
    },
    textsReady: isSmsConfigured(),
    mailReady: isMailConfigured(),
  };
}
