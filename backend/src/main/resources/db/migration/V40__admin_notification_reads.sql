create table admin_notification_reads (
  user_id bigint not null,
  kind varchar(16) not null,
  resource_id bigint not null,
  seen_version int not null,
  seen_at datetime(6) not null,
  primary key (user_id,kind,resource_id),
  foreign key (user_id) references users(id)
);
