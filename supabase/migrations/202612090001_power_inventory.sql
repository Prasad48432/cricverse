CREATE TABLE IF NOT EXISTS cricverse_online.power_inventory (
    guest_id uuid NOT NULL REFERENCES cricverse_online.guests(id),
    power text NOT NULL CHECK (power IN ('reroll', 'double', 'prime', 'swap')),
    quantity integer NOT NULL CHECK (quantity >= 0),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (guest_id, power)
);

CREATE TABLE IF NOT EXISTS cricverse_online.power_ledger (
    guest_id uuid NOT NULL,
    power text NOT NULL,
    action_id uuid NOT NULL,
    delta integer NOT NULL CHECK (delta <> 0),
    reason text NOT NULL CHECK (reason IN (
        'initial_grant', 'development_grant', 'match_consumption', 'refund',
        'level_up', 'achievement', 'purchase'
    )),
    match_id text,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (guest_id, power, action_id),
    FOREIGN KEY (guest_id, power) REFERENCES cricverse_online.power_inventory(guest_id, power),
    CHECK (reason <> 'match_consumption' OR (delta = -1 AND match_id IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS cricverse_online.power_admins (
    guest_id uuid PRIMARY KEY REFERENCES cricverse_online.guests(id)
);

ALTER TABLE cricverse_online.power_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE cricverse_online.power_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE cricverse_online.power_admins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cricverse_online.power_inventory, cricverse_online.power_ledger,
    cricverse_online.power_admins FROM PUBLIC;

CREATE OR REPLACE FUNCTION cricverse_online.initialize_powers(account uuid) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, cricverse_online AS $$
    WITH added AS (
        INSERT INTO power_inventory (guest_id, power, quantity)
        SELECT account, power, 1 FROM unnest(ARRAY['reroll', 'double', 'prime', 'swap']) AS power
        ON CONFLICT DO NOTHING
        RETURNING guest_id, power
    )
    INSERT INTO power_ledger (guest_id, power, action_id, delta, reason)
    SELECT guest_id, power, '00000000-0000-0000-0000-000000000000', 1, 'initial_grant' FROM added;
$$;

CREATE OR REPLACE FUNCTION cricverse_online.initialize_guest_powers() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, cricverse_online AS $$
BEGIN
    PERFORM initialize_powers(NEW.id);
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION cricverse_online.initialize_powers(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION cricverse_online.initialize_guest_powers() FROM PUBLIC;
DROP TRIGGER IF EXISTS initialize_guest_powers ON cricverse_online.guests;
CREATE TRIGGER initialize_guest_powers AFTER INSERT ON cricverse_online.guests
    FOR EACH ROW EXECUTE FUNCTION cricverse_online.initialize_guest_powers();

DO $$
BEGIN
    PERFORM cricverse_online.initialize_powers(id) FROM cricverse_online.guests;
END;
$$;

ALTER TABLE cricverse_online.account_drafts ADD COLUMN IF NOT EXISTS next_action double precision;
CREATE INDEX IF NOT EXISTS account_drafts_next_action ON cricverse_online.account_drafts (next_action)
    WHERE next_action IS NOT NULL;
