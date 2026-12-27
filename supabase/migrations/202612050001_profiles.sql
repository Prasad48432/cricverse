create schema cricket;

revoke all on schema cricket from public;

create table cricket.catalogs (
    version text primary key check (version ~ '^[0-9a-f]{64}$'),
    format text not null check (format in ('ipl', 'test', 'odi', 't20i')),
    stat_version text not null check (length(stat_version) > 0),
    source jsonb not null check (jsonb_typeof(source) = 'object'),
    artifact jsonb not null check (jsonb_typeof(artifact) = 'object'),
    created_at timestamptz not null default now()
);

create table cricket.profiles (
    catalog_version text not null references cricket.catalogs (version),
    gender text not null,
    period text not null,
    player_id text not null check (length(player_id) > 0),
    is_prime boolean not null,
    payload jsonb not null check (jsonb_typeof(payload) = 'object'),
    primary key (catalog_version, gender, period, player_id, is_prime)
);

create table cricket.pools (
    catalog_version text not null references cricket.catalogs (version),
    gender text not null,
    period text not null,
    team text not null,
    members jsonb not null check (jsonb_typeof(members) = 'object'),
    primary key (catalog_version, gender, period, team)
);

alter table cricket.catalogs enable row level security;
alter table cricket.profiles enable row level security;
alter table cricket.pools enable row level security;

revoke all on all tables in schema cricket from public;

-- The production importer uses a dedicated database role with SELECT and INSERT only.
-- Client roles have no schema usage, grants or row policies.
