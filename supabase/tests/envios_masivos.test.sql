-- Envíos masivos: quién arma, audiencia sin bajas ni duplicados, lote sin repetir y baja desde la liga.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

select public.bootstrap_organization('Org A', 'org-a', 'admin-a@test.dev');
select public.bootstrap_organization('Org B', 'org-b', 'admin-b@test.dev');
insert into public.invitations (organization_id, email, role_id)
select o.id, 'rep1@test.dev', r.id from public.organizations o
join public.roles r on r.organization_id = o.id and r.key = 'sales_rep' where o.slug = 'org-a';
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin-a@test.dev'),
  ('00000000-0000-0000-0000-00000000000b', 'admin-b@test.dev'),
  ('00000000-0000-0000-0000-000000000001', 'rep1@test.dev');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
insert into public.institutions (id, organization_id, name, institution_type, country_code, status, created_by) values
  ('10000000-0000-0000-0000-000000000001', public.current_org_id(), 'Colegio Uno', 'school', 'MX', 'prospect', public.current_profile_id()),
  ('10000000-0000-0000-0000-000000000002', public.current_org_id(), 'Uni Dos', 'university', 'MX', 'inactive', public.current_profile_id());
insert into public.contacts (id, organization_id, first_name, last_name, email, consent_status, created_by) values
  ('20000000-0000-0000-0000-000000000001', public.current_org_id(), 'Ana', 'Pérez', 'ana@uno.mx', 'unknown', public.current_profile_id()),
  ('20000000-0000-0000-0000-000000000002', public.current_org_id(), 'Beto', 'Ruiz', 'beto@uno.mx', 'revoked', public.current_profile_id()),
  ('20000000-0000-0000-0000-000000000003', public.current_org_id(), 'Caro', 'Díaz', 'caro@dos.mx', 'unknown', public.current_profile_id()),
  ('20000000-0000-0000-0000-000000000004', public.current_org_id(), 'Sin', 'Correo', null, 'unknown', public.current_profile_id());
insert into public.institution_contacts (organization_id, institution_id, contact_id, job_title, is_primary) values
  (public.current_org_id(), '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Directora', true),
  (public.current_org_id(), '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', null, false),
  (public.current_org_id(), '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000004', null, false),
  (public.current_org_id(), '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003', null, true);
insert into public.leads (organization_id, full_name, email, city, status, created_by) values
  (public.current_org_id(), 'Luis Gómez Soto', 'luis@familia.mx', 'Puebla', 'new', public.current_profile_id()),
  (public.current_org_id(), 'Descartada', 'no@familia.mx', null, 'discarded', public.current_profile_id());

select is((select string_agg(email || ':' || (vars->>'cargo_contacto'), ',') from public.bulk_email_audience('contacts')),
  'ana@uno.mx:Directora', 'contactos: sin inactivas, sin quien pidió no ser contactado y sin correo vacío');
select is((select count(*)::int from public.bulk_email_audience('contacts', p_status => 'inactive')), 1, 'el filtro de estatus incluye inactivas si se pide');
select is((select vars->>'nombre_contacto' from public.bulk_email_audience('leads')), 'Luis', 'prospectos: sin descartados y con el nombre de pila');

insert into public.bulk_emails (id, organization_id, audience, subject, body, created_by)
values ('30000000-0000-0000-0000-000000000001', public.current_org_id(), 'contacts', 'Hola {{contacto}}', 'Texto', public.current_profile_id());
insert into public.bulk_email_recipients (organization_id, bulk_email_id, email, name, contact_id, institution_id, vars)
select public.current_org_id(), '30000000-0000-0000-0000-000000000001'::uuid, email, name, contact_id, institution_id, vars from public.bulk_email_audience('contacts', p_status => 'inactive')
union all select public.current_org_id(), '30000000-0000-0000-0000-000000000001'::uuid, 'luis@familia.mx', 'Luis', null, null, '{}'::jsonb;
select is((select count(*)::int from public.claim_bulk_recipients('30000000-0000-0000-0000-000000000001', 1)), 1, 'aparta el lote pedido');
select is((select count(*)::int from public.claim_bulk_recipients('30000000-0000-0000-0000-000000000001', 5)), 1, 'no vuelve a apartar lo ya apartado');
select is((select count(*)::int from public.bulk_email_recipients where status = 'sending' and claimed_at is not null), 2, 'lo apartado queda marcado con hora');
select throws_ok($$ insert into public.bulk_email_recipients (organization_id, bulk_email_id, email) values (public.current_org_id(), '30000000-0000-0000-0000-000000000001', 'luis@familia.mx') $$,
  '23505', null, 'un correo no se repite en el mismo envío');

-- Baja desde la liga, sin sesión.
select set_config('test.token', (select token::text from public.bulk_email_recipients where email = 'caro@dos.mx'), true);
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select ok(public.email_unsubscribe(current_setting('test.token')::uuid), 'la liga da de baja sin iniciar sesión');
select ok(not public.email_unsubscribe(gen_random_uuid()), 'una liga inventada no hace nada');
select throws_ok($$ select * from public.bulk_email_recipients $$, '42501', null, 'sin sesión no se leen destinatarios');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select is((select consent_status from public.contacts where email = 'caro@dos.mx'), 'revoked', 'el contacto queda como no contactar');
select is((select count(*)::int from public.bulk_email_audience('leads')), 1, 'las bajas no afectan a otros correos');
select is((select count(*)::int from public.bulk_email_audience('contacts', p_status => 'inactive')), 0, 'quien se dio de baja ya no entra en otro envío');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select throws_ok($$ insert into public.bulk_emails (organization_id, audience, subject, body, created_by)
  values (public.current_org_id(), 'leads', 'Hola', 'Texto', public.current_profile_id()) $$, '42501', null, 'un vendedor no arma envíos masivos');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', true);
select is((select count(*)::int from public.bulk_emails) + (select count(*)::int from public.email_suppressions), 0, 'otra organización no ve envíos ni bajas');

select * from finish();
rollback;
