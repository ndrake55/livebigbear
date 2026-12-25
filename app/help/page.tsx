import type { Metadata } from 'next';
import Link from 'next/link';
import { legal } from '@/lib/legal';
import { crumbs, jsonLd } from '@/lib/site';
import { ContactLine } from '../legal-bits';
import { SiteFooter } from '../site-footer';

// Nothing here changes with the roads. Built ahead and refreshed once a day.
export const revalidate = 86_400;

export const metadata: Metadata = {
  title: 'Help with alerts: settings, texts and billing',
  description:
    'Help for Live Big Bear alerts: change your roads and days, why a text or email did not arrive, quiet hours, change your number, cancel the text plan or get a refund.',
  alternates: { canonical: '/help' },
};

/** One question. `plain` is the answer without links, for search engines and assistants; `body` adds links where they help. */
interface Item {
  id: string;
  question: string;
  plain: string;
  body?: React.ReactNode;
}

const alerts = <Link href="/alerts">Alerts page</Link>;

const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'Your settings',
    items: [
      {
        id: 'settings',
        question: 'How do I change which alerts I get?',
        plain:
          'Open the Alerts page and choose "Manage my alerts", or use the "Choose your roads and days" link at the bottom of any alert email. There is no password: on a device we do not recognize, enter your email under "Already signed up?" on the Alerts page and we email a link. In settings you can pick what to be emailed about, which roads, which days, and pause everything until a date.',
        body: (
          <>
            Open the {alerts} and choose “Manage my alerts”, or use the “Choose your roads and days” link at the bottom of any alert email. There is no password: on a device we do not recognize, enter your email
            under “Already signed up?” on the Alerts page and we email a link. In settings you can pick what to be emailed about, which roads, which days, and pause everything until a date.
          </>
        ),
      },
      {
        id: 'stop-email',
        question: 'How do I stop the emails?',
        plain: 'Use the Unsubscribe link at the bottom of any email. It works with one tap and needs no sign-in. To take a break instead, set a date under Pause in your settings.',
      },
      {
        id: 'cost',
        question: 'What is free and what costs money?',
        plain:
          'Everything on the site is free, and so are the email alerts. The only paid part is the text plan, $24 a year, for people who want a text the moment a road closes, reopens or goes under chain control.',
        body: (
          <>
            Everything on the site is free, and so are the email alerts. The only paid part is the text plan, $24 a year, for people who want a text the moment a road closes, reopens or goes under chain control. Both
            start on the {alerts}.
          </>
        ),
      },
    ],
  },
  {
    title: 'Text alerts',
    items: [
      {
        id: 'no-text',
        question: 'Why did I not get a text?',
        plain:
          'The usual reasons: the change happened during your quiet hours; you had reached your "Most texts in one day" limit; that kind of change is switched off under "What to text"; the road or the day is not one you chose; you set a pause date; you replied STOP at some point (text START to the same number to switch texts back on); or your number was never confirmed with the 6-digit code.',
        body: (
          <>
            The usual reasons: the change happened during your quiet hours; you had reached your “Most texts in one day” limit; that kind of change is switched off under “What to text”; the road or the day is not one
            you chose; you set a pause date; you replied STOP at some point (text START to the same number to switch texts back on); or your number was never confirmed with the 6-digit code. All of these are in your
            settings, from the {alerts}.
          </>
        ),
      },
      {
        id: 'crash',
        question: 'Will I hear about a crash that blocks a road?',
        plain:
          'Yes, when the CHP reports every lane blocked on one of the roads you chose. Because a first report is often corrected within minutes, the alert goes out once the report has stood for about ten minutes. It counts as a road closure in your settings, so it follows the same switches, roads, days and quiet hours. No email is sent between 9 PM and 5 AM; if the road is still blocked at 5 AM the email goes then. When the CHP stops reporting the road blocked, people who were texted get one more text saying so. That text does not mean the road is clear: check the live page before you go. Crashes that block only some lanes are shown on the site but are not sent as alerts.',
      },
      {
        id: 'quiet',
        question: 'What happens to a text during quiet hours?',
        plain:
          'It is not sent, and it is not saved up for later. Quiet hours start out as 9 PM to 6 AM and you can change them. If a road closes overnight you will not be texted about it then; the morning summary text, if you have it switched on, tells you what is closed or under chain control at the hour you chose. Email alerts are not affected by quiet hours.',
      },
      {
        id: 'stop-text',
        question: 'How do I stop the texts?',
        plain: 'Reply STOP to any text and they stop at once. Reply START to switch them back on, or HELP for help. STOP does not cancel the paid plan: to stop being billed, cancel the plan as described under Billing.',
        body: (
          <>
            Reply STOP to any text and they stop at once. Reply START to switch them back on, or HELP for help. STOP does not cancel the paid plan: to stop being billed, cancel the plan as described under{' '}
            <a href="#cancel">Billing</a>.
          </>
        ),
      },
      {
        id: 'new-number',
        question: 'I have a new phone number. How do I change it?',
        plain: 'Open your settings from the Alerts page and choose "Change my number" in the Text alerts section. We text a 6-digit code to the new number to confirm it. Texts go to US mobile numbers only.',
      },
    ],
  },
  {
    title: 'Billing',
    items: [
      {
        id: 'cancel',
        question: 'How do I cancel the text plan?',
        plain:
          'Open your settings from the Alerts page, choose "Billing: update my card or cancel", and cancel on the Stripe page that opens. Canceling stops future renewals, and your texts continue until the end of the year you have paid for.',
      },
      {
        id: 'refund',
        question: 'Can I get a refund?',
        plain: 'Yes, within 14 days of a charge, in full. Contact us using the details at the bottom of this page. A full refund ends the plan. After 14 days there are no partial refunds for unused time.',
        body: (
          <>
            Yes, within 14 days of a charge, in full. Contact us using the details at the bottom of this page. A full refund ends the plan. After 14 days there are no partial refunds for unused time. The full wording is
            in the <Link href="/terms">Terms</Link>.
          </>
        ),
      },
      {
        id: 'code',
        question: 'I have a discount code. Where do I enter it?',
        plain:
          'If you arrived by a link someone shared, the code is applied for you and the lower price shows on the payment page. Otherwise, start the text plan and enter the code in the promotion code box on the payment page. A code takes money off the first year only.',
      },
      {
        id: 'card',
        question: 'How do I update my card, and is it stored here?',
        plain: 'Open your settings from the Alerts page and choose "Billing: update my card or cancel". Payment is handled by Stripe. This site never sees or stores your card number.',
      },
    ],
  },
  {
    title: 'Email',
    items: [
      {
        id: 'no-email',
        question: 'Why did I not get an email?',
        plain:
          'First check your spam or promotions folder and mark the email as not spam. If you signed up but never opened the link in the confirmation email and pressed \"Confirm my email\", alerts are not switched on yet: sign up again on the Alerts page to get a fresh link. If an address bounces or an email is reported as spam, we stop sending to it. Emails also follow your settings: what to email, roads, days and pause date.',
        body: (
          <>
            First check your spam or promotions folder and mark the email as not spam. If you signed up but never opened the link in the confirmation email and pressed “Confirm my email”, alerts are not switched on yet: sign up again on the{' '}
            {alerts} to get a fresh link. If an address bounces or an email is reported as spam, we stop sending to it. Emails also follow your settings: what to email, roads, days and pause date.
          </>
        ),
      },
    ],
  },
  {
    title: 'The information itself',
    items: [
      {
        id: 'wrong',
        question: 'The site says one thing and the road looks different. Why?',
        plain:
          'Road status and chain control come from Caltrans, and weather from the National Weather Service. Each can run behind what is happening on the road, most of all in a fast-moving storm. Always follow posted signs and officers. The "Where the data comes from" page lists every source and how often it is checked.',
        body: (
          <>
            Road status and chain control come from Caltrans, and weather from the National Weather Service. Each can run behind what is happening on the road, most of all in a fast-moving storm. Always follow posted
            signs and officers. The <Link href="/sources">Where the data comes from</Link> page lists every source and how often it is checked. If something is plainly wrong, tell us.
          </>
        ),
      },
      {
        id: 'app',
        question: 'Is there an app?',
        plain:
          'The site works as an app without an app store. On an iPhone, open livebigbear.com in Safari, tap the Share button and choose "Add to Home Screen". On Android, open the browser menu and choose "Install app" or "Add to Home screen". It then opens from its own icon.',
      },
    ],
  },
];

