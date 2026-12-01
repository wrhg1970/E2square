"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// Destino del correo de invitación de Supabase: la sesión llega en el #fragmento (flujo implícito),
// que el servidor no ve. La guardamos y mandamos a la persona a crear su contraseña.
export default function InvitationLanding() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const access_token = hash.get("access_token");
    const refresh_token = hash.get("refresh_token");
    const result = access_token && refresh_token
      ? createClient().auth.setSession({ access_token, refresh_token })
      : Promise.resolve({ error: true });
    result.then(({ error }) => (error ? setFailed(true) : router.replace("/restablecer")));
  }, [router]);

  return (
    <main className="on-band flex flex-1 items-center justify-center bg-band p-6">
      <div className="on-light w-full max-w-sm space-y-3 rounded-2xl bg-background p-6 shadow-xl shadow-black/30 sm:p-8" role="status">
        {failed ? (
          <>
            <h1 className="text-xl font-semibold">El enlace ya no es válido</h1>
            <p className="text-sm text-muted-foreground">
              Pide a tu administrador que te invite de nuevo, o entra en{" "}
              <a className="font-medium underline" href="/recuperar">¿Olvidaste tu contraseña?</a> con tu correo.
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Abriendo tu invitación…</p>
        )}
      </div>
    </main>
  );
}
