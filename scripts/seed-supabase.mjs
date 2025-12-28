import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const REQUIRED_ENV = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'];
const missingEnv = REQUIRED_ENV.filter((key) => !process.env[key]);

if (missingEnv.length > 0) {
  console.error(
    `Missing environment variables: ${missingEnv.join(', ')}. ` +
      'Create a .env file (see .env.example) or export them before running the seed script.'
  );
  process.exit(1);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR || path.resolve(__dirname, '..', 'data');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

const chunkedUpsert = async (table, rows, chunkSize = 500) => {
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await supabase.from(table).upsert(chunk, { onConflict: 'id' });

    if (error) {
      throw new Error(`Failed to seed ${table} (rows ${i + 1}-${i + chunk.length}): ${error.message}`);
    }
  }
};

const readJson = async (fileName) => {
  const filePath = path.join(DATA_DIR, fileName);
  const raw = await readFile(filePath, 'utf-8');
  return JSON.parse(raw);
};

const coerceRequirementValue = (value) => {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value === 'number') {
    return value;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();

    if (!trimmed || trimmed.toLowerCase() === 'none') {
      return null;
    }

    if (trimmed.toUpperCase() === 'MAX') {
      return trimmed.toUpperCase();
    }

    const num = Number(trimmed);
    return Number.isNaN(num) ? trimmed : num;
  }

  return value;
};

const main = async () => {
  try {
    const [investments, orders] = await Promise.all([
      readJson('investments.json'),
      readJson('orders.json')
    ]);

    const normalizedOrders = orders.map((order) => ({
      ...order,
      requirement_value: coerceRequirementValue(order.requirement_value)
    }));

    console.log(`Seeding ${investments.length} investments...`);
    await chunkedUpsert('investments', investments);
    console.log('Investments seeded successfully.');

    console.log(`Seeding ${normalizedOrders.length} orders...`);
    await chunkedUpsert('orders', normalizedOrders);
    console.log('Orders seeded successfully.');

    console.log('Seeding complete.');
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
};

main();

