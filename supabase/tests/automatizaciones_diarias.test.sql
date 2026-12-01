-- Pruebas de automatizaciones diarias: oportunidad estancada y tarea vencida que escala.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

select public.bootstrap_organization('Org A', 'org-a', 'admin-a@test.dev');
insert into public.invitations (organization_id, email, role_id)
select o.id, x.email, r.id from public.organizations o
join (values ('rep1@test.dev'), ('lider@test.dev')) x(email) on true
join public.roles r on r.organization_id = o.id and r.key = 'sales_rep' where o.slug = 'org-a';
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin-a@test.dev'),
  ('00000000-0000-0000-0000-000000000001', 'rep1@test.dev'),
  ('00000000-0000-0000-0000-000000000002', 'lider@test.dev');

create temp table ids as
select o.id as org, p.default_pipeline_id as pipeline,
  (select id from public.pipeline_stages where pipeline_id = p.default_pipeline_id and name = 'Lead') as lead,
  (select id from public.profiles where email = 'rep1@test.dev') as rep1,
  (select id from public.profiles where email = 'lider@test.dev') as lider
from public.products p join public.organizations o on o.id = p.organization_id where o.slug = 'org-a' and p.code = 'TOEFL';

insert into public.teams (organization_id, name, leader_id) select org, 'Ventas Norte', lider from ids;
insert into public.team_members (team_id, profile_id, organization_id) select t.id, ids.rep1, ids.org from public.teams t, ids;

insert into public.institutions (organization_id, name, institution_type, country_code, owner_id, created_by)
select org, 'Colegio Sol', 'school', 'MX', rep1, rep1 from ids;
create temp table opp as
with x as (
  insert into public.opportunities (organization_id, institution_id, pipeline_id, stage_id, name, owner_id, currency_code, probability, created_by, expected_close_date)
  select org, (select id from public.institutions where name = 'Colegio Sol'), pipeline, lead, 'Sol TOEFL', rep1, 'MXN', 0, rep1, '2027-01-31' from ids
  returning id)
select id from x;
-- Lead tiene 3 días de plazo: la ponemos 5 días en la etapa.
update public.opportunities set stage_entered_at = now() - interval '5 days' where id = (select id from opp);
insert into public.activities (organization_id, activity_type, subject, institution_id, owner_id, due_at)
select org, 'call', 'Llamar a la directora', (select id from public.institutions where name = 'Colegio Sol'), rep1, now() - interval '3 days' from ids;

select is(public.run_daily_automations((select org from ids)), '{"stalled": 0, "managers": 0, "escalated": 0}'::jsonb, 'apagadas no hacen nada');

insert into public.automation_rules (organization_id, key, enabled, days) select org, 'stalled_opportunity', true, 1 from ids;
insert into public.automation_rules (organization_id, key, enabled, days) select org, 'overdue_escalation', true, 2 from ids;
select is(public.run_daily_automations((select org from ids)), '{"stalled": 1, "managers": 1, "escalated": 1}'::jsonb, 'encendidas: seguimiento, aviso al líder y escalamiento');

select is((select (a.activity_type, a.owner_id = ids.rep1)::text from public.activities a, ids where a.automation_key = 'stalled_opportunity'),
  '(follow_up,t)', 'el dueño recibe el seguimiento de la oportunidad estancada');
select ok((select subject = 'Revisar oportunidad estancada de rep1@test.dev: Sol TOEFL' and owner_id = (select lider from ids)
           from public.activities where automation_key = 'stalled_manager'), 'el líder del equipo recibe el aviso');
select ok((select subject = 'Tarea vencida de rep1@test.dev: Llamar a la directora' and owner_id = (select lider from ids)
           from public.activities where automation_key like 'escalation:%'), 'la tarea vencida se escala al líder');

select is(public.run_daily_automations((select org from ids)), '{"stalled": 0, "managers": 0, "escalated": 0}'::jsonb, 'correr otra vez no duplica');

-- Plazo editable: con 5 días de tolerancia una tarea vencida hace 3 no escala.
update public.automation_rules set days = 5 where key = 'overdue_escalation';
insert into public.activities (organization_id, activity_type, subject, owner_id, due_at)
select org, 'call', 'Otra llamada', rep1, now() - interval '3 days' from ids;
select is((public.run_daily_automations((select org from ids)) ->> 'escalated')::int, 0, 'respeta el plazo configurado de escalamiento');

-- Plazo de la etapa editable: con 10 días en Lead, una oportunidad con 5 días no está estancada.
update public.pipeline_stages set sla_days = 10 where id = (select lead from ids);
update public.organizations set require_next_activity = false;
update public.activities set status = 'cancelled' where automation_key in ('stalled_opportunity', 'stalled_manager');
select is((public.run_daily_automations((select org from ids)) ->> 'stalled')::int, 0, 'respeta los días de la etapa');

select throws_ok($$ select public.cron_run_automations('x') $$, 'EB001', null, 'la tarea programada exige la clave');
select ok(not has_function_privilege('authenticated', 'public.run_daily_automations(uuid)', 'execute'), 'un usuario no puede correrlas directo');

select * from finish();
rollback;
