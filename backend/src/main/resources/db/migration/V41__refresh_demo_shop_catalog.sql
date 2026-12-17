-- Refresh only the known demo catalogue. Preserve IDs, SKU, price, stock and order snapshots.
-- User-authorized demo refresh: see docs/shop-catalog.json for the name/photo mapping.
-- Deactivate imported sample duplicates instead of deleting records referenced by orders.
update products p join product_variants v on v.product_id=p.id
set p.active=false where p.image_url like 'https://images.unsplash.com/%' and (
 (v.sku like 'FAKER-%' and p.name like '% · mẫu %') or
 (v.sku regexp '^PZ-0[0-9][0-9]-h2-backend-[0-9]+$' and p.name in ('Vợt Carbon Pro 16mm', 'Vợt Control Lite', 'Vợt Starter Set', 'Áo thi đấu DryFit', 'Quần thể thao Flex', 'Bóng ngoài trời hộp 6', 'Quấn cán chống trượt', 'Nước suối 500ml', 'Nước điện giải 500ml', 'Trà chanh mật ong')));

update products p join product_variants v on v.product_id=p.id
set p.name='Vợt JOOLA Essentials · Đen', p.brand='JOOLA',
    p.description='Mặt vợt fiberglass, lõi 12mm. Dành cho những buổi làm quen và luyện tập.', p.image_url='/shop/essentials-black.jpg'
where v.sku='PZ-001' and p.name='Vợt Carbon Pro 16mm' and p.image_url like 'https://images.unsplash.com/%';

update products p join product_variants v on v.product_id=p.id
set p.name='Vợt JOOLA Essentials Dash · Xanh ngọc', p.brand='JOOLA',
    p.description='Thiết kế Dash với cán và viền xanh ngọc, phù hợp người mới chơi.', p.image_url='/shop/dash-teal.jpg'
where v.sku='PZ-002' and p.name='Vợt Control Lite' and p.image_url like 'https://images.unsplash.com/%';

update products p join product_variants v on v.product_id=p.id
set p.name='Bộ vợt JOOLA Essentials', p.brand='JOOLA',
    p.description='Bộ gồm 2 vợt, 2 bóng Primo và túi đeo. Sẵn sàng ra sân cùng bạn bè.', p.image_url='/shop/essentials-set.jpg'
where v.sku='PZ-003' and p.name='Vợt Starter Set' and p.image_url like 'https://images.unsplash.com/%';

update products p join product_variants v on v.product_id=p.id
set p.name='Áo JOOLA Court Short Sleeve · Trắng', p.brand='JOOLA',
    p.description='Áo thể thao tay ngắn màu trắng, phom raglan linh hoạt khi vận động.', p.image_url='/shop/court-shirt-front.jpg'
where v.sku='PZ-004' and p.name='Áo thi đấu DryFit' and p.image_url like 'https://images.unsplash.com/%';

update products p join product_variants v on v.product_id=p.id
set p.name='Quần JOOLA Woven 7 inch · Trắng', p.brand='JOOLA',
    p.description='Quần thể thao trắng, chất vải nhẹ. Gọn gàng cho buổi tập và ngày thi đấu.', p.image_url='/shop/court-shorts.jpg'
where v.sku='PZ-005' and p.name='Quần thể thao Flex' and p.image_url like 'https://images.unsplash.com/%';

update products p join product_variants v on v.product_id=p.id
set p.name='Bóng JOOLA Primo · Bộ 4 quả', p.brand='JOOLA',
    p.description='Bộ 4 bóng pickleball màu vàng. Dễ quan sát và tiện mang theo ra sân.', p.image_url='/shop/primo-four.jpg'
where v.sku='PZ-006' and p.name='Bóng ngoài trời hộp 6' and p.image_url like 'https://images.unsplash.com/%';

update products p join product_variants v on v.product_id=p.id
set p.name='Quấn cán JOOLA Premium · Bộ 4', p.brand='JOOLA',
    p.description='Bộ 4 cuộn quấn cán màu xám, giúp làm mới bề mặt cầm vợt.', p.image_url='/shop/overgrip.jpg'
