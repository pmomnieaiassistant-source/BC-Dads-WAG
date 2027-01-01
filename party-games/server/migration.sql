create schema if not exists party_games;
revoke all on schema party_games from public, anon, authenticated;
create table party_games.rooms(code text primary key,state text not null,touched timestamptz not null default now());
create index party_touched on party_games.rooms(touched);
create table party_games.narration_usage(day date primary key,uses integer not null);
alter table party_games.rooms enable row level security;
alter table party_games.narration_usage enable row level security;