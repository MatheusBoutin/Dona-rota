require('dotenv').config();
const { Client } = require('pg');

async function main() {
  const client = new Client({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    options: '-c default_transaction_read_only=on',
  });
  await client.connect();
  try {
    const tables = await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name");
    const names = tables.rows.map(row => row.table_name);
    const result = { tables: names };
    if (names.includes('SchemaMigrations')) {
      result.migrations = (await client.query('SELECT name FROM "SchemaMigrations" ORDER BY name')).rows.map(row => row.name);
    }
    for (const name of ['Trips', 'Passengers', 'PassengerAttachments']) {
      if (names.includes(name)) result[name] = Number((await client.query(`SELECT count(*)::int AS count FROM "${name}"`)).rows[0].count);
    }
    if (names.includes('Trips')) {
      result.tripCapacities = (await client.query('SELECT id, "seatCapacity" FROM "Trips" WHERE "deletedAt" IS NULL ORDER BY id')).rows;
      const suspect = await client.query('SELECT id FROM "Trips" WHERE destination LIKE $1 OR destination LIKE $2 OR destination LIKE $3', ['%Ã%', '%Â%', '%â%']);
      result.suspectTripIds = suspect.rows.map(row => row.id);
    }
    console.log(JSON.stringify(result));
  } finally { await client.end(); }
}
main().catch(error => { console.error('Falha na inspeção somente leitura:', error.code || error.message); process.exitCode = 1; });
