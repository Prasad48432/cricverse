CREATE SCHEMA IF NOT EXISTS cricverse_online;
REVOKE ALL ON SCHEMA cricverse_online FROM PUBLIC;

CREATE TABLE IF NOT EXISTS cricverse_online.guests (
    id uuid PRIMARY KEY,
    token_digest text NOT NULL UNIQUE,
    name text NOT NULL
);
CREATE TABLE IF NOT EXISTS cricverse_online.rooms (
    id uuid PRIMARY KEY,
    code text NOT NULL UNIQUE,
    options jsonb NOT NULL,
    state jsonb NOT NULL,
    version bigint NOT NULL DEFAULT 0,
    deadline double precision,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rooms_clock ON cricverse_online.rooms (deadline) WHERE deadline IS NOT NULL;
CREATE TABLE IF NOT EXISTS cricverse_online.seats (
    room_id uuid NOT NULL REFERENCES cricverse_online.rooms,
    guest_id uuid NOT NULL REFERENCES cricverse_online.guests,
    seat smallint NOT NULL CHECK (seat IN (0, 1)),
    seen_at timestamptz,
    PRIMARY KEY (room_id, seat),
    UNIQUE (room_id, guest_id)
);
CREATE TABLE IF NOT EXISTS cricverse_online.results (
    id text PRIMARY KEY,
    room_id uuid NOT NULL REFERENCES cricverse_online.rooms,
    payload jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS cricverse_online.rewards (
    match_id text NOT NULL REFERENCES cricverse_online.results,
    guest_id uuid NOT NULL REFERENCES cricverse_online.guests,
    coins integer NOT NULL CHECK (coins >= 0),
    xp integer NOT NULL CHECK (xp >= 0),
    PRIMARY KEY (match_id, guest_id)
);
CREATE TABLE IF NOT EXISTS cricverse_online.receipts (
    guest_id uuid NOT NULL REFERENCES cricverse_online.guests,
    action_id uuid NOT NULL,
    fingerprint text NOT NULL,
    acknowledgement jsonb NOT NULL,
    PRIMARY KEY (guest_id, action_id)
);
CREATE TABLE IF NOT EXISTS cricverse_online.queue (
    guest_id uuid PRIMARY KEY REFERENCES cricverse_online.guests,
    options jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    seen_at timestamptz NOT NULL DEFAULT now(),
    room_id uuid REFERENCES cricverse_online.rooms
);
REVOKE ALL ON ALL TABLES IN SCHEMA cricverse_online FROM PUBLIC;
