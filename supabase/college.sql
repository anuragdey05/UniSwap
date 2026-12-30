-- Sets the live site's college. Needs the psql variables college_name and college_domain.
insert into public.institutions (name, slug, allowed_email_domain)
values (:'college_name', 'campus', :'college_domain')
on conflict (slug) do update set
  name = excluded.name,
  allowed_email_domain = excluded.allowed_email_domain;
