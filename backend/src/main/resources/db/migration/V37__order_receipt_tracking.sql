alter table orders add column confirmed_at datetime(6);
alter table orders add column shipped_at datetime(6);
alter table orders add column received_at datetime(6);
alter table orders add column completed_at datetime(6);
alter table orders add column delivery_failure_reason varchar(250);
