-- Replace the sample institution and domain before inviting pilot users.
insert into public.institutions (name, slug, allowed_email_domain)
values ('Your College', 'your-college', 'college.edu')
on conflict (slug) do update set
  name = excluded.name,
  allowed_email_domain = excluded.allowed_email_domain;
