grant usage on schema public to service_role;
grant select, insert, update, delete
  on table public.profiles,
           public.bookings,
           public.quotations,
           public.invoices,
           public.payments,
           public.event_preparation,
           public.checklist_items,
           public.activity_log
  to service_role;

insert into public.profiles (id, full_name, email)
select
  id,
  coalesce(raw_user_meta_data->>'full_name', ''),
  coalesce(email, '')
from auth.users
on conflict (id) do update
set full_name = excluded.full_name,
    email = excluded.email;
