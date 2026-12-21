-- Files on tickets. The bytes sit in a private Storage bucket that no browser
-- role can reach; the server reads and writes it with the secret key, and only
-- after the database has said the caller may. This migration makes the bucket
-- and lets staff read the rows of the files their company's conversations hold.
-- Everything that creates or changes a row is a function, added with the
-- feature that needs it. See docs/architecture/database-security.md.

-- 1. Staff read the files of their own company's messages --------------------
alter table app.attachments enable row level security;

grant select on app.attachments to authenticated;

-- A pending upload (no message yet) belongs to whoever is writing the message
-- and is nobody else's to see. current_org_id() is null for a revoked, expired
-- or banned session, so the policy fails closed with everything else built on
-- it. The foreign keys carry the company, so a row cannot name another
-- company's ticket.
create policy attachments_select on app.attachments for select to authenticated
  using (organization_id = (select private.current_org_id())
    and message_id is not null);

-- 2. The bucket ----------------------------------------------------------------
-- Objects are named `<company>/<ticket>/<id>.<extension>`. There is no policy on
-- storage.objects for this bucket, so `anon` and `authenticated` can neither
-- list, read nor write it; the secret key bypasses Row Level Security by design.
-- The limits repeat what the server checks, as a second line.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ticket-files', 'ticket-files', false, 4194304,
  array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
