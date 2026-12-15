-- Borrar invitaciones: solo quien administra usuarios, y solo en su organización.
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

select public.bootstrap_organization('Org I', 'org-i', 'admin-i@test.dev');
insert into public.invitations (organization_id, email, role_id)
select o.id, e, r.id from public.organizations o join public.roles r on r.organization_id = o.id and r.key = 'sales_rep',
  unnest(array['rep-i@test.dev', 'pendiente-i@test.dev']) e where o.slug = 'org-i';
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'admin-i@test.dev'),
  ('00000000-0000-0000-0000-0000000000d2', 'rep-i@test.dev');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
delete from public.invitations where email = 'pendiente-i@test.dev';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
select is((select count(*)::int from public.invitations where email = 'pendiente-i@test.dev'), 1, 'un vendedor no borra invitaciones');

delete from public.invitations where email = 'pendiente-i@test.dev';
select is((select count(*)::int from public.invitations where email = 'pendiente-i@test.dev'), 0, 'admin borra una invitación pendiente');

reset role;
select is((select count(*)::int from public.audit_log where table_name = 'invitations' and action = 'DELETE'), 1, 'el borrado queda en auditoría');

select * from finish();
rollback;