where v.sku='PZ-007' and p.name='Quấn cán chống trượt' and p.image_url like 'https://images.unsplash.com/%';

update products p join product_variants v on v.product_id=p.id
set p.name='Nước khoáng La Vie 500ml', p.brand='La Vie',
    p.description='Chai nước khoáng 500ml, tiện dùng trong buổi chơi tại sân.', p.image_url='/shop/lavie.png'
where v.sku='PZ-008' and p.name='Nước suối 500ml' and p.image_url like 'https://images.unsplash.com/%';

update products p join product_variants v on v.product_id=p.id
set p.name='Pocari Sweat 500ml', p.brand='Pocari Sweat',
    p.description='Nước uống bổ sung ion dạng chai 500ml. Phục vụ tại sân.', p.image_url='/shop/pocari.avif'
where v.sku='PZ-009' and p.name='Nước điện giải 500ml' and p.image_url like 'https://images.unsplash.com/%';

update products p join product_variants v on v.product_id=p.id
set p.name='Trà Lipton chanh mật ong 350ml', p.brand='Lipton',
    p.description='Trà xanh vị chanh mật ong, chai 350ml. Một lựa chọn giải khát tại sân.', p.image_url='/shop/lipton.webp'
where v.sku='PZ-010' and p.name='Trà chanh mật ong' and p.image_url like 'https://images.unsplash.com/%';

insert into product_images(product_id,variant_id,url,sort_order,primary_image)
select p.id,null,'/shop/essentials-back.jpg',0,false from products p join product_variants v on v.product_id=p.id
where v.sku='PZ-001' and p.image_url='/shop/essentials-black.jpg'
and not exists (select 1 from product_images i where i.product_id=p.id and i.url='/shop/essentials-back.jpg');

insert into product_images(product_id,variant_id,url,sort_order,primary_image)
select p.id,null,'/shop/court-shirt.jpg',0,false from products p join product_variants v on v.product_id=p.id
where v.sku='PZ-004' and p.image_url='/shop/court-shirt-front.jpg'
and not exists (select 1 from product_images i where i.product_id=p.id and i.url='/shop/court-shirt.jpg');

insert into product_images(product_id,variant_id,url,sort_order,primary_image)
select p.id,null,'/shop/court-shorts-back.jpg',0,false from products p join product_variants v on v.product_id=p.id
where v.sku='PZ-005' and p.image_url='/shop/court-shorts.jpg'
and not exists (select 1 from product_images i where i.product_id=p.id and i.url='/shop/court-shorts-back.jpg');

-- Keep the two administrator-added demo drinks, with their existing IDs/SKU/price/stock.
-- Name and picture refer to the actual pack shown; only match the original URL and name.
update products p join product_variants v on v.product_id=p.id
set p.name='Rockstar · Lốc 6 lon 250ml', p.brand='Rockstar', p.description='Lốc 6 lon nước tăng lực Rockstar 250ml, bao bì vàng.', p.image_url='/shop/rockstar.webp'
where v.sku='PZ-011' and p.name='Rock Start' and p.image_url='https://img.bhxwork.vn/imgt/bhx/f_webp,fit_outside,quality_95,s_1560x1168/https://cdnv2.tgdd.vn/bhx-static/bhx/production/2025/12/image/Products/Images/3226/261687/bhx/loc-6-lon-nuoc-tang-luc-rockstar-lon-250ml_202512231528294626.jpg';

update products p join product_variants v on v.product_id=p.id
set p.name='Coca-Cola Original · Lon', p.brand='Coca-Cola', p.description='Nước ngọt Coca-Cola vị nguyên bản, dạng lon.', p.image_url='/shop/coca.png'
where v.sku='pz-0001' and p.name='Coca' and p.image_url='https://www.coca-cola.com/content/dam/onexp/vn/vi/brands/coca-cola/vn-coca-cola.png';
