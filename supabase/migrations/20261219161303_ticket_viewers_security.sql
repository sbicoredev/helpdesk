-- Who has a ticket open. Members of a company record their own presence and see
-- the presence of their colleagues on the company's tickets, and nothing else:
-- a viewer row is advice for the next agent, never a lock. See
-- docs/architecture/database-security.md.

-- 1. Who may do what ---------------------------------------------------------
alter table app.ticket_viewers enable row level security;

-- Only is_replying can be updated: the clock is the server's (section 2), so no
-- grant on last_seen_at is needed, and the columns that name the row stay as
-- they were created.
grant select, insert on app.ticket_viewers to authenticated;
grant update (is_replying) on app.ticket_viewers to authenticated;

-- current_org_id() is null for a revoked, expired or banned session, so all
-- three policies fail closed together with everything else built on it. The
-- foreign key to the ticket carries the company too, so a row cannot name a
-- ticket of another company even by guessing its id.
create policy ticket_viewers_select on app.ticket_viewers for select to authenticated
  using (organization_id = (select private.current_org_id()));
create policy ticket_viewers_insert on app.ticket_viewers for insert to authenticated
  with check (organization_id = (select private.current_org_id())
    and user_id = (select auth.uid()));
create policy ticket_viewers_update on app.ticket_viewers for update to authenticated
  using (organization_id = (select private.current_org_id())
    and user_id = (select auth.uid()))
  with check (organization_id = (select private.current_org_id())
    and user_id = (select auth.uid()));

-- 2. The clock is the server's --------------------------------------------------
-- Whatever a caller writes into last_seen_at, on insert or update, the row gets
-- the time of the statement. A member can therefore not make themselves look
-- present for longer than they were, and refreshing a row is any update to it.
create function private.stamp_ticket_viewer()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.last_seen_at := now();
  return new;
end $$;

create trigger ticket_viewers_stamp
  before insert or update on app.ticket_viewers
  for each row execute function private.stamp_ticket_viewer();

revoke all on function private.stamp_ticket_viewer() from public;

-- 3. Forgetting -----------------------------------------------------------------
-- The scheduled job calls this once a minute (see 20261216024959_scheduled_work.sql
-- and the job route). Nobody reads a row older than 30 seconds, so a minute
-- keeps the table to the handful of tickets being looked at right now. Running
-- it twice, or at the same time, only deletes what is left. Returns how many
-- rows it removed.
create function private.delete_stale_ticket_viewers()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  removed integer;
begin
  delete from app.ticket_viewers v where v.last_seen_at < now() - interval '1 minute';
  get diagnostics removed = row_count;
  return removed;
end $$;

revoke all on function private.delete_stale_ticket_viewers() from public;
grant execute on function private.delete_stale_ticket_viewers() to app_server;
