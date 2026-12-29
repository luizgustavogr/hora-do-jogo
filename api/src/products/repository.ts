import type { Db } from '../db/pool.js';

export interface Product {
  id: string;
  slug: string;
  name: string;
  category: string;
  summary: string;
  description: string;
  priceCents: number;
}

const COLUMNS = 'id, slug, name, category, summary, description, price_cents AS "priceCents"';

export async function listProducts(db: Db, filter: { category?: string; search?: string }): Promise<Product[]> {
  const search = filter.search ? `%${filter.search.replace(/[\\%_]/g, '\\$&')}%` : null;
  const { rows } = await db.query<Product>(
    `SELECT ${COLUMNS} FROM products
     WHERE active AND ($1::text IS NULL OR category = $1)
       AND ($2::text IS NULL OR name ILIKE $2 OR summary ILIKE $2)
     ORDER BY name`,
    [filter.category ?? null, search],
  );
  return rows;
}

export async function findProduct(db: Db, slug: string): Promise<Product | null> {
  const { rows } = await db.query<Product>(`SELECT ${COLUMNS} FROM products WHERE active AND slug = $1`, [slug]);
  return rows[0] ?? null;
}
