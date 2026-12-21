-- Removing files nobody will see: uploads that never reach a message, and the
-- files of a company that is deleted. The database only says which objects may
-- go; the server removes them with the secret key. See
-- docs/architecture/database-security.md.

-- 1. Claim the uploads nobody will send ----------------------------------------
-- A pending row is unused once it is discarded, or a day after it was made
-- without being sent. Claiming marks it discarded, so nothing can attach it any
-- more (every attach asks for an undiscarded row, and a check refuses a message
-- on a discarded one), and returns where its object is. The server removes the object and only then the row (below), so a removal
-- that fails leaves the row to be claimed again.
--
-- A row is left alone for its first 10 minutes even when it is discarded: the
-- upload that made it may still be storing the object, and removing the row then
-- would leave an object that nothing points to.
create function private.claim_unused_attachments(p_limit integer)
returns table (id uuid, object_path text)
language sql security definer set search_path = '' as $$
  with unused as materialized (
    select x.id from app.attachments x
    where x.message_id is null
      and x.created_at <= now() - interval '10 minutes'
      and (x.discarded_at is not null or x.created_at <= now() - interval '24 hours')
    order by x.created_at, x.id
    limit least(greatest(coalesce(p_limit, 0), 0), 1000)
    for update skip locked
  )
  update app.attachments a
  set discarded_at = coalesce(a.discarded_at, now())
  from unused
  where a.id = unused.id
  returning a.id, a.object_path
$$;

-- 2. Forget the rows whose objects are gone ------------------------------------
-- Only rows that were claimed or given up, and never one that is on a message.
create function private.delete_attachments(p_ids uuid[])
returns integer language sql security definer set search_path = '' as $$
  with removed as (
    delete from app.attachments a
    where a.id = any (p_ids) and a.message_id is null and a.discarded_at is not null
    returning 1
  )
  select count(*)::integer from removed
$$;

-- 3. Deleting a company names its files ----------------------------------------
-- delete_workspace as before (see 20261215081603_workspace_security.sql), but it
-- returns where the company's files are, because the rows that knew are gone
-- once it commits. The owner could not read them all: the policy on attachments
-- hides pending uploads. Adding a file locks its ticket (the foreign key does),
-- so holding the company and its tickets keeps any file from arriving between
-- reading the paths and deleting the rows.
drop function private.delete_workspace();
create function private.delete_workspace()
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  org_id uuid := private.current_org_id();
  paths text[];
begin
  if private.current_org_role() is distinct from 'owner' then
    raise exception 'owner only' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from app.organizations o where o.id = org_id for update;
  perform 1 from app.tickets t where t.organization_id = org_id for update;
  paths := array(select a.object_path from app.attachments a where a.organization_id = org_id);
  delete from app.organizations o where o.id = org_id;
  return paths;
end $$;

-- 4. Grants ---------------------------------------------------------------------
revoke all on function private.claim_unused_attachments(integer) from public;
revoke all on function private.delete_attachments(uuid[]) from public;
revoke all on function private.delete_workspace() from public;
grant execute on function
  private.claim_unused_attachments(integer),
  private.delete_attachments(uuid[])
to app_server;
grant execute on function private.delete_workspace() to authenticated;
