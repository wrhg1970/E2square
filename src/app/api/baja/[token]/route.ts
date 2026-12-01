import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

// Baja de un clic (RFC 8058): Gmail y otros clientes hacen POST a la liga del encabezado List-Unsubscribe.
export async function POST(_req: Request, { params }: RouteContext<"/api/baja/[token]">) {
  const { token } = await params;
  if (!z.uuid().safeParse(token).success) return new NextResponse(null, { status: 404 });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("email_unsubscribe", { p_token: token });
  if (error) return new NextResponse(null, { status: 500 });
  return new NextResponse(null, { status: data ? 200 : 404 });
}
