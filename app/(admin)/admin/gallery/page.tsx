import { getGalleryImages } from '@/lib/db/queries/gallery';
import { GalleryManager } from '@/components/admin/gallery/gallery-manager';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function GalleryPage() {
  const images = await getGalleryImages();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong">Gallery</h1>
        <p className="mt-1 text-kumo-subtle">Photos for the home page gallery and /gallery. Uploads are converted to WebP automatically.</p>
      </div>
      <GalleryManager images={images} />
    </div>
  );
}
