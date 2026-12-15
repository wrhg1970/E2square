-- Administración > Usuarios: quien administra usuarios puede borrar invitaciones (pendientes o de quien nunca entró).
-- El trigger de auditoría de invitations ya registra el borrado.
create policy invitations_delete on public.invitations for delete to authenticated
  using (organization_id = public.current_org_id() and public.has_permission('admin.users'));
