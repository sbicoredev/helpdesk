-- Response targets and the clocks every ticket runs on them. A company promises
-- a first reply and a resolution time for each priority; a ticket copies the
-- numbers for its priority and keeps its own due times, so changing the
-- company's targets later never rewrites tickets that already exist. All of it
-- is maintained by triggers: whatever route files, answers or reopens a ticket
-- gets the same clocks. See docs/architecture/database-security.md.

-- 1. Targets of a new company -------------------------------------------------
create function private.default_response_targets()
returns table (priority text, first_response_minutes integer, resolution_minutes integer)
language sql immutable set search_path = '' as $$
  values ('urgent', 60, 480), ('high', 240, 1440), ('normal', 480, 4320), ('low', 1440, 10080)
$$;

-- Every company has all four rows from the moment it exists, so a ticket always
-- finds its targets. A trigger rather than create_workspace covers companies
-- that are inserted any other way.
create function private.add_default_response_targets()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into app.response_targets (organization_id, priority, first_response_minutes, resolution_minutes)
  select new.id, d.priority, d.first_response_minutes, d.resolution_minutes
  from private.default_response_targets() d;
  return null;
end $$;

create trigger organizations_add_response_targets
  after insert on app.organizations
  for each row execute function private.add_default_response_targets();

-- 2. The clocks of a ticket ---------------------------------------------------
-- Runs when a ticket is filed and whenever its status or priority is written,
-- and does everything in one place so that changing both at once cannot leave
-- the due times behind:
--
--   1. The pause. The resolution clock runs only while the ticket is open.
--      Leaving open records when; coming back adds the time spent away to
--      paused_seconds. Moving between the two other statuses changes nothing,
--      which is why a resolved ticket is paused as well.
--   2. The snapshot. On insert and when the priority changes, the targets of
--      the ticket's company for that priority are copied onto the ticket.
--   3. The due times, always from the creation time, so they depend on nothing
--      but the snapshot and the time already spent waiting.
create function private.set_ticket_targets()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  picked record;
begin
  if tg_op = 'INSERT' then
    -- A ticket that is filed already waiting or resolved has not been running.
    if new.status <> 'open' then
      new.paused_since := new.created_at;
    end if;
    if new.status = 'resolved' then
      new.resolved_at := new.created_at;
    end if;
  elsif new.status is distinct from old.status then
    if old.status = 'open' then
      new.paused_since := now();
    elsif new.status = 'open' then
      new.paused_seconds := old.paused_seconds
        + greatest(0, round(extract(epoch from now() - old.paused_since)))::integer;
      new.paused_since := null;
    end if;
    new.resolved_at := case when new.status = 'resolved' then now() end;
  end if;

  -- A priority that does not exist finds no row and keeps the old numbers, so
  -- that the table's own check refuses it with its usual message.
  if tg_op = 'INSERT' or new.priority is distinct from old.priority then
    select r.first_response_minutes * 60 as first_seconds, r.resolution_minutes * 60 as resolution_seconds
    into picked
    from app.response_targets r
    where r.organization_id = new.organization_id and r.priority = new.priority;
    if found then
      new.first_response_target_seconds := picked.first_seconds;
      new.resolution_target_seconds := picked.resolution_seconds;
    end if;
  end if;

  new.first_response_due_at := new.created_at
    + make_interval(secs => new.first_response_target_seconds);
  new.resolution_due_at := new.created_at
    + make_interval(secs => new.resolution_target_seconds + new.paused_seconds);
  return new;
end $$;

create trigger tickets_set_targets
  before insert or update of status, priority on app.tickets
  for each row execute function private.set_ticket_targets();

-- 3. The first reply ----------------------------------------------------------
-- The first public message by staff answers the ticket. A private note is not
-- an answer and neither is anything the customer writes. The time is the
-- message's own, so it agrees with the conversation.
create function private.record_first_response()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update app.tickets t
  set first_responded_at = new.created_at
  where t.id = new.ticket_id and t.first_responded_at is null;
  return null;
end $$;

create trigger messages_record_first_response
  after insert on app.messages
  for each row when (new.author_type = 'agent' and not new.is_internal)
  execute function private.record_first_response();

-- 4. Companies and tickets that already exist ---------------------------------
-- The columns were added without NOT NULL (see the previous migration). Old
-- companies get the default targets, and each old ticket gets the clocks it
-- would have had: the targets of its priority counted from when it was filed,
-- waiting since its last activity if it is not open, and answered at its first
-- public reply. Time spent waiting before this migration is not known, so
-- paused_seconds stays 0.
insert into app.response_targets (organization_id, priority, first_response_minutes, resolution_minutes)
select o.id, d.priority, d.first_response_minutes, d.resolution_minutes
from app.organizations o
cross join private.default_response_targets() d
on conflict do nothing;

update app.tickets t
set first_response_target_seconds = r.first_response_minutes * 60,
    resolution_target_seconds = r.resolution_minutes * 60,
    first_response_due_at = t.created_at + make_interval(mins => r.first_response_minutes),
    resolution_due_at = t.created_at + make_interval(mins => r.resolution_minutes),
    paused_since = case when t.status <> 'open' then t.updated_at end,
    resolved_at = case when t.status = 'resolved' then t.updated_at end,
    first_responded_at = (
      select min(m.created_at) from app.messages m
      where m.ticket_id = t.id and m.author_type = 'agent' and not m.is_internal
    )
from app.response_targets r
where r.organization_id = t.organization_id and r.priority = t.priority;

alter table app.tickets
  alter column first_response_target_seconds set not null,
  alter column resolution_target_seconds set not null,
  alter column first_response_due_at set not null,
  alter column resolution_due_at set not null,
  add constraint tickets_pause_matches_status
    check ((status = 'open') = (paused_since is null));

-- 5. Who may see the targets ----------------------------------------------------
-- Members read their own company's targets. Rows are added by the trigger above
-- and never deleted by anyone. Editing the numbers is granted separately.
revoke all on function private.default_response_targets() from public;
revoke all on function private.add_default_response_targets() from public;
revoke all on function private.set_ticket_targets() from public;
revoke all on function private.record_first_response() from public;

alter table app.response_targets enable row level security;

grant select on app.response_targets to authenticated;

-- current_org_id() is null for a revoked, expired or banned session, so the
-- policy fails closed together with everything else built on it.
create policy response_targets_select on app.response_targets for select to authenticated
  using (organization_id = (select private.current_org_id()));
