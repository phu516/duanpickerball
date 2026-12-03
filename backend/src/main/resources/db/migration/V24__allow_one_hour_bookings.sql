-- Apply the new one-hour minimum to new bookings on existing installations.
-- Existing booking policy snapshots remain unchanged.
update settings set setting_value = '60', updated_at = current_timestamp
where setting_key = 'booking.minimum_minutes';

insert into settings (setting_key, setting_value, updated_at)
select 'booking.minimum_minutes', '60', current_timestamp
where not exists (select 1 from settings where setting_key = 'booking.minimum_minutes');
