-- Who may do what, read from the catalogs: roles, schema and table grants,
-- function EXECUTE rights and RLS flags. No data is needed.
begin;
select plan(42);

-- app_server: the role the Next.js server logs in as ---------------------------
select is((select rolcanlogin from pg_roles where rolname = 'app_server'), true,
  'app_server can log in');
select is((select rolinherit from pg_roles where rolname = 'app_server'), false,
  'app_server is NOINHERIT');
select is((select rolbypassrls from pg_roles where rolname = 'app_server'), false,
  'app_server does not bypass RLS');
select is((select rolsuper from pg_roles where rolname = 'app_server'), false,
  'app_server is not a superuser');
select is(pg_has_role('app_server', 'authenticated', 'SET'), true,
  'app_server may switch to authenticated (SET ROLE)');
select is(pg_has_role('app_server', 'authenticated', 'USAGE'), false,
  'app_server does not inherit authenticated''s privileges');

-- Without a role switch app_server can touch nothing ---------------------------
select is(has_schema_privilege('app_server', 'app', 'USAGE'), false,
  'app_server has no USAGE on schema app');
select is(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'app' and c.relkind = 'r'
     and (has_table_privilege('app_server', c.oid, 'select')
       or has_table_privilege('app_server', c.oid, 'insert')
       or has_table_privilege('app_server', c.oid, 'update')
       or has_table_privilege('app_server', c.oid, 'delete'))),
  0::bigint, 'app_server has no table privileges in schema app');
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and has_function_privilege('app_server', p.oid, 'execute')),
  array['attach_first_message_files', 'claim_due_emails', 'claim_unused_attachments', 'create_notification', 'delete_attachments', 'delete_stale_ticket_viewers', 'discard_customer_attachment', 'get_customer_attachment', 'get_frame_origins', 'get_public_workspace', 'get_ticket_thread', 'get_unusable_link', 'mark_email_failed', 'mark_email_sent', 'notify_missed_targets', 'post_customer_reply', 'renew_ticket_link', 'reserve_customer_attachment', 'submit_ticket'],
  'the only private functions app_server can run are create_notification, the three that hand out and settle mail, the one that announces missed targets, the one that forgets stale ticket viewers, the one that says which sites may frame a form, the six that take in, show and answer a ticket and give a customer a new link, the four that let a customer reserve, give up, attach and download files, and the two that remove uploads nobody will send');

-- Tables ----------------------------------------------------------------------
select is(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'app' and c.relkind = 'r' and not c.relrowsecurity),
  0::bigint, 'RLS is enabled on every table in schema app');
select is(
  (select array_agg(c.relname::text order by c.relname) from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'app' and c.relkind = 'r'),
  array['attachments', 'deleted_emails', 'invitations', 'memberships', 'messages', 'notifications', 'organizations', 'outbound_emails', 'profiles', 'response_targets', 'session_devices', 'ticket_links', 'ticket_viewers', 'tickets', 'workspace_creations'],
  'schema app holds exactly the expected tables (new tables need grants and policies on purpose)');
select is(has_schema_privilege('anon', 'app', 'USAGE'), false,
  'anon has no USAGE on schema app');
select is(has_schema_privilege('anon', 'private', 'USAGE'), false,
  'anon has no USAGE on schema private');
select is(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'app' and c.relkind = 'r'
     and (has_table_privilege('anon', c.oid, 'select')
       or has_table_privilege('service_role', c.oid, 'select'))),
  0::bigint, 'anon and service_role have no table privileges in schema app');
select is(has_table_privilege('authenticated', 'app.session_devices', 'select'), false,
  'authenticated cannot read session_devices directly');
select is(has_table_privilege('authenticated', 'app.profiles', 'insert'), false,
  'authenticated cannot insert profiles');
select is(has_table_privilege('authenticated', 'app.profiles', 'delete'), false,
  'authenticated cannot delete profiles');
select is(has_table_privilege('authenticated', 'app.notifications', 'insert'), false,
  'authenticated cannot insert notifications');
select is(
  (select count(*) from unnest(array['app.organizations', 'app.memberships', 'app.invitations', 'app.messages', 'app.ticket_links', 'app.attachments']) t
   cross join unnest(array['insert', 'update', 'delete']) p
   where has_table_privilege('authenticated', t, p)),
  0::bigint, 'authenticated holds no table-wide write on organizations, memberships, invitations, messages, ticket links or attachments');
select is(
  (select count(*) from unnest(array['insert', 'delete']) p
   where has_table_privilege('authenticated', 'app.tickets', p)),
  0::bigint, 'authenticated can neither create nor delete tickets');
select is(
  (select count(*) from unnest(array['app.organizations', 'app.memberships', 'app.invitations', 'app.tickets', 'app.messages', 'app.ticket_links', 'app.attachments']) t
   where has_table_privilege('anon', t, 'select') or has_table_privilege('service_role', t, 'select')),
  0::bigint, 'anon and service_role cannot read organizations, memberships, invitations, tickets, messages, ticket links or attachments');
