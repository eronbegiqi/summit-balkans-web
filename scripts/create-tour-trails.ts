/**
 * One-off migration: creates the `tour_trails` table used by the 3D trail map.
 * Safe to re-run (CREATE TABLE IF NOT EXISTS). Touches no existing table.
 *
 *   npx tsx scripts/create-tour-trails.ts
 */
import { config } from 'dotenv';
import mysql from 'mysql2/promise';

config({ path: '.env.local' });

async function main() {
  const conn = await mysql.createConnection(process.env.DATABASE_URL!);
  await conn.query(`
    CREATE TABLE IF NOT EXISTS tour_trails (
      tour_id BIGINT NOT NULL PRIMARY KEY,
      data JSON NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_tour_trails_tour FOREIGN KEY (tour_id) REFERENCES tours(id) ON DELETE CASCADE
    )
  `);
  const [rows] = await conn.query('SELECT COUNT(*) AS n FROM tour_trails');
  console.log('tour_trails ready, rows:', (rows as Array<{ n: number }>)[0].n);
  await conn.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
