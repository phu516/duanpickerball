update orders
set status = 'CANCELLED', updated_at = current_timestamp(6)
where status = 'REFUND_PENDING';
