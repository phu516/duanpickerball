create index ix_orders_fulfillment_completion on orders(fulfillment_method, status, delivered_at);
create index ix_bookings_completion on bookings(status, completion_recorded_at);
