import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db/pool.js';
import { AppError, notFound } from '../errors.js';
import { DURATIONS, findCourt, listCourts, listSlots } from './repository.js';

const listQuery = z.object({ kind: z.enum(['society', 'futsal', 'campo', 'futevolei', 'beach-tenis']).optional() });
const slotsQuery = z.object({
  date: z.iso.date(),
  duration: z.coerce.number().pipe(z.literal(DURATIONS)).default(60),
});

export function courtRoutes(db: Db) {
  const router = Router();

  router.get('/', async (req, res) => {
    res.json({ courts: await listCourts(db, listQuery.parse(req.query).kind) });
  });

  router.get('/:slug', async (req, res) => {
    const court = await findCourt(db, req.params.slug);
    if (!court) throw notFound('Quadra não encontrada.');
    res.json({ court });
  });

  router.get('/:slug/slots', async (req, res) => {
    const { date, duration } = slotsQuery.parse(req.query);
    const court = await findCourt(db, req.params.slug);
    if (!court) throw notFound('Quadra não encontrada.');
    const slots = await listSlots(db, court.id, date, duration);
    if (slots.length === 0) throw new AppError(422, 'date_unavailable', 'Escolha uma data nos próximos 14 dias.');
    res.json({ date, duration, slots });
  });

  return router;
}
