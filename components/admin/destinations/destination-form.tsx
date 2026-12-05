import { redirect } from 'next/navigation';
import { saveDestination, toggleDestinationPublished } from '@/lib/actions/content';
import { PublishToggle } from '@/components/admin/publish-toggle';
import type { destinations } from '@/lib/db/schema';

type Destination = typeof destinations.$inferSelect;

const input = 'w-full rounded-lg border border-kumo-line px-3.5 py-2.5 text-sm outline-hidden focus:ring-2 focus:ring-kumo-focus/50';
const label = 'mb-1.5 block text-sm font-medium text-kumo-default';
const card = 'space-y-4 rounded-xl border border-kumo-line bg-kumo-base p-5';
const text = (f: FormData, k: string) => ((f.get(k) as string) || '').trim() || undefined;

/** Create (no `destination`) or edit a destination. Server component with a server action. */
export function DestinationForm({ destination }: { destination?: Destination }) {
  const d = destination;
  const id = d?.id ?? null;

  async function save(formData: FormData) {
    'use server';
    await saveDestination(id, {
      slug: text(formData, 'slug') ?? '',
      name: text(formData, 'name') ?? '',
      country: formData.get('country') as 'Albania' | 'Montenegro' | 'Kosovo',
      destinationType: formData.get('destinationType') as 'COUNTRY' | 'CITY' | 'TRAIL_STOP',
      description: text(formData, 'description'),
      geography: text(formData, 'geography'),
      bestSeason: text(formData, 'bestSeason'),
      visaRequirements: text(formData, 'visaRequirements'),
      currency: text(formData, 'currency'),
      language: text(formData, 'language'),
      weatherInfo: text(formData, 'weatherInfo'),
      safetyInfo: text(formData, 'safetyInfo'),
      seoTitle: text(formData, 'seoTitle'),
      seoDescription: text(formData, 'seoDescription'),
      ...(id ? {} : { published: formData.get('published') === 'on' }),
      displayOrder: Number(formData.get('displayOrder')) || 0,
    });
    if (!id) redirect('/admin/destinations');
  }

  return (
    <form action={save} className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <div className={card}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={label} htmlFor="name">Name</label>
              <input id="name" name="name" defaultValue={d?.name} required className={input} />
            </div>
            <div>
              <label className={label} htmlFor="slug">Slug</label>
              <input id="slug" name="slug" defaultValue={d?.slug} required pattern="[a-z0-9-]+" title="Lowercase letters, numbers and dashes" className={`${input} font-mono`} />
            </div>
            <div>
              <label className={label} htmlFor="country">Country</label>
              <select id="country" name="country" defaultValue={d?.country ?? 'Albania'} className={input}>
                {['Albania', 'Montenegro', 'Kosovo'].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="destinationType">Type</label>
              <select id="destinationType" name="destinationType" defaultValue={d?.destinationType ?? 'TRAIL_STOP'} className={input}>
                <option value="COUNTRY">Country</option>
                <option value="CITY">City</option>
                <option value="TRAIL_STOP">Trail stop</option>
              </select>
            </div>
          </div>
          <div>
            <label className={label} htmlFor="description">Description</label>
            <textarea id="description" name="description" defaultValue={d?.description ?? ''} rows={4} className={input} />
          </div>
          <div>
            <label className={label} htmlFor="geography">Geography</label>
            <textarea id="geography" name="geography" defaultValue={d?.geography ?? ''} rows={3} className={input} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className={label} htmlFor="bestSeason">Best season</label>
              <input id="bestSeason" name="bestSeason" defaultValue={d?.bestSeason ?? ''} className={input} placeholder="June – October" />
            </div>
            <div>
              <label className={label} htmlFor="currency">Currency</label>
              <input id="currency" name="currency" defaultValue={d?.currency ?? ''} className={input} placeholder="EUR / ALL" />
            </div>
            <div>
              <label className={label} htmlFor="language">Language</label>
              <input id="language" name="language" defaultValue={d?.language ?? ''} className={input} placeholder="Albanian" />
            </div>
          </div>
          <div>
            <label className={label} htmlFor="visaRequirements">Visa requirements</label>
            <textarea id="visaRequirements" name="visaRequirements" defaultValue={d?.visaRequirements ?? ''} rows={2} className={input} />
          </div>
          <div>
            <label className={label} htmlFor="weatherInfo">Weather</label>
            <textarea id="weatherInfo" name="weatherInfo" defaultValue={d?.weatherInfo ?? ''} rows={2} className={input} />
          </div>
          <div>
            <label className={label} htmlFor="safetyInfo">Safety</label>
            <textarea id="safetyInfo" name="safetyInfo" defaultValue={d?.safetyInfo ?? ''} rows={2} className={input} />
          </div>
        </div>

        <div className={card}>
          <h3 className="text-sm font-semibold text-kumo-strong">Search engines</h3>
          <div>
            <label className={label} htmlFor="seoTitle">SEO title</label>
            <input id="seoTitle" name="seoTitle" defaultValue={d?.seoTitle ?? ''} className={input} maxLength={60} />
          </div>
          <div>
            <label className={label} htmlFor="seoDescription">SEO description</label>
            <textarea id="seoDescription" name="seoDescription" defaultValue={d?.seoDescription ?? ''} rows={2} className={input} maxLength={160} />
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {d ? (
          <PublishToggle
            published={d.published ?? false}
            onToggle={toggleDestinationPublished.bind(null, d.id)}
          />
        ) : (
          <label className={`${card} flex items-center gap-3 space-y-0`}>
            <input type="checkbox" name="published" className="size-4" />
            <span className="text-sm text-kumo-default">Publish on the site straight away</span>
          </label>
        )}
        <div className={card}>
          <label className={label} htmlFor="displayOrder">Display order</label>
          <input id="displayOrder" name="displayOrder" type="number" defaultValue={d?.displayOrder ?? 0} className={input} />
        </div>
        <button type="submit" className="w-full rounded-lg bg-kumo-brand py-3 text-sm font-semibold text-white hover:bg-kumo-brand-hover">
          {d ? 'Save destination' : 'Create destination'}
        </button>
      </div>
    </form>
  );
}
