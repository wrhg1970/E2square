# Automatizaciones comerciales

## Motor
Evento → condiciones → acciones. Debe soportar habilitar/deshabilitar, prioridad, idempotencia, historial, reintentos y límites para evitar bucles.

## Reglas sugeridas
1. Oportunidad creada: crear tarea de primer contacto si no existe.
2. Propuesta enviada: crear seguimiento configurable.
3. Oportunidad abierta sin próxima actividad: alertar propietario.
4. Oportunidad sin interacción N días: marcar riesgo y notificar gerente según reglas.
5. Tarea vencida: notificar responsable y escalar tras umbral.
6. Cambio a ganada: iniciar checklist de handoff; no generar factura automáticamente.
7. Cambio a perdida: exigir motivo y registrar competidor opcional.
8. Campaña lanzada: crear actividades asignadas según distribución.
9. Respuesta a secuencia: detener mensajes automáticos pendientes.
10. Meta en riesgo: alertar responsable con explicación.
11. Cambio de propietario: notificar anterior/nuevo responsable y registrar auditoría.
12. Renovación/fecha anual: crear tarea anticipada configurable.

## Controles
- Consentimiento y preferencias de contacto.
- Ventanas horarias y zona horaria.
- Límites por canal.
- Aprobación humana para mensajes externos en MVP.
- Simulación/preview antes de activar reglas.

## Automatizaciones por producto y etapa (implementado)
En Administración › Reglas y automatizaciones, el administrador (permiso `admin.structure`) da de alta, edita, apaga o elimina reglas:
- **Disparo:** la oportunidad entra a la etapa elegida (al crearse en ella o al moverla). La etapa define el producto, porque cada producto tiene su pipeline.
- **Acción:** programar una tarea interna (tipo, asunto y vencimiento en días) para el dueño de la oportunidad. Nunca envía mensajes.
- **Idempotencia:** no se crea otra tarea de la misma regla mientras la anterior siga pendiente. Las importaciones históricas no disparan reglas.
- Tabla `stage_automation_rules` con RLS y auditoría (migración 20261225000000).

## Automatizaciones diarias (implementado)
Corren cada mañana (7:00 a. m. de la Ciudad de México, Vercel Cron `/api/cron/automatizaciones`) con la clave de tareas nocturnas (`CRON_SECRET`). Vienen apagadas; se activan en Administración › Reglas y automatizaciones.
- **Oportunidad estancada** (`stalled_opportunity`): oportunidad abierta que lleva más días que el plazo de su etapa (`sla_days`, editable por producto) sin actividad hecha en ese plazo ni tarea futura → seguimiento al dueño y tarea "Revisar oportunidad estancada" al líder de su equipo. No se repite mientras siga pendiente.
- **Tarea vencida que escala** (`overdue_escalation`): tarea pendiente vencida hace más de N días (editable) → tarea al líder del equipo del responsable, una sola vez por tarea. Los avisos al líder no se vuelven a escalar.
- El líder es `teams.leader_id` del equipo del responsable; si no tiene equipo o es su propio líder, no hay aviso al líder.
