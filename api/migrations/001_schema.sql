CREATE TABLE products (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        text NOT NULL UNIQUE,
  name        text NOT NULL,
  category    text NOT NULL CHECK (category IN ('planilha', 'documento', 'checklist')),
  summary     text NOT NULL,
  description text NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents > 0),
  file_name   text NOT NULL,
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Product name and price are copied to the order so later catalog edits do not rewrite past sales.
CREATE TABLE orders (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_hash      text NOT NULL,
  idempotency_key uuid NOT NULL,
  product_id      uuid NOT NULL REFERENCES products (id),
  product_name    text NOT NULL,
  amount_cents    integer NOT NULL CHECK (amount_cents > 0),
  customer_name   text NOT NULL,
  customer_email  text NOT NULL,
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'cancelled')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (buyer_hash, idempotency_key)
);

CREATE INDEX orders_buyer_idx ON orders (buyer_hash, created_at DESC);

CREATE TABLE payments (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id           uuid NOT NULL REFERENCES orders (id),
  gateway_payment_id text UNIQUE,
  status             text NOT NULL DEFAULT 'creating' CHECK (
    status IN ('creating', 'pending', 'approved', 'declined', 'cancelled', 'expired', 'failed')
  ),
  amount_cents       integer NOT NULL CHECK (amount_cents > 0),
  pix_code           text,
  expires_at         timestamptz,
  checked_at         timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (status IN ('creating', 'failed') OR gateway_payment_id IS NOT NULL)
);

-- An order has at most one open charge and is paid at most once, whatever the application does.
CREATE UNIQUE INDEX payments_one_open_idx ON payments (order_id) WHERE status IN ('creating', 'pending');
CREATE UNIQUE INDEX payments_one_approved_idx ON payments (order_id) WHERE status = 'approved';
CREATE INDEX payments_order_idx ON payments (order_id, created_at DESC);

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
