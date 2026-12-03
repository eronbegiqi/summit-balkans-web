/**
 * Imports the client's updated tour documents and the 2027 schedule.
 *
 *   npx tsx scripts/import-tours-2027.ts           # preview only, writes nothing
 *   npx tsx scripts/import-tours-2027.ts --apply   # backup, then write in one transaction
 *
 * - Updates the 6 existing Peaks of the Balkans tours (duration, prices, stages)
 * - Creates Best Selling and Zagoria (guided + self-guided) as unpublished drafts
 * - Adds 2027 departures; existing departures and bookings are never touched
 * Safe to re-run. Requires DATABASE_URL in .env.local (or ENV_FILE=path).
 */
import { config } from 'dotenv';
config({ path: process.env.ENV_FILE ?? '.env.local' });

import { writeFileSync } from 'fs';
import mysql, { type RowDataPacket, type ResultSetHeader } from 'mysql2/promise';
import data from './data/tours-2027.json';
import {
  GUIDED_INCLUDED, GUIDED_NOT_INCLUDED, SELF_GUIDED_INCLUDED, SELF_GUIDED_NOT_INCLUDED,
} from '../data/inclusions';

type Key = 'quick' | 'regular' | 'classic' | 'best' | 'zagoria';
type Stage = {
  day: number; title: string; description: string; from_: string | null; to: string | null;
  distanceKm: number | null; low: number | null; high: number | null; gain: number | null; loss: number | null;
  difficulty: string | null; terrain: string | null; highlights: string[] | null; accommodation: string | null;
};

const PLAN: Record<Key, { slug: string; days: number; price: [number, number]; capacity: number }> = {
  quick:   { slug: 'peaks-of-the-balkans-quick',        days: 7,  price: [910, 710],   capacity: 12 },
  regular: { slug: 'peaks-of-the-balkans-regular',      days: 11, price: [1138, 938],  capacity: 12 },
  classic: { slug: 'peaks-of-the-balkans-classic',      days: 15, price: [1702, 1502], capacity: 10 },
  best:    { slug: 'peaks-of-the-balkans-best-selling', days: 8,  price: [970, 770],   capacity: 12 },
  zagoria: { slug: 'zagoria-southern-albania',          days: 10, price: [1594, 1394], capacity: 12 },
};

// Inclusions exactly as in the Zagoria PDF.
const ZAGORIA_INCLUDED = [
  'Certified mountain guide', 'Accommodation in guesthouses/hotel – shared rooms',
  'Meals (breakfast, packed lunch, dinner) — except Day 1 dinner only, and Day 10 breakfast only',
  'Luggage transfers', 'Transfers as per itinerary (including airport pick-up and drop-off)',
  'Rafting tickets and all the gear', 'Museum tickets', 'Route briefing',
];
const ZAGORIA_NOT_INCLUDED = ['International flights', 'Travel insurance (strongly recommended)', 'Personal drinks and snacks'];

const NEW_TOURS = {
  best: {
    title: 'Peaks of the Balkans – Best Selling', country: 'Multi-country', region: 'Accursed Mountains',
    excerpt: 'Eight days on the Peaks of the Balkans, including the Three Border Peak and Grebaja Valley.',
    start: 'Theth, Albania', end: 'Theth, Albania',
  },
  zagoria: {
    title: 'Zagoria Valley & Southern Albania', country: 'Albania', region: 'Southern Albania',
    excerpt: 'Ten days of village hikes, Vjosa River rafting, thermal baths and the UNESCO cities of Gjirokastër and Berat.',
    start: 'Tirana, Albania', end: 'Tirana Airport',
  },
};

