import { guestProblem } from '@/lib/guest-says';
import { GUEST_CODE_MINUTES, STAY_CHOICES } from '@/lib/guests';

const Days = ({ id }: { id: string }) => (
  <fieldset className="guest-days">
    <legend>How long are you staying?</legend>
    <div className="guest-day-row">
      {STAY_CHOICES.map((d, i) => (
        <label key={d} className="guest-day">
          <input type="radio" name="days" value={d} defaultChecked={i === 0} id={`${id}-${d}`} />
          <span>{d} days</span>
        </label>
      ))}
    </div>
  </fieldset>
);

/**
 * "Road alerts for your stay", on a host's guest page. Plain forms that work without scripts.
 * Email is the default. Text is a second choice with its own consent box, as the carriers require.
 */
export function GuestAlerts({ slug, state, why, token, badCode, textsOffered }: { slug: string; state?: string; why?: string; token?: string; badCode: boolean; textsOffered: boolean }) {
  const problem = state === 'problem' ? (guestProblem(why) ?? 'That did not work. Please check what you typed and try again.') : null;
  return (
    <section className="bento guest-alerts" id="alerts">
      <div className="bento-head">
        <h2>Road alerts for your stay</h2>
      </div>
      {state === 'check-email' ? (
        <p className="host-say" role="status">
          Check your email. Open the link we sent to turn your alerts on. It works for 48 hours.
        </p>
      ) : state === 'code' && token ? (
        <form method="post" action="/api/guest/verify" className="prefs">
          <input type="hidden" name="g" value={token} />
          {badCode && (
            <p className="host-say host-say-bad" role="alert">
              That code is not right. Check the text and try again.
            </p>
          )}
          <div>
            <label className="signup-label" htmlFor="guest-code">
              Enter the 6-digit code we just texted you
            </label>
            <input className="signup-input" style={{ width: '100%' }} id="guest-code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required />
            <p className="note">The code works for {GUEST_CODE_MINUTES} minutes.</p>
          </div>
          <button className="button button-full" type="submit">
            Turn on my alerts
          </button>
        </form>
      ) : (
        <>
          <p className="bento-note" style={{ marginTop: 0 }}>
            Free while you are here. We tell you when a road closes or reopens and when chain control starts or ends. Alerts stop by themselves when your stay is over.
          </p>
          {state === 'expired' && (
            <p className="host-say host-say-bad" role="alert">
              That code has expired or was tried too many times. Please start again.
            </p>
          )}
          {problem && (
            <p className="host-say host-say-bad" role="alert">
              {problem}
            </p>
          )}
          <form method="post" action="/api/guest/signup" className="prefs" style={{ marginTop: 10 }}>
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="channel" value="email" />
            <Days id="e" />
            <div>
              <label className="signup-label" htmlFor="guest-email">
                Your email
              </label>
              <input className="signup-input" style={{ width: '100%' }} id="guest-email" name="email" type="email" required autoComplete="email" inputMode="email" />
            </div>
            <div className="signup-trap" aria-hidden="true">
              <label>
                Website
                <input name="website" tabIndex={-1} autoComplete="off" />
              </label>
            </div>
            <button className="button button-full" type="submit">
              Email me road alerts
            </button>
          </form>
          {textsOffered && (
            <details className="guest-text-choice">
              <summary>Get them by text instead</summary>
              <form method="post" action="/api/guest/signup" className="prefs" style={{ marginTop: 10 }}>
                <input type="hidden" name="slug" value={slug} />
                <input type="hidden" name="channel" value="sms" />
                <Days id="t" />
                <div>
                  <label className="signup-label" htmlFor="guest-phone">
                    Your US mobile number
                  </label>
                  <input className="signup-input" style={{ width: '100%' }} id="guest-phone" name="phone" type="tel" required autoComplete="tel" inputMode="tel" placeholder="909 555 1234" />
                </div>
                <label className="guest-consent">
                  <input type="checkbox" name="consent" value="yes" required />
                  <span>
                    I agree to get road alert texts from Live Big Bear at this number during my stay. Message frequency varies. Message and data rates may apply. Reply STOP to end, HELP for help. See the <a href="/terms">Terms</a> and <a href="/privacy">Privacy</a> pages.
                  </span>
                </label>
                <button className="button button-full" type="submit">
                  Text me a code
                </button>
              </form>
            </details>
          )}
          <p className="bento-note">Your host is never shown your email or phone number. We delete it 30 days after your stay.</p>
        </>
      )}
    </section>
  );
}
