'use client';

import { track } from '@vercel/analytics';
import Link from 'next/link';
import type { ComponentProps } from 'react';
import { pageKind } from '@/lib/page-kind';

/**
 * Taps worth counting, besides page views. They show in Vercel Web Analytics under Events, next
 * to the signup and purchase counts sent from the server (lib/track.ts).
 *
 * Rules: a short fixed list, so the Events page stays readable. Only the event name, the kind of
 * page, and a public name such as a camera or sponsor. Never anything about the person.
 */
export type TapEvent =
  | 'Share tapped'
  | 'Camera played'
  | 'Camera opened'
  | 'Text offer tapped'
  | 'Sponsor tapped'
  | 'App installed'
  | 'Map layer switched'
  | 'Map pin opened';

/** Count one tap. Never throws: counting must not get in the way of the tap itself. */
export function tap(event: TapEvent, data: Record<string, string> = {}): void {
  try {
    track(event, { page: pageKind(window.location.pathname), ...data });
  } catch {
    // Counting is never allowed to break the thing being counted.
  }
}

type Counted = { event: TapEvent; data?: Record<string, string> };

/** A link inside the app that counts its taps. */
export function TapLink({ event, data, onClick, ...rest }: ComponentProps<typeof Link> & Counted) {
  return (
    <Link
      {...rest}
      onClick={(e) => {
        tap(event, data);
        onClick?.(e);
      }}
    />
  );
}

/** A link to another site that counts its taps. */
export function TapAnchor({ event, data, onClick, ...rest }: ComponentProps<'a'> & Counted) {
  return (
    <a
      {...rest}
      onClick={(e) => {
        tap(event, data);
        onClick?.(e);
      }}
    />
  );
}