async function main() {
  const apply = process.argv.includes('--apply');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const db = await mysql.createConnection({ uri: url, dateStrings: true });
  const query = async (sql: string, args: unknown[] = []) => (await db.query<RowDataPacket[]>(sql, args))[0];
  // In preview mode no write statement is ever sent to the database.
  const run = async (sql: string, args: unknown[]) =>
    apply ? (await db.query<ResultSetHeader>(sql, args))[0] : { insertId: 0 };

  if (apply) {
    const file = `backup-tours-${Date.now()}.json`;
    writeFileSync(file, JSON.stringify({
      tours: await query('select * from tours'),
      tour_stages: await query('select * from tour_stages'),
      departures: await query('select * from departures'),
    }, null, 1));
    console.log(`Backup written to ${file}`);
  }

  await db.beginTransaction();
  try {
    for (const key of Object.keys(PLAN) as Key[]) {
      const plan = PLAN[key];
      const stages: Stage[] = data.stages[key];
      for (const guided of [true, false]) {
        const slug = `${plan.slug}-${guided ? 'guided' : 'self-guided'}`;
        const price = plan.price[guided ? 0 : 1];
        const included = key === 'zagoria'
          ? ZAGORIA_INCLUDED.filter((i) => guided || !i.includes('guide'))
          : guided ? GUIDED_INCLUDED : SELF_GUIDED_INCLUDED;
        const notIncluded = key === 'zagoria' ? ZAGORIA_NOT_INCLUDED : guided ? GUIDED_NOT_INCLUDED : SELF_GUIDED_NOT_INCLUDED;
        const distance = stages.reduce((s, x) => s + (x.distanceKm ?? 0), 0) || null;
        const maxElevation = Math.max(0, ...stages.map((x) => x.high ?? 0)) || null;

        const [tour] = await query('select * from tours where slug = ?', [slug]);
        let id: number;
        const oldStages = tour ? await query('select * from tour_stages where tour_id = ?', [tour.id]) : [];

        if (tour) {
          id = tour.id;
          // Keep existing copy, only fix the day count where it changed.
          const fix = (v: string | null) => v && v
            .replace(new RegExp(`\\b${tour.duration_days}([- ]?[Dd]ays?)\\b`, 'g'), `${plan.days}$1`);
          await run(
            `update tours set duration_days=?, price_per_person_eur=?, self_guided_price_eur=?, total_distance_km=?,
             max_elevation_m=?, included_items=?, not_included_items=?, excerpt=?, description=?, seo_title=?,
             seo_description=?, meals_included=? where id=?`,
            [plan.days, price, guided ? plan.price[1] : null, distance, maxElevation,
             JSON.stringify(included), JSON.stringify(notIncluded), fix(tour.excerpt), fix(tour.description),
             fix(tour.seo_title), fix(tour.seo_description), 'Breakfast, packed lunch and dinner', id],
          );
          console.log(`UPDATE ${slug}: ${tour.duration_days}→${plan.days} days, €${tour.price_per_person_eur}→€${price}, stages ${oldStages.length}→${stages.length}`);
        } else {
          if (key !== 'best' && key !== 'zagoria') throw new Error(`Expected existing tour ${slug}`);
          const t = NEW_TOURS[key];
          const title = `${t.title} (${guided ? 'Guided' : 'Self-Guided'})`;
          id = (await run(
            `insert into tours (slug,title,excerpt,description,country,region,duration_days,difficulty,price_per_person_eur,
             self_guided_price_eur,total_distance_km,max_elevation_m,tour_type,tour_variant,included_items,not_included_items,
             meeting_point,end_point,meals_included,published,display_order) values (?,?,?,?,?,?,?,?,?,?,?,?,?,'OTHER',?,?,?,?,?,0,?)`,
            [slug, title, t.excerpt, t.excerpt, t.country, t.region, plan.days, 3, price, guided ? plan.price[1] : null,
             distance, maxElevation, guided ? 'GUIDED' : 'SELF_GUIDED', JSON.stringify(included), JSON.stringify(notIncluded),
             t.start, t.end, 'Breakfast, packed lunch and dinner', key === 'best' ? 7 : 9],
          )).insertId;
          console.log(`CREATE ${slug} (draft): ${plan.days} days, €${price}, ${stages.length} stages`);
        }

        // Replace stages. Where the document omits accommodation/terrain/highlights,
        // reuse the current stage that ends in the same place.
        await run('delete from tour_stages where tour_id = ?', [id]);
        for (const s of stages) {
          const old = oldStages.find((o) => s.from_ && o.from_location === s.from_ && o.to_location === s.to);
          const highlights = s.highlights ?? (old?.highlights ? JSON.parse(old.highlights) : null);
          await run(
            `insert into tour_stages (tour_id,day_number,title,description,from_location,to_location,distance_km,
             lowest_point_m,highest_point_m,elevation_gain_m,elevation_loss_m,difficulty,highlights,accommodation,terrain)
             values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            [id, s.day, s.title, s.description, s.from_, s.to, s.distanceKm, s.low, s.high, s.gain, s.loss,
             s.difficulty, highlights && JSON.stringify(highlights),
             s.accommodation ?? old?.accommodation ?? null, s.terrain ?? old?.terrain ?? null],
          );
        }

        let added = 0;
        for (const [start, end] of data.departures[key]) {
          const length = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;
          if (length !== plan.days) throw new Error(`${slug}: ${start}..${end} is ${length} days, expected ${plan.days}`);
          if ((await query('select id from departures where tour_id=? and start_date=?', [id, start])).length) continue;
          await run(
            `insert into departures (tour_id,start_date,end_date,capacity,price_per_person_eur,status) values (?,?,?,?,?,'AVAILABLE')`,
            [id, start, end, plan.capacity, price],
          );
          added++;
        }
        console.log(`       + ${added} departures in 2027`);
      }
    }
    if (apply) await db.commit();
    else await db.rollback();
  } catch (e) {
    await db.rollback();
    throw e;
  } finally {
    await db.end();
  }

  console.log('\nHeld back until the client confirms:');
  data.held.forEach((h) => console.log(`  - ${h}`));
  console.log(apply ? '\nApplied.' : '\nPreview only: nothing was written. Use --apply to write.');
}

main().catch((e) => { console.error(e.message); process.exit(1); });
