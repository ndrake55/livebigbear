import { NextResponse } from 'next/server';
import { noteProblem } from '@/lib/db';
import { activateHostCheckout, applyHostSubscription, beginHostEvent, endHostForCustomer, finishHostEvent, hostWebhookSecret } from '@/lib/host-billing';
import { fulfilGiftPurchase, voidGiftsForCustomer } from '@/lib/host-gifts';
import { countHost, sendNewHostMails } from '@/lib/host-http';
import { creditHostCheckout, syncHostReferral, voidHostReferral } from '@/lib/host-referrals';
import { hostsOn, isHostCustomer, isHostProduct } from '@/lib/hosts';
import { cancelSubscription, chargeCustomer, fetchSubscription, validStripeSignature } from '@/lib/stripe';

export const dynamic = 'force-dynamic';

const customerOf = (obj: any) => (typeof obj?.customer === 'string' ? obj.customer : String(obj?.customer?.id ?? ''));
const chargeId = (obj: any) => (typeof obj?.charge === 'string' ? obj.charge : String(obj?.charge?.id ?? ''));

/**
 * Stripe's notices for cabin hosts. Its own address and its own signing secret, apart from the
 * text plan's webhook. It acts only on things tagged as a host purchase or belonging to a host's
 * Stripe customer, and ignores everything else, so the two webhooks can both receive every notice
 * without stepping on each other.
 */
export async function POST(request: Request) {
  if (!hostsOn() || !hostWebhookSecret()) return NextResponse.json({ error: 'off' }, { status: 503 });
  const body = await request.text();
  if (!validStripeSignature(body, request.headers.get('stripe-signature'), hostWebhookSecret())) return NextResponse.json({ error: 'bad signature' }, { status: 400 });
  let event: any;
  try {
    event = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: 'bad body' }, { status: 400 });
  }
  const eventId = String(event?.id ?? '');
  const type = String(event?.type ?? '');
  const obj = event?.data?.object;
  const skip = () => NextResponse.json({ received: true, skipped: 'not a host' });
  try {
    if (type === 'checkout.session.completed' || type === 'checkout.session.async_payment_succeeded') {
      if (!isHostProduct(obj)) return skip();
      if (!(await beginHostEvent(eventId, type))) return NextResponse.json({ received: true, repeat: true });
      // A partner paying for gift links: make the links. No host account comes from this.
      if (obj?.metadata?.gift) {
        await fulfilGiftPurchase(obj);
        await finishHostEvent(eventId);
        return NextResponse.json({ received: true });
      }
      const done = await activateHostCheckout(obj, fetchSubscription);
      if (done) {
        await creditHostCheckout(obj, done.host);
        await sendNewHostMails(done);
        if (done.isNew) await countHost('Host signed up');
      }
    } else if (type === 'customer.subscription.updated' || type === 'customer.subscription.deleted') {
      if (!isHostProduct(obj)) return skip();
      if (!(await beginHostEvent(eventId, type))) return NextResponse.json({ received: true, repeat: true });
      await applyHostSubscription(obj, type.endsWith('deleted'));
      // A referred host's first real charge starts the partner's 14 days. A trial that ends unpaid cancels the bounty.
      await syncHostReferral(String(obj?.id ?? ''), String(obj?.status ?? ''), type.endsWith('deleted'));
    } else if (type === 'charge.refunded' || type === 'charge.dispute.created') {
      const refund = type === 'charge.refunded';
      // A partial refund changes nothing, the same as on the text plan.
      if (refund && obj?.refunded !== true) return skip();
      const customer = refund ? customerOf(obj) : await chargeCustomer(chargeId(obj));
      // A partner's gift purchase refunded or disputed: the unused gifts from it stop working.
      const gifts = await voidGiftsForCustomer(customer);
      if (gifts.voided > 0 || gifts.alreadyUsed > 0) {
        await noteProblem('gift-refund', `A gift purchase was ${refund ? 'refunded' : 'disputed'}. ${gifts.voided} unused gift link${gifts.voided === 1 ? '' : 's'} switched off.${gifts.alreadyUsed > 0 ? ` ${gifts.alreadyUsed} had already been used: those hosts keep their pages unless you switch them off.` : ''}`);
      }
      if (!(await isHostCustomer(customer))) return gifts.voided > 0 || gifts.alreadyUsed > 0 ? NextResponse.json({ received: true }) : skip();
      if (!(await beginHostEvent(eventId, type))) return NextResponse.json({ received: true, repeat: true });
      const ended = await endHostForCustomer(customer);
      await voidHostReferral(customer, refund ? 'refund' : 'dispute');
      await noteProblem('host-ended', `A host plan was ended after ${refund ? 'a full refund' : 'a payment dispute'}.`);
      if (ended.subscription) {
        await cancelSubscription(ended.subscription).catch((e) => noteProblem('host-ended', `A host plan was ended, but Stripe would not cancel the subscription (${e instanceof Error ? e.message : 'error'}). Cancel it in Stripe.`));
      }
    } else {
      return skip();
    }
    await finishHostEvent(eventId);
    return NextResponse.json({ received: true });
  } catch (e) {
    await noteProblem('host-webhook', `${type}: ${e instanceof Error ? e.message : 'error'}`);
    // A 500 asks Stripe to send it again later.
    return NextResponse.json({ error: 'failed' }, { status: 500 });
  }
}
