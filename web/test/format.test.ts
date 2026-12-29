import { expect, it } from 'vitest';
import { nextDays } from '../src/format';

it('starts on the local day of São Paulo, even when UTC is already tomorrow', () => {
  const days = nextDays(3, Date.parse('2026-12-31T01:30:00Z'));
  expect(days.map((d) => d.date)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  expect(days[0]!.weekday).toBe('hoje');
});
