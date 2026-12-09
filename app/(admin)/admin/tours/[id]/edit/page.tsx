import { notFound } from 'next/navigation';
import { getTourById } from '@/lib/db/queries/tours';
import { getGuides } from '@/lib/db/queries/guides';
import { getTrailByTourId } from '@/lib/db/queries/trails';
import { TourForm } from '@/components/admin/tours/tour-form';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type Props = { params: Promise<{ id: string }> };

export default async function TourEditPage({ params }: Props) {
  const { id } = await params;
  const tourId = parseInt(id);
  const [tour, guides, trail] = await Promise.all([getTourById(tourId), getGuides(), getTrailByTourId(tourId)]);
  if (!tour) notFound();
  return <TourForm tour={tour} guides={guides} trail={trail} />;
}
