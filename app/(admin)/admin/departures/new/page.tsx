import { getTours } from '@/lib/db/queries/tours';
import { getGuides } from '@/lib/db/queries/guides';
import { DepartureForm } from '@/components/admin/departures/departure-form';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type Props = { searchParams: Promise<{ tourId?: string }> };

export default async function NewDeparturePage({ searchParams }: Props) {
  const [{ tourId }, tours, guides] = await Promise.all([searchParams, getTours(), getGuides()]);
  // "Add departure" from the tours list preselects that tour.
  const initialTourId = tours.some((t) => String(t.id) === tourId) ? Number(tourId) : undefined;
  return <DepartureForm departure={null} tours={tours} guides={guides} initialTourId={initialTourId} />;
}
