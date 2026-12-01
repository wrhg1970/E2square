import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

// Cliente con service_role: salta RLS. Úsalo solo después de comprobar permisos con el cliente del usuario.
// Sin SUPABASE_SERVICE_ROLE_KEY devuelve null y quien lo llame debe ofrecer el camino manual.
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createClient(publicEnv().NEXT_PUBLIC_SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
