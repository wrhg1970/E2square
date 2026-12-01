-- Envíos masivos de correo desde /correos: una plantilla a muchos contactos de instituciones o prospectos,
-- desde el Gmail de quien envía, por lotes y con liga de baja en cada correo.
-- Reglas propuestas (pendientes de confirmar por Will):
--   * Arman y envían quienes tienen email.bulk_send (admin, direcciones y marketing).
--   * La audiencia es solo lo que cada quien ya puede ver (la función corre con los permisos del usuario).
--   * Quien se da de baja no vuelve a recibir envíos masivos de la organización (no se borra desde la app).

insert into public.permissions (key, description) values
  ('email.bulk_send', 'Armar y enviar correos masivos')
on conflict (key) do nothing;

create or replace function public.grant_bulk_email_permissions()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.role_permissions (organization_id, role_id, permission_key)
  select new.organization_id, new.id, 'email.bulk_send'
  where new.key in ('admin', 'general_director', 'sales_director', 'marketing')
  on conflict (role_id, permission_key) do nothing;
  return new;
end $$;
revoke execute on function public.grant_bulk_email_permissions() from public, anon, authenticated;
drop trigger if exists roles_grant_bulk_email on public.roles;
create trigger roles_grant_bulk_email after insert on public.roles
for each row execute function public.grant_bulk_email_permissions();

insert into public.role_permissions (organization_id, role_id, permission_key)
select r.organization_id, r.id, 'email.bulk_send' from public.roles r
where r.key in ('admin', 'general_director', 'sales_director', 'marketing')
on conflict (role_id, permission_key) do nothing;

-- ============ Bajas: correos que no reciben envíos masivos ============
create table if not exists public.email_suppressions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  email text not null check (email = lower(trim(email)) and length(email) between 3 and 320),
  reason text not null default 'unsubscribed' check (reason in ('unsubscribed', 'manual')),
  created_at timestamptz not null default now(),
  unique (organization_id, email)
);
alter table public.email_suppressions enable row level security;
drop policy if exists email_suppressions_select on public.email_suppressions;
drop policy if exists email_suppressions_insert on public.email_suppressions;
create policy email_suppressions_select on public.email_suppressions for select to authenticated
  using (organization_id = public.current_org_id());
create policy email_suppressions_insert on public.email_suppressions for insert to authenticated
  with check (organization_id = public.current_org_id() and public.has_permission('email.bulk_send'));
grant select, insert on public.email_suppressions to authenticated;
drop trigger if exists email_suppressions_audit on public.email_suppressions;
create trigger email_suppressions_audit after insert or update or delete on public.email_suppressions
for each row execute function public.audit_row();

