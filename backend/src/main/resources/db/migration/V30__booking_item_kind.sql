alter table booking_items
  add column item_kind varchar(20) not null default 'PURCHASE';
