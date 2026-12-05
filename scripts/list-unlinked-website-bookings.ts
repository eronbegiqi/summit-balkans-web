/**
 * Lists website bookings made before /api/book stored the departure: their tour is
 * the placeholder #1, departure_id is empty, and the visitor's pick only survives as
 * "Dep: N" in internal_notes. Use the output to link each one by hand from the
 * booking page's Departure picker in the admin (that also updates the seat count).
 *
 *   npx tsx scripts/list-unlinked-website-bookings.ts
 *
 * Read-only: runs SELECTs only and writes nothing.
 * Requires DATABASE_URL in .env.local (or ENV_FILE=path).
 */
import { config } from 'dotenv';
config({ path: process.env.ENV_FILE ?? '.env.local' });

import mysql, { type RowDataPacket } from 'mysql2/promise';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const conn = await mysql.createConnection({ uri: url });
  try {
    const [rows] = await conn.query<RowDataPacket[]>(`
      SELECT b.id, b.booking_reference, b.status, b.created_at,
             b.num_adults, b.num_children, b.tour_id,
             c.first_name, c.last_name, c.email,
             b.internal_notes
      FROM bookings b
      LEFT JOIN customers c ON c.id = b.customer_id
      WHERE b.departure_id IS NULL AND b.internal_notes LIKE '%Dep: %'
      ORDER BY b.created_at
    `);

    if (rows.length === 0) {
      console.log('No unlinked website bookings found.');
      return;
    }

    const [deps] = await conn.query<RowDataPacket[]>(`
      SELECT d.id, d.tour_id, d.start_date, d.status, t.title
      FROM departures d LEFT JOIN tours t ON t.id = d.tour_id
    `);
    const depById = new Map(deps.map((d) => [String(d.id), d]));
    const fmtDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v));

    console.log(`${rows.length} booking(s) to link:\n`);
    for (const b of rows) {
      const depRef = /Dep: ([^|\s]+)/.exec(String(b.internal_notes))?.[1] ?? '?';
      const dep = depById.get(depRef);
      const pick = dep
        ? `departure #${dep.id} — ${dep.title ?? `tour #${dep.tour_id}`}, starts ${fmtDate(dep.start_date)}${dep.status === 'CANCELLED' ? ' (CANCELLED)' : ''}`
        : `"${depRef}" — not a departure in the database (offline fallback id?), ask the customer`;
      const seats = Number(b.num_adults ?? 0) + Number(b.num_children ?? 0);
      console.log(
        `#${b.id} ${b.booking_reference}  ${b.status}  booked ${fmtDate(b.created_at)}\n` +
        `   ${b.first_name ?? ''} ${b.last_name ?? ''} <${b.email ?? '?'}>, ${seats} traveller(s)\n` +
        `   picked: ${pick}\n`,
      );
    }
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
