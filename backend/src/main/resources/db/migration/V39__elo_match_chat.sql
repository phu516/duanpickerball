create table elo_match_messages (
  id bigint auto_increment primary key,
  match_id bigint not null,
  sender_player_id bigint not null,
  sender_account_id bigint not null,
  client_message_id varchar(36) not null,
  content varchar(2000) not null,
  created_at datetime(6) not null,
  foreign key (match_id) references elo_matches(id),
  foreign key (sender_player_id) references elo_players(id),
  foreign key (sender_account_id) references users(id),
  unique (match_id, sender_account_id, client_message_id)
);
create index ix_elo_messages_match_cursor on elo_match_messages(match_id, id);
