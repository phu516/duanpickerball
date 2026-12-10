alter table orders add column sales_channel varchar(16) not null default 'ONLINE';

update orders set sales_channel = 'ONSITE'
where status = 'COMPLETED'
  and delivery_address in ('Thanh toán QR trực tiếp tại sân', 'Thanh toán tiền mặt trực tiếp tại sân');

create index ix_orders_channel_created on orders(sales_channel, created_at);
create index ix_bookings_status_start_end on bookings(status, start_at, end_at);
create index ix_payments_status_paid_order on payments(status, paid_at, order_id);
