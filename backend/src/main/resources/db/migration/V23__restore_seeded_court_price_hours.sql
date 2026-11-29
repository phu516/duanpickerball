-- Earlier imports stored the 06:00-23:00 Vietnam tariff seven hours behind.
-- Match only the original six courts and their reversed default tariff.
update court_price_rules
set start_time = '06:00:00', end_time = '23:00:00'
where start_time = '23:00:00' and end_time = '16:00:00'
  and court_id in (select id from courts where code in ('S01','S02','S03','S04','S05','S06'))
  and ((day_of_week between 1 and 5 and hourly_price = 120000)
       or (day_of_week between 6 and 7 and hourly_price = 150000));
