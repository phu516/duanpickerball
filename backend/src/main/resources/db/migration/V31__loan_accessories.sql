create table if not exists loan_accessories (
  id bigint auto_increment primary key,
  name varchar(240) not null,
  category_name varchar(120) not null default 'Phụ kiện cho mượn',
  brand varchar(120) not null default 'PickleZone',
  description varchar(2000),
  emoji varchar(12) not null default '🏓',
  sku varchar(80) not null unique,
  image_url varchar(500),
  total_stock int not null default 0,
  borrowed_qty int not null default 0,
  active boolean not null default true,
  created_at datetime(6) not null default current_timestamp(6)
);

insert into loan_accessories (name, category_name, brand, description, emoji, sku, image_url, total_stock, borrowed_qty, active, created_at)
select p.name, c.name, p.brand, p.description, p.emoji, v.sku, p.image_url, v.stock_on_hand, 0, true, p.created_at
from product_variants v
join products p on p.id = v.product_id
join categories c on c.id = p.category_id
where p.active = true and v.active = true
  and (
    lower(c.slug) like '%vot%' or lower(c.slug) like '%phu-kien%'
    or lower(c.name) like '%vợt%' or lower(c.name) like '%bóng%'
    or lower(c.name) like '%banh%' or lower(c.name) like '%phụ kiện%'
  )
  and not exists (select 1 from loan_accessories la where la.sku = v.sku);

alter table booking_items modify column variant_id bigint null;
alter table booking_items add column loan_accessory_id bigint null;
alter table booking_items add constraint fk_booking_item_loan_accessory foreign key (loan_accessory_id) references loan_accessories(id);

update booking_items bi
join loan_accessories la on la.sku = bi.sku
set bi.loan_accessory_id = la.id,
    bi.variant_id = null
where bi.item_kind = 'LOAN';

update loan_accessories la
set la.borrowed_qty = coalesce((
  select sum(bi.quantity)
  from booking_items bi
  where bi.loan_accessory_id = la.id
    and bi.item_kind = 'LOAN'
    and bi.status = 'HELD'
), 0);

update product_variants pv
join (
  select bi.sku, sum(bi.quantity) as held_qty
  from booking_items bi
  where bi.item_kind = 'LOAN' and bi.status = 'HELD' and bi.loan_accessory_id is not null
  group by bi.sku
) x on x.sku = pv.sku
set pv.stock_reserved = greatest(0, pv.stock_reserved - x.held_qty);