/** Help for subscribers: the questions that would otherwise arrive by email. */
export default function HelpPage() {
  const all = GROUPS.flatMap((g) => g.items);
  const contact = legal();
  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: all.map((i) => ({ '@type': 'Question', name: i.question, acceptedAnswer: { '@type': 'Answer', text: i.plain } })),
  };
  return (
    <div className="shell">
      <Link href="/alerts" className="back">
        <span aria-hidden="true">‹</span> Alerts
      </Link>
      <div className="title">
        <h1>Help</h1>
        <p>Answers about alert settings, texts and billing.</p>
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faq)} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(crumbs([{ name: 'Help', path: '/help' }]))} />

      <nav aria-label="On this page" className="list">
        {GROUPS.map((g) => (
          <a key={g.title} className="row" href={`#${g.items[0].id}`}>
            <span className="row-text">
              <span className="row-name">{g.title}</span>
              <span className="row-sub">{g.items.map((i) => i.question).join(' ')}</span>
            </span>
            <span className="temp" aria-hidden="true">
              ›
            </span>
          </a>
        ))}
      </nav>

      {GROUPS.map((g) => (
        <section key={g.title}>
          <h2>{g.title}</h2>
          {g.items.map((i) => (
            <div key={i.id} id={i.id} className="card" style={{ marginBottom: 12, scrollMarginTop: 16 }}>
              <h3 style={{ margin: '0 0 6px', fontSize: 17, lineHeight: 1.3 }}>{i.question}</h3>
              <p className="lede" style={{ margin: 0 }}>
                {i.body ?? i.plain}
              </p>
            </div>
          ))}
        </section>
      ))}

      <section id="contact">
        <h2>Still stuck?</h2>
        <ContactLine />
        <p className="note">{contact.email ? 'We read every message. For a refund, include the email address you signed up with.' : 'For a refund, include the email address you signed up with.'}</p>
      </section>
      <SiteFooter />
    </div>
  );
}
