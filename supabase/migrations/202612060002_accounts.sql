ALTER TABLE cricverse_online.guests
    ADD COLUMN IF NOT EXISTS username text UNIQUE,
    ADD COLUMN IF NOT EXISTS password_salt bytea,
    ADD COLUMN IF NOT EXISTS password_hash bytea,
    ADD COLUMN IF NOT EXISTS profile_version bigint NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS cricverse_online.sessions (
    token_digest text PRIMARY KEY,
    guest_id uuid NOT NULL REFERENCES cricverse_online.guests,
    expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days'
);
CREATE INDEX IF NOT EXISTS sessions_guest ON cricverse_online.sessions (guest_id, expires_at);

CREATE TABLE IF NOT EXISTS cricverse_online.auth_limits (
    client text PRIMARY KEY,
    until timestamptz NOT NULL,
    attempts integer NOT NULL
);

CREATE TABLE IF NOT EXISTS cricverse_online.account_drafts (
    id text PRIMARY KEY,
    guest_id uuid NOT NULL REFERENCES cricverse_online.guests,
    state jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    coins integer CHECK (coins >= 0),
    xp integer CHECK (xp >= 0)
);
CREATE INDEX IF NOT EXISTS account_drafts_guest ON cricverse_online.account_drafts (guest_id, updated_at DESC);
