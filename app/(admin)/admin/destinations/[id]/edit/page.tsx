import { notFound } from 'next/navigation';
import { getDestinationById } from '@/lib/db/queries/destinations';
import { DestinationForm } from '@/components/admin/destinations/destination-form';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type Props = { params: Promise<{ id: string }> };

export default async function DestinationEditPage({ params }: Props) {
  const { id } = await params;
  const destination = await getDestinationById(parseInt(id));
  if (!destination) notFound();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong">{destination.name}</h1>
      <DestinationForm destination={destination} />
    </div>
  );
}