select is(
  (select count(*) from unnest(array['select', 'insert', 'update', 'delete']) p
   where has_table_privilege('authenticated', 'app.outbound_emails', p)
      or has_table_privilege('anon', 'app.outbound_emails', p)),
  0::bigint, 'authenticated and anon have no privileges on the mail outbox');
select is(
  (select count(*) from unnest(array['claim_due_emails(integer)', 'mark_email_sent(uuid)', 'mark_email_failed(uuid, text)']) f
   where has_function_privilege('authenticated', 'private.' || f, 'execute')
      or has_function_privilege('anon', 'private.' || f, 'execute')),
  0::bigint, 'only app_server can hand out and settle mail');
select is((select count(*) from pg_policy where polrelid = 'app.outbound_emails'::regclass),
  0::bigint, 'the mail outbox has no policy: functions only');

-- Column grants: a user can never write their own email or ban fields ----------
select is(
  (select array_agg(a.attname::text order by a.attname)
   from pg_attribute a
   where a.attrelid = 'app.profiles'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('authenticated', 'app.profiles', a.attname, 'update')),
  array['avatar_path', 'avatar_url', 'name', 'updated_at'],
  'authenticated can update only name, avatar_path, avatar_url and updated_at on profiles');
select is(
  (select array_agg(a.attname::text order by a.attname)
   from pg_attribute a
   where a.attrelid = 'app.notifications'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('authenticated', 'app.notifications', a.attname, 'update')),
  array['status'],
  'authenticated can update only status on notifications');

select is(
  (select array_agg(a.attname::text order by a.attname)
   from pg_attribute a
   where a.attrelid = 'app.tickets'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('authenticated', 'app.tickets', a.attname, 'update')),
  array['assignee_id', 'priority', 'status'],
  'authenticated can update only status, priority and assignee_id on tickets');

select is(
  (select array_agg(a.attname::text order by a.attname)
   from pg_attribute a
   where a.attrelid = 'app.response_targets'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('authenticated', 'app.response_targets', a.attname, 'update')),
  array['first_response_minutes', 'resolution_minutes'],
  'authenticated can update only the two minute columns of response_targets');

select is(
  (select array_agg(a.attname::text order by a.attname)
   from pg_attribute a
   where a.attrelid = 'app.organizations'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('authenticated', 'app.organizations', a.attname, 'update')),
  array['allowed_origins'],
  'authenticated can update only allowed_origins on organizations');

select is(
  (select array_agg(a.attname::text order by a.attname)
   from pg_attribute a
   where a.attrelid = 'app.ticket_viewers'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('authenticated', 'app.ticket_viewers', a.attname, 'update')),
  array['is_replying'],
  'authenticated can update only is_replying on ticket_viewers');

-- Functions in `private` -----------------------------------------------------
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
   where n.nspname = 'private' and acl.grantee = 0 and acl.privilege_type = 'EXECUTE'),
  0::bigint, 'no function in schema private is executable by PUBLIC');
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and has_function_privilege('anon', p.oid, 'execute')),
  0::bigint, 'anon can execute nothing in schema private');
select is(has_function_privilege('authenticated', 'private.create_notification(uuid, text, text, jsonb)', 'execute'), false,
  'authenticated cannot call create_notification');
select is(has_function_privilege('authenticated', 'private.handle_new_user()', 'execute'), false,
  'authenticated cannot call the sign-up trigger function');
select is(has_function_privilege('authenticated', 'private.handle_user_updated()', 'execute'), false,
  'authenticated cannot call the user-update trigger function');
select is(has_function_privilege('authenticated', 'private.session_max_age()', 'execute'), false,
  'authenticated cannot call session_max_age directly');
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and p.prosecdef and not coalesce(p.proconfig, '{}') @> array['search_path=""'] and p.prokind = 'f'),
  0::bigint, 'every SECURITY DEFINER function in private pins an empty search_path');
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and p.proowner <> 'postgres'::regrole),
  0::bigint, 'functions in private are owned by postgres, not by a broader role');

-- There is no site-wide administrator --------------------------------------------
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private'
     and (p.proname = 'is_admin' or p.proname = 'assert_admin_target' or p.proname like 'admin\_%')),
  0::bigint, 'no admin functions exist in schema private');
select is(
  (select count(*) from pg_attribute a
   where a.attrelid = 'app.profiles'::regclass and a.attnum > 0 and not a.attisdropped
     and a.attname in ('role', 'ban_reason')),
  0::bigint, 'profiles carry neither a role nor a ban reason');

-- Storage ---------------------------------------------------------------------
select is((select public from storage.buckets where id = 'avatars'), false,
  'the avatars bucket is private');
select is((select public from storage.buckets where id = 'ticket-files'), false,
  'the ticket-files bucket is private');

select * from finish();
rollback;
