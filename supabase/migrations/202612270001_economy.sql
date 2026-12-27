CREATE TABLE IF NOT EXISTS cricverse_online.coin_ledger (
    guest_id uuid NOT NULL REFERENCES cricverse_online.guests,
    reason text NOT NULL CHECK (reason IN ('room_entry', 'shop_purchase', 'shop_refund', 'power_exchange', 'rewarded_ad')),
    source_id text NOT NULL,
    delta bigint NOT NULL CHECK (delta <> 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (guest_id, reason, source_id),
    CHECK ((reason IN ('room_entry', 'shop_refund', 'power_exchange') AND delta < 0)
        OR (reason IN ('shop_purchase', 'rewarded_ad') AND delta > 0))
);

CREATE TABLE IF NOT EXISTS cricverse_online.store_purchases (
    store text NOT NULL,
    environment text NOT NULL,
    transaction_id text NOT NULL,
    guest_id uuid NOT NULL REFERENCES cricverse_online.guests,
    product_id text NOT NULL,
    grant_id uuid NOT NULL UNIQUE,
    refunded boolean NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (store, environment, transaction_id)
);

CREATE TABLE IF NOT EXISTS cricverse_online.rewarded_ad_claims (
    id uuid PRIMARY KEY,
    guest_id uuid NOT NULL REFERENCES cricverse_online.guests,
    placement text NOT NULL CHECK (placement IN ('home', 'post_match')),
    match_id text,
    ad_unit text NOT NULL,
    coins integer NOT NULL CHECK (coins > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    transaction_id text UNIQUE,
    CHECK ((placement = 'post_match') = (match_id IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS rewarded_ad_account ON cricverse_online.rewarded_ad_claims (guest_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS rewarded_ad_match ON cricverse_online.rewarded_ad_claims (guest_id, match_id)
    WHERE transaction_id IS NOT NULL AND match_id IS NOT NULL;

ALTER TABLE cricverse_online.coin_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE cricverse_online.store_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE cricverse_online.rewarded_ad_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cricverse_online.coin_ledger, cricverse_online.store_purchases,
    cricverse_online.rewarded_ad_claims FROM PUBLIC;
