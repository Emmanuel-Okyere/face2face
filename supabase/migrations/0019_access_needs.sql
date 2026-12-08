-- Accessibility at events: people with a disability (and older people) get
-- ground-floor rooms and lower beds first.
--   event_registrants.disability   the person has a disability / needs easy access
--   event_registrants.access_note  what they need ("wheelchair", "can't climb stairs")
--   event_rooms.ground_floor       no stairs to reach it
--   event_rooms.bunks              bunk beds: odd beds are the lower bunks
--   events.senior_age              from this age a person also counts as priority
alter table event_registrants add column if not exists disability boolean not null default false;
alter table event_registrants add column if not exists access_note text check (access_note is null or length(access_note) <= 200);
alter table event_rooms add column if not exists ground_floor boolean not null default false;
alter table event_rooms add column if not exists bunks boolean not null default false;
alter table events add column if not exists senior_age int not null default 60 check (senior_age between 30 and 120);