-- ============ Envíos ============
create table if not exists public.bulk_emails (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  template_id uuid references public.email_templates(id) on delete set null,
  audience text not null check (audience in ('contacts', 'leads')),
  filters jsonb not null default '{}',
  subject text not null check (length(trim(subject)) between 1 and 300),
  body text not null check (length(trim(body)) between 1 and 20000),
  status text not null default 'draft' check (status in ('draft', 'sending', 'done', 'cancelled')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (created_by, organization_id) references public.profiles(id, organization_id)
);
create index if not exists bulk_emails_org on public.bulk_emails (organization_id, created_at desc);
drop trigger if exists bulk_emails_set_updated_at on public.bulk_emails;
create trigger bulk_emails_set_updated_at before update on public.bulk_emails
for each row execute function public.set_updated_at();
drop trigger if exists bulk_emails_audit on public.bulk_emails;
create trigger bulk_emails_audit after insert or update or delete on public.bulk_emails
for each row execute function public.audit_row();

create table if not exists public.bulk_email_recipients (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  bulk_email_id uuid not null references public.bulk_emails(id) on delete cascade,
  email text not null,
  name text,
  contact_id uuid references public.contacts(id) on delete set null,
  institution_id uuid references public.institutions(id) on delete set null,
  lead_id uuid references public.leads(id) on delete set null,
  vars jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  error text,
  external_id text,
  claimed_at timestamptz,
  sent_at timestamptz,
  unsubscribed_at timestamptz,
  -- Liga de baja: no adivinable y distinta por destinatario.
  token uuid not null default gen_random_uuid() unique,
  created_at timestamptz not null default now(),
  unique (bulk_email_id, email)
);
create index if not exists bulk_recipients_pending on public.bulk_email_recipients (bulk_email_id, status, created_at);
create index if not exists bulk_recipients_sent on public.bulk_email_recipients (organization_id, sent_at) where status = 'sent';

-- Ve los envíos quien tiene el permiso; solo quien lo creó lo cambia (sale de su Gmail).
alter table public.bulk_emails enable row level security;
drop policy if exists bulk_emails_select on public.bulk_emails;
drop policy if exists bulk_emails_insert on public.bulk_emails;
drop policy if exists bulk_emails_update on public.bulk_emails;
drop policy if exists bulk_emails_delete on public.bulk_emails;
create policy bulk_emails_select on public.bulk_emails for select to authenticated
  using (organization_id = public.current_org_id() and public.has_permission('email.bulk_send'));
create policy bulk_emails_insert on public.bulk_emails for insert to authenticated
  with check (organization_id = public.current_org_id() and public.has_permission('email.bulk_send') and created_by = public.current_profile_id());
create policy bulk_emails_update on public.bulk_emails for update to authenticated
  using (organization_id = public.current_org_id() and public.has_permission('email.bulk_send') and created_by = public.current_profile_id())
  with check (organization_id = public.current_org_id() and created_by = public.current_profile_id());
-- Solo borradores: lo enviado queda como historial.
create policy bulk_emails_delete on public.bulk_emails for delete to authenticated
  using (organization_id = public.current_org_id() and created_by = public.current_profile_id() and status = 'draft');
grant select, insert, update, delete on public.bulk_emails to authenticated;

alter table public.bulk_email_recipients enable row level security;
drop policy if exists bulk_recipients_select on public.bulk_email_recipients;
drop policy if exists bulk_recipients_insert on public.bulk_email_recipients;
drop policy if exists bulk_recipients_update on public.bulk_email_recipients;
drop policy if exists bulk_recipients_delete on public.bulk_email_recipients;
create policy bulk_recipients_select on public.bulk_email_recipients for select to authenticated
  using (exists (select 1 from public.bulk_emails b where b.id = bulk_email_recipients.bulk_email_id));
create policy bulk_recipients_insert on public.bulk_email_recipients for insert to authenticated
  with check (exists (select 1 from public.bulk_emails b where b.id = bulk_email_recipients.bulk_email_id and b.organization_id = bulk_email_recipients.organization_id
                      and b.created_by = public.current_profile_id() and b.status = 'draft'));
create policy bulk_recipients_update on public.bulk_email_recipients for update to authenticated
  using (exists (select 1 from public.bulk_emails b where b.id = bulk_email_recipients.bulk_email_id and b.created_by = public.current_profile_id()))
  with check (exists (select 1 from public.bulk_emails b where b.id = bulk_email_recipients.bulk_email_id and b.organization_id = bulk_email_recipients.organization_id));
create policy bulk_recipients_delete on public.bulk_email_recipients for delete to authenticated
  using (exists (select 1 from public.bulk_emails b where b.id = bulk_email_recipients.bulk_email_id and b.created_by = public.current_profile_id() and b.status = 'draft'));
grant select, insert, update, delete on public.bulk_email_recipients to authenticated;

-- Al editar no cambian dueño, organización ni audiencia.
create or replace function public.bulk_emails_keep_owner()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.created_by := old.created_by;
  new.organization_id := old.organization_id;
  new.audience := old.audience;
  new.filters := old.filters;
  return new;
end $$;
drop trigger if exists bulk_emails_keep_owner on public.bulk_emails;
create trigger bulk_emails_keep_owner before update on public.bulk_emails
for each row execute function public.bulk_emails_keep_owner();

-- Audiencia: corre con los permisos de quien la pide (RLS de instituciones, contactos y prospectos).
-- Un destinatario por correo, sin bajas ni contactos que pidieron no ser contactados.
create or replace function public.bulk_email_audience(
  p_audience text, p_types text[] default '{}', p_status text default null, p_country text default null,
  p_owner uuid default null, p_only_primary boolean default false, p_lead_status text default null, p_product uuid default null)
returns table (email text, name text, contact_id uuid, institution_id uuid, lead_id uuid, vars jsonb)
language sql stable security invoker set search_path = '' as $$
  select distinct on (a.email) a.email, a.name, a.contact_id, a.institution_id, a.lead_id, a.vars from (
    select c.email, trim(c.first_name || ' ' || c.last_name) as name, c.id as contact_id, i.id as institution_id, null::uuid as lead_id,
      jsonb_strip_nulls(jsonb_build_object('nombre_institucion', i.name, 'ciudad', i.city, 'contacto', trim(c.first_name || ' ' || c.last_name),
        'nombre_contacto', c.first_name, 'cargo_contacto', ic.job_title)) as vars,
      ic.is_primary as rank
    from public.institution_contacts ic
    join public.contacts c on c.id = ic.contact_id
    join public.institutions i on i.id = ic.institution_id
    where p_audience = 'contacts'
      and c.email is not null and c.status = 'active' and c.consent_status <> 'revoked'
      and (nullif(p_status, '') is null and i.status <> 'inactive' or i.status = p_status)
      and (coalesce(cardinality(p_types), 0) = 0 or i.institution_type = any (p_types))
      and (nullif(trim(p_country), '') is null or i.country_code = upper(trim(p_country)))
      and (p_owner is null or i.owner_id = p_owner)
      and (not p_only_primary or ic.is_primary)
    union all
    select l.email, l.full_name, null, null, l.id,
      jsonb_strip_nulls(jsonb_build_object('contacto', l.full_name, 'nombre_contacto', split_part(trim(l.full_name), ' ', 1), 'ciudad', l.city)),
      true
    from public.leads l
    where p_audience = 'leads'
      and l.email is not null
      -- Archivados fuera; así funciona exista o no la columna archived_at.
      and to_jsonb(l) ->> 'archived_at' is null
      and (nullif(p_lead_status, '') is null and l.status <> 'discarded' or l.status = p_lead_status)
      and (p_product is null or l.product_id = p_product)
  ) a
  where not exists (select 1 from public.email_suppressions s where s.organization_id = public.current_org_id() and s.email = a.email)
  order by a.email, a.rank desc
$$;
revoke execute on function public.bulk_email_audience(text, text[], text, text, uuid, boolean, text, uuid) from public, anon;
grant execute on function public.bulk_email_audience(text, text[], text, text, uuid, boolean, text, uuid) to authenticated;

-- Aparta el siguiente lote para enviar; skip locked evita que dos pestañas manden el mismo correo.
create or replace function public.claim_bulk_recipients(p_bulk uuid, p_limit integer)
returns setof public.bulk_email_recipients
language sql security invoker set search_path = '' as $$
  update public.bulk_email_recipients r set status = 'sending', claimed_at = now()
  where r.id in (
    select x.id from public.bulk_email_recipients x
    where x.bulk_email_id = p_bulk and x.status = 'pending'
    order by x.created_at, x.id limit least(greatest(p_limit, 0), 50)
    for update skip locked)
  returning r.*
$$;
revoke execute on function public.claim_bulk_recipients(uuid, integer) from public, anon;
grant execute on function public.claim_bulk_recipients(uuid, integer) to authenticated;

-- Baja desde la liga del correo (sin sesión): el token identifica al destinatario.
create or replace function public.email_unsubscribe(p_token uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select organization_id, email into r from public.bulk_email_recipients where token = p_token;
  if r.email is null then return false; end if;
  insert into public.email_suppressions (organization_id, email, reason) values (r.organization_id, r.email, 'unsubscribed')
  on conflict (organization_id, email) do nothing;
  update public.bulk_email_recipients set unsubscribed_at = coalesce(unsubscribed_at, now()) where token = p_token;
  update public.contacts set consent_status = 'revoked' where organization_id = r.organization_id and email = r.email;
  return true;
end $$;
revoke execute on function public.email_unsubscribe(uuid) from public;
grant execute on function public.email_unsubscribe(uuid) to anon, authenticated;

-- Cifras por envío para las listas (con los permisos de quien consulta).
create or replace view public.bulk_email_stats with (security_invoker = true) as
select bulk_email_id,
  count(*)::int as total,
  count(*) filter (where status = 'sent')::int as sent,
  count(*) filter (where status = 'failed')::int as failed,
  count(*) filter (where status in ('pending', 'sending'))::int as pending,
  count(*) filter (where status = 'skipped')::int as skipped,
  count(unsubscribed_at)::int as unsubscribed
from public.bulk_email_recipients group by bulk_email_id;
grant select on public.bulk_email_stats to authenticated;
