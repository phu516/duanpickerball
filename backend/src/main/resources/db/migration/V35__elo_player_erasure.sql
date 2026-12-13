alter table elo_players add column deleted_at datetime(6);

create index ix_elo_players_deleted_created on elo_players(deleted_at, created_at);
create index ix_elo_matches_player_b on elo_matches(player_b_id, confirmed_at);
