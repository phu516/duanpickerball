alter table elo_players add column doubles_rating int;
alter table elo_players add column doubles_games_played int not null default 0;
alter table elo_matches add column mode varchar(16) not null default 'SINGLES';

create table elo_match_players (
  match_id bigint not null,
  player_id bigint not null,
  team varchar(1) not null,
  primary key (match_id, player_id),
  foreign key (match_id) references elo_matches(id),
  foreign key (player_id) references elo_players(id),
  check (ascii(team) >= 65 and ascii(team) <= 66)
);
insert into elo_match_players(match_id,player_id,team) select id,player_a_id,'A' from elo_matches;
insert into elo_match_players(match_id,player_id,team) select id,player_b_id,'B' from elo_matches;
create index ix_elo_match_players_player on elo_match_players(player_id,match_id);

create table elo_queue_lock (id int primary key);
insert into elo_queue_lock(id) values(1);
create table elo_queue (
  id varchar(36) primary key,
  player_id bigint not null,
  account_id bigint not null,
  active_player_id bigint unique,
  mode varchar(16) not null,
  status varchar(16) not null,
  created_ms bigint not null,
  group_id varchar(36),
  team varchar(1),
  accepted boolean not null default false,
  deadline_ms bigint not null default 0,
  match_id bigint,
  foreign key (player_id) references elo_players(id),
  foreign key (active_player_id) references elo_players(id),
  foreign key (account_id) references users(id),
  foreign key (match_id) references elo_matches(id)
);
create index ix_elo_queue_waiting on elo_queue(status,mode,created_ms);
create index ix_elo_queue_group on elo_queue(group_id);
