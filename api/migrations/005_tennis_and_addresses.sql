ALTER TABLE courts DROP CONSTRAINT courts_kind_check;
UPDATE courts SET
  kind = 'tenis',
  slug = replace(slug, 'beach-tenis', 'tenis'),
  name = replace(name, 'Beach tênis', 'Tênis')
WHERE kind = 'beach-tenis';
ALTER TABLE courts ADD CONSTRAINT courts_kind_check
  CHECK (kind IN ('society', 'futsal', 'campo', 'futevolei', 'tenis'));

UPDATE courts SET description = v.description
FROM (VALUES
  ('society-coberta', 'Grama sintética com cobertura e iluminação de LED. Coletes e bola inclusos.'),
  ('futsal-ginasio', 'Piso de madeira, arquibancada e vestiário ao lado. Bola inclusa.'),
  ('campo-grande', 'Grama natural em medida oficial. Traga a sua bola.'),
  ('tenis-coberta', 'Quadra de saibro com cobertura e iluminação de LED. Raquetes e bolinhas inclusas.'),
  ('tenis-aberta', 'Quadra de saibro ao ar livre, com refletores para jogar à noite. Raquetes e bolinhas inclusas.')
) AS v (slug, description)
WHERE courts.slug = v.slug;

-- Made-up addresses, for demonstration.
ALTER TABLE courts ADD COLUMN address text;
UPDATE courts SET address = CASE kind
  WHEN 'society' THEN 'Rua do Apito, 120, Jardim da Várzea, São Paulo'
  WHEN 'futsal' THEN 'Rua da Arquibancada, 45, Vila do Ginásio, São Paulo'
  WHEN 'campo' THEN 'Avenida do Gramado, 900, Parque da Várzea, São Paulo'
  WHEN 'futevolei' THEN 'Rua da Rede, 310, Vila da Areia, São Paulo'
  WHEN 'tenis' THEN 'Rua do Saibro, 78, Jardim das Quadras, São Paulo'
END;
ALTER TABLE courts ALTER COLUMN address SET NOT NULL;
