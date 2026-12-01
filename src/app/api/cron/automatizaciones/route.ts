import { createClient } from "@supabase/supabase-js";
import { type NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";

// Vercel Cron diario: misma clave de tareas (CRON_SECRET) que Gmail nocturno; la base la valida y corre las reglas.
export async function GET(request: NextRequest) {
  const key = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (key.length < 32) return new Response("Unauthorized", { status: 401 });
  const pub = publicEnv();
  const db = createClient(pub.NEXT_PUBLIC_SUPABASE_URL, pub.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await db.rpc("cron_run_automations", { p_key: key });
  if (error) return new Response(error.code === "EB001" ? "Unauthorized" : "Error", { status: error.code === "EB001" ? 401 : 500 });
  return Response.json(data);
}
