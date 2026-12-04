alter table bookings add column arrived_at timestamp null;
alter table bookings add column arrival_recorded_at timestamp null;
alter table bookings add column checked_in_at timestamp null;
alter table bookings add column check_in_recorded_at timestamp null;
alter table bookings add column completed_at timestamp null;
alter table bookings add column completion_recorded_at timestamp null;
alter table bookings add column no_show_review_required boolean not null default false;
