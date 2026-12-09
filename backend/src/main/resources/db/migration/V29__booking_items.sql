create table booking_items (
  id bigint auto_increment primary key,
  booking_id bigint not null,
  variant_id bigint not null,
  product_name varchar(240) not null,
  sku varchar(80) not null,
  unit_price decimal(18,2) not null,
  quantity int not null,
  status varchar(20) not null default 'HELD',
  created_at datetime(6) not null,
  constraint fk_booking_item_booking foreign key (booking_id) references bookings(id),
  constraint fk_booking_item_variant foreign key (variant_id) references product_variants(id)
);
create index ix_booking_items_booking on booking_items(booking_id);
