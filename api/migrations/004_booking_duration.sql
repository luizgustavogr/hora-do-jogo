ALTER TABLE bookings ADD COLUMN ends_at timestamptz;
UPDATE bookings SET ends_at = starts_at + interval '1 hour';
ALTER TABLE bookings ALTER COLUMN ends_at SET NOT NULL;
ALTER TABLE bookings ADD CONSTRAINT bookings_duration_check
  CHECK (ends_at - starts_at IN (interval '60 minutes', interval '90 minutes', interval '120 minutes'));

-- Bookings now have different lengths, so comparing start times is not enough: 19h to 20h30
-- and 20h to 21h must clash. Back-to-back bookings are fine, since a range excludes its end.
CREATE EXTENSION IF NOT EXISTS btree_gist;
DROP INDEX bookings_slot_idx;
ALTER TABLE bookings ADD CONSTRAINT bookings_no_overlap
  EXCLUDE USING gist (court_id WITH =, tstzrange(starts_at, ends_at) WITH &&)
  WHERE (status IN ('pending', 'paid'));
