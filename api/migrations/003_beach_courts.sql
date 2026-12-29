ALTER TABLE courts DROP CONSTRAINT courts_kind_check;
ALTER TABLE courts ADD CONSTRAINT courts_kind_check
  CHECK (kind IN ('society', 'futsal', 'campo', 'futevolei', 'beach-tenis'));

INSERT INTO courts (slug, name, kind, players, description, price_cents, opens_hour, closes_hour) VALUES
('beach-tenis-coberta', 'Beach tênis coberta', 'beach-tenis', '2 contra 2',
 'Areia fofa e tratada, com cobertura e iluminação de LED. Raquetes e bolinhas inclusas.',
 14000, 7, 23),
('beach-tenis-aberta', 'Beach tênis aberta', 'beach-tenis', '2 contra 2',
 'Areia fofa e tratada ao ar livre, com refletores para jogar à noite. Raquetes e bolinhas inclusas.',
 11000, 7, 22),
('futevolei-coberta', 'Futevôlei coberta', 'futevolei', '2 contra 2',
 'Areia fofa com cobertura e iluminação de LED. Rede na altura oficial. Bola inclusa.',
 13000, 7, 23),
('futevolei-aberta', 'Futevôlei aberta', 'futevolei', '2 contra 2',
 'Areia fofa ao ar livre, com refletores e ducha ao lado. Rede na altura oficial. Bola inclusa.',
 10000, 7, 22);

-- Past bookings still point to this court, so it leaves the list instead of being deleted.
UPDATE courts SET active = false WHERE slug = 'futsal-azul';
UPDATE courts
SET description = 'Piso de madeira, arquibancada e vestiário ao lado. Use tênis de sola lisa. Bola inclusa.'
WHERE slug = 'futsal-ginasio';
