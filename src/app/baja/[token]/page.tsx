// Página pública que depende del token de la liga: se renderiza por request.
export const instant = false;

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Darse de baja · E2 Square" };

async function unsubscribe(token: string) {
  "use server";
  if (!z.uuid().safeParse(token).success) redirect("/baja/prueba");
  const supabase = await createClient();
  const { data } = await supabase.rpc("email_unsubscribe", { p_token: token });
  redirect(`/baja/${token}?listo=${data ? "1" : "0"}`);
}

// Página pública (sin sesión). Pide confirmar con un botón para que los antivirus que abren ligas no den de baja a nadie.
export default async function UnsubscribePage({ params, searchParams }: PageProps<"/baja/[token]">) {
  const { token } = await params;
  const { listo } = await searchParams;
  const valid = z.uuid().safeParse(token).success;
  return (
    <main className="mx-auto flex w-full max-w-md flex-col justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-semibold">Correos de E2 Square</h1>
      {!valid ? (
        <p className="text-sm text-muted-foreground">Esta es una liga de prueba; no da de baja a nadie.</p>
      ) : listo === "1" ? (
        <p role="status">Listo. Ya no recibirás más correos masivos de E2 Square.</p>
      ) : listo === "0" ? (
        <p role="alert" className="text-red-700">No encontramos esta liga. Si sigues recibiendo correos, respóndenos pidiendo la baja.</p>
      ) : (
        <form action={unsubscribe.bind(null, token)} className="space-y-4">
          <p>¿Quieres dejar de recibir correos masivos de E2 Square?</p>
          <button type="submit" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
            Sí, darme de baja
          </button>
        </form>
      )}
    </main>
  );
}
