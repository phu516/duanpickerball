delete from product_fulfillment_options
where method = 'HOME_DELIVERY'
  and product_id in (
    select p.id
    from products p
    join categories c on p.category_id = c.id
    where c.slug = 'nuoc-uong'
  );

delete from product_fulfillment_options
where method in ('STORE_PICKUP', 'COURT_DELIVERY')
  and product_id in (
    select p.id
    from products p
    join categories c on p.category_id = c.id
    where c.slug in ('vot-pickleball', 'trang-phuc', 'phu-kien')
  );
