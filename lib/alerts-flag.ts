/**
 * How the site knows, on this device, that the visitor already gets alerts, so it can stop
 * asking them to sign up. There are no accounts or passwords, so it is two small things:
 *
 * - a note in the browser's local storage, set when they sign up, confirm their address or open
 *   their settings on this device, and cleared when they unsubscribe or choose "use a different
 *   email address";
 * - the existing "remember this device" cookie, which the page cannot read itself, so the site
 *   is asked once per visit whether it is there.
 *
 * Pages stay cached and identical for everyone; the prompts are hidden in the browser.
 */
export const ALERTS_FLAG = 'lbb_alerts';
export const ALERTS_CHECKED = 'lbb_alerts_checked';

/**
 * Runs before the page is drawn, so a subscriber never sees the prompts flash up and vanish.
 * Kept tiny and dependency-free because it is inlined in every page.
 */
export const ALERTS_BOOT = `try{if(localStorage.getItem('${ALERTS_FLAG}')==='1')document.documentElement.dataset.alerts='on'}catch(e){}`;

export function markSignedUp(): void {
  try {
    localStorage.setItem(ALERTS_FLAG, '1');
  } catch {
    // Private browsing can refuse storage. The prompts simply stay.
  }
}

export function hidePromptsNow(): void {
  markSignedUp();
  document.documentElement.dataset.alerts = 'on';
}

export function clearSignedUp(): void {
  try {
    localStorage.removeItem(ALERTS_FLAG);
    sessionStorage.removeItem(ALERTS_CHECKED);
  } catch {
    // Nothing to clear.
  }
  delete document.documentElement.dataset.alerts;
}
