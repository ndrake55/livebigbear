import type { Metadata } from 'next';
import { ROUTES, routeById } from '@/lib/routes';
import { RoadPage } from './road-page';

// Built ahead and refreshed every two minutes. This page must not read anything from the address
// (such as ?demo=storm): doing so makes the server build it again for every visitor, which is what
// hurts on a storm day. The sample-data preview lives under /demo.
export const revalidate = 120;

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const def = routeById((await params).id);
  if (!def) return {};
  return {
    title: `${def.name} road conditions and chain control`,
    description: `Live chain control status for ${def.name}, ${def.sub}, into Big Bear.`,
    alternates: { canonical: `/roads/${def.id}` },
  };
}

export function generateStaticParams() {
  return ROUTES.map((r) => ({ id: r.id }));
}

export default async function RoutePage({ params }: Props) {
  return <RoadPage id={(await params).id} />;
}
