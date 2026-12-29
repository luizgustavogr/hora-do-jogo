import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db/pool.js';
import { notFound } from '../errors.js';
import { findProduct, listProducts } from './repository.js';

const listQuery = z.object({
  category: z.enum(['planilha', 'documento', 'checklist']).optional(),
  search: z.string().trim().max(80).optional(),
});

export function productRoutes(db: Db) {
  const router = Router();

  router.get('/', async (req, res) => {
    res.json({ products: await listProducts(db, listQuery.parse(req.query)) });
  });

  router.get('/:slug', async (req, res) => {
    const product = await findProduct(db, req.params.slug);
    if (!product) throw notFound('Produto não encontrado.');
    res.json({ product });
  });

  return router;
}
