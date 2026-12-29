CREATE TABLE courts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        text NOT NULL UNIQUE,
  name        text NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('society', 'futsal', 'campo')),
  players     text NOT NULL,
  description text NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents > 0),
  opens_hour  integer NOT NULL CHECK (opens_hour BETWEEN 0 AND 23),
  closes_hour integer NOT NULL CHECK (closes_hour BETWEEN 1 AND 24),
  active      boolean NOT NULL DEFAULT true,
  CHECK (closes_hour > opens_hour)
);

-- Court name and price are copied to the booking so later edits do not rewrite past sales.
CREATE TABLE bookings (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_hash      text NOT NULL,
  idempotency_key uuid NOT NULL,
  court_id        uuid NOT NULL REFERENCES courts (id),
  court_name      text NOT NULL,
  starts_at       timestamptz NOT NULL,
  amount_cents    integer NOT NULL CHECK (amount_cents > 0),
  customer_name   text NOT NULL,
  customer_email  text NOT NULL,
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'cancelled', 'expired')),
  hold_until      timestamptz NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (buyer_hash, idempotency_key)
);

-- Two people can never hold the same hour, even if they click at the same instant.
CREATE UNIQUE INDEX bookings_slot_idx ON bookings (court_id, starts_at) WHERE status IN ('pending', 'paid');
CREATE INDEX bookings_buyer_idx ON bookings (buyer_hash, created_at DESC);
CREATE INDEX bookings_hold_idx ON bookings (hold_until) WHERE status = 'pending';

CREATE TABLE payments (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id         uuid NOT NULL REFERENCES bookings (id),
  gateway_payment_id text UNIQUE,
  status             text NOT NULL DEFAULT 'creating' CHECK (
    status IN ('creating', 'pending', 'approved', 'declined', 'cancelled', 'expired', 'failed')
  ),
  amount_cents       integer NOT NULL CHECK (amount_cents > 0),
  pix_code           text,
  checked_at         timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (status IN ('creating', 'failed') OR gateway_payment_id IS NOT NULL)
);

-- A booking has at most one open charge and is paid at most once, whatever the application does.
CREATE UNIQUE INDEX payments_one_open_idx ON payments (booking_id) WHERE status IN ('creating', 'pending');
CREATE UNIQUE INDEX payments_one_approved_idx ON payments (booking_id) WHERE status = 'approved';
CREATE INDEX payments_booking_idx ON payments (booking_id, created_at DESC);

CREATE TABLE payment_events (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payment_id  uuid NOT NULL REFERENCES payments (id),
  from_status text NOT NULL,
  to_status   text NOT NULL,
  source      text NOT NULL,
  applied     boolean NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX payment_events_payment_idx ON payment_events (payment_id, id);
