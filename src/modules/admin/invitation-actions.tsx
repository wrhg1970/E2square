import { ActionForm } from "@/components/ui/action-form";
import { buttonVariants } from "@/components/ui/button";
import { deleteInvitation, resendInvitation } from "./actions";

// Reenviar y borrar una invitación. Borrar pide un segundo clic (sin JavaScript extra).
export function InvitationActions({ id, email }: { id: string; email: string }) {
  return (
    <div className="flex flex-wrap items-start gap-2">
      <ActionForm action={resendInvitation.bind(null, id)} submitLabel="Reenviar" submitVariant="outline" className="flex flex-col gap-1">{null}</ActionForm>
      <details className="group/del">
        <summary className={`${buttonVariants({ variant: "ghost", size: "sm" })} cursor-pointer list-none text-muted-foreground [&::-webkit-details-marker]:hidden`}>Borrar</summary>
        <ActionForm action={deleteInvitation.bind(null, id)} submitLabel="Sí, borrar" submitVariant="outline" className="mt-2 flex flex-col gap-2 text-sm">
          <span>¿Borrar la invitación de {email}? Su liga dejará de servir.</span>
        </ActionForm>
      </details>
    </div>
  );
}
