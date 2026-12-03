-- Automatizaciones diarias (sugeridas a Will el 2026-11-30, aprobadas con plazos editables):
--   * stalled_opportunity: oportunidad abierta que rebasó los días de su etapa (sla_days, editable por producto)
--     sin actividad reciente ni tarea futura -> tarea de seguimiento al dueño y aviso (tarea) al líder de su equipo.
--   * overdue_escalation: tarea pendiente vencida hace más de N días (automation_rules.days) -> tarea al líder del responsable.
-- Corren una vez al día desde Vercel Cron con la misma clave de tareas que Gmail nocturno. Vienen apagadas.

alter table public.automation_rules drop constraint automation_rules_key_check;
alter table public.automation_rules add constraint automation_rules_key_check
  check (key in ('first_contact', 'won_handoff', 'owner_change', 'stalled_opportunity', 'overdue_escalation'));

-- Líderes de los equipos a los que pertenece una persona (sin contarla a ella misma).
create or replace function public.team_leaders_of(p_profile uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select distinct t.leader_id from public.team_members m join public.teams t on t.id = m.team_id
  where m.profile_id = p_profile and t.leader_id is not null and t.leader_id <> p_profile
$$;
revoke execute on function public.team_leaders_of(uuid) from public, anon, authenticated;

create or replace function public.run_daily_automations(p_org uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  stalled public.automation_rules;
  overdue public.automation_rules;
  n_stalled int := 0;
  n_managers int := 0;
  n_escalated int := 0;
begin
  select * into stalled from public.automation_rules where organization_id = p_org and key = 'stalled_opportunity' and enabled;
  select * into overdue from public.automation_rules where organization_id = p_org and key = 'overdue_escalation' and enabled;

  if stalled.id is not null then
    drop table if exists _stalled;
    create temp table _stalled on commit drop as
    select o.id, o.name, o.owner_id, o.institution_id, coalesce(nullif(trim(pr.full_name), ''), pr.email) as owner_name
    from public.opportunities o
    join public.pipeline_stages s on s.id = o.stage_id
    join public.profiles pr on pr.id = o.owner_id and pr.status = 'active'
    where o.organization_id = p_org and o.status = 'open' and s.sla_days is not null
      and o.stage_entered_at < now() - make_interval(days => s.sla_days)
      and coalesce(o.last_activity_at, o.stage_entered_at) < now() - make_interval(days => s.sla_days)
      and not exists (select 1 from public.activities a where a.opportunity_id = o.id and a.status = 'pending' and a.due_at >= now());

    -- Idempotente: una tarea pendiente por oportunidad y persona.
    insert into public.activities (organization_id, activity_type, subject, institution_id, opportunity_id, owner_id, due_at, timezone, automation_key)
    select p_org, 'follow_up', left('Oportunidad estancada: ' || x.name, 200), x.institution_id, x.id, x.owner_id,
           now() + make_interval(days => stalled.days), p.timezone, 'stalled_opportunity'
    from _stalled x join public.profiles p on p.id = x.owner_id
    where not exists (select 1 from public.activities a where a.opportunity_id = x.id and a.automation_key = 'stalled_opportunity'
                      and a.owner_id = x.owner_id and a.status = 'pending');
    get diagnostics n_stalled = row_count;

    insert into public.activities (organization_id, activity_type, subject, institution_id, opportunity_id, owner_id, due_at, timezone, automation_key)
    select p_org, 'internal_task', left('Revisar oportunidad estancada de ' || x.owner_name || ': ' || x.name, 200), x.institution_id, x.id, l.id,
           now() + make_interval(days => stalled.days), l.timezone, 'stalled_manager'
    from _stalled x
    join public.profiles l on l.id in (select public.team_leaders_of(x.owner_id)) and l.status = 'active'
    where not exists (select 1 from public.activities a where a.opportunity_id = x.id and a.automation_key = 'stalled_manager'
                      and a.owner_id = l.id and a.status = 'pending');
    get diagnostics n_managers = row_count;
  end if;

  if overdue.id is not null then
    -- Una sola vez por tarea vencida; los avisos al líder no se vuelven a escalar.
    insert into public.activities (organization_id, activity_type, subject, institution_id, contact_id, opportunity_id, owner_id, due_at, timezone, automation_key)
    select p_org, 'internal_task', left('Tarea vencida de ' || coalesce(nullif(trim(r.full_name), ''), r.email) || ': ' || a.subject, 200),
           a.institution_id, a.contact_id, a.opportunity_id, l.id, now(), l.timezone, 'escalation:' || a.id
    from public.activities a
    join public.profiles r on r.id = a.owner_id
    join public.profiles l on l.id in (select public.team_leaders_of(a.owner_id)) and l.status = 'active'
    where a.organization_id = p_org and a.status = 'pending'
      and a.due_at < now() - make_interval(days => overdue.days)
      and (a.automation_key is null or (a.automation_key not like 'escalation:%' and a.automation_key <> 'stalled_manager'))
      and not exists (select 1 from public.activities e where e.automation_key = 'escalation:' || a.id and e.owner_id = l.id);
    get diagnostics n_escalated = row_count;
  end if;

  return jsonb_build_object('stalled', n_stalled, 'managers', n_managers, 'escalated', n_escalated);
end $$;
revoke execute on function public.run_daily_automations(uuid) from public, anon, authenticated;

create index activities_automation_key on public.activities (automation_key) where automation_key is not null;

-- Punto de entrada de Vercel Cron: valida la clave de tareas y corre las reglas de su organización.
create or replace function public.cron_run_automations(p_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare org uuid;
begin
  select k.organization_id into org from public.cron_keys k
  where length(coalesce(p_key, '')) >= 32 and k.key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex');
  if org is null then
    raise exception 'Clave de tareas no válida.' using errcode = 'EB001';
  end if;
  return public.run_daily_automations(org);
end $$;
revoke execute on function public.cron_run_automations(text) from public;
grant execute on function public.cron_run_automations(text) to anon, authenticated;
