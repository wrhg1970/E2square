export const instant = false;

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { signIn, signInWithGoogle } from "@/modules/auth/actions";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error } = await searchParams;
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Iniciar sesión</h1>
      {error === "enlace" && (
        <p role="alert" className="text-sm text-red-700">
          El enlace no es válido o ya expiró. Solicita uno nuevo.
        </p>
      )}
      {error === "google" && (
        <p role="alert" className="text-sm text-red-700">
          No se pudo entrar con Google. Intenta de nuevo o usa tu correo y contraseña.
        </p>
      )}
      <form action={signInWithGoogle}>
        <Button type="submit" variant="outline" className="w-full">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4">
            <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z" />
            <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.7-4.9h-4v3.1A12 12 0 0 0 12 24z" />
            <path fill="#FBBC05" d="M5.3 14.4a7.2 7.2 0 0 1 0-4.7V6.6h-4a12 12 0 0 0 0 10.8l4-3z" />
            <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8z" />
          </svg>
          Entrar con Google
        </Button>
      </form>
      <p className="text-center text-xs text-muted-foreground">o con tu correo</p>
      <ActionForm action={signIn} submitLabel="Entrar">
        <Field label="Correo" name="email" type="email" autoComplete="email" required />
        <Field label="Contraseña" name="password" type="password" autoComplete="current-password" required />
      </ActionForm>
      <Link href="/recuperar" className="text-sm underline">
        ¿Olvidaste tu contraseña?
      </Link>
    </>
  );
}
