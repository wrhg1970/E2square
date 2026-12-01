"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { dbErrorMessage, type ActionState } from "@/lib/action-state";
import { createClient } from "@/lib/supabase/server";
import { googleClient } from "@/modules/google/api";
import { googleEnv } from "@/modules/google/config";
import { buildRawEmail } from "@/modules/google/gmail";
import {
  BULK_BATCH, BULK_DAILY_LIMIT, BULK_MAX_RECIPIENTS, audienceArgs, bulkSchema, bulkTextSchema, fillTemplate, startOfDayMx,
  withUnsubscribe, type TemplateValues,
} from "./templates";

// Crea el borrador con su lista de destinatarios ya calculada; el envío empieza aparte.
export async function createBulk(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = bulkSchema.safeParse({ ...Object.fromEntries(formData), types: formData.getAll("types") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const f = parsed.data;
  const supabase = await createClient();
  const [{ data: org }, { data: me }, { data: allowed }, { data: t }] = await Promise.all([
    supabase.rpc("current_org_id"), supabase.rpc("current_profile_id"),
    supabase.rpc("has_permission", { permission: "email.bulk_send" }),
    supabase.from("email_templates").select("subject, body").eq("id", f.template_id).maybeSingle(),
  ]);
  if (!org || !me) return { error: "Tu sesión expiró. Vuelve a iniciar sesión." };
  if (!allowed) return { error: "No tienes permiso para envíos masivos." };
  if (!t) return { error: "No se encontró la plantilla." };

  const { data: people, error: audErr } = await supabase.rpc("bulk_email_audience", audienceArgs(f)).limit(BULK_MAX_RECIPIENTS + 1);
  if (audErr) return { error: dbErrorMessage(audErr) };
  if (!people?.length) return { error: "Nadie con correo cumple esos filtros (ya se quitaron las bajas)." };
  if (people.length > BULK_MAX_RECIPIENTS) return { error: `Son más de ${BULK_MAX_RECIPIENTS.toLocaleString("es-MX")} destinatarios. Usa más filtros y divídelo en varios envíos.` };

  const { template_id, audience, ...filters } = f;
  const { data: bulk, error } = await supabase.from("bulk_emails")
    .insert({ organization_id: org, created_by: me, template_id, audience, filters, subject: t.subject, body: t.body }).select("id").single();
  if (error) return { error: dbErrorMessage(error) };
  const { error: recErr } = await supabase.from("bulk_email_recipients")
    .insert(people.map((p: Record<string, unknown>) => ({ ...p, organization_id: org, bulk_email_id: bulk.id })));
  if (recErr) {
    await supabase.from("bulk_emails").delete().eq("id", bulk.id); // no dejar un borrador sin destinatarios
    return { error: dbErrorMessage(recErr) };
  }
  redirect(`/correos/masivo/${bulk.id}`);
}

export async function updateBulkText(id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = bulkTextSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { data, error } = await supabase.from("bulk_emails").update(parsed.data).eq("id", id).eq("status", "draft").select("id");
  if (error) return { error: dbErrorMessage(error) };
  if (!data?.length) return { error: "Solo quien creó el envío puede cambiarlo, y solo antes de empezar." };
  revalidatePath(`/correos/masivo/${id}`);
  return { success: "Cambios guardados." };
}

export async function deleteBulk(id: string) {
  const supabase = await createClient();
  await supabase.from("bulk_emails").delete().eq("id", id).eq("status", "draft");
  redirect("/correos?ver=masivo");
}

// Detiene el envío: los pendientes quedan como omitidos.
export async function cancelBulk(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("bulk_emails").update({ status: "cancelled" }).eq("id", id).in("status", ["draft", "sending"]).select("id");
  if (data?.length) await supabase.from("bulk_email_recipients").update({ status: "skipped", error: "Envío cancelado" }).eq("bulk_email_id", id).eq("status", "pending");
  revalidatePath(`/correos/masivo/${id}`);
}

async function siteOrigin() {
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
}

type Recipient = { id: string; email: string; contact_id: string | null; institution_id: string | null; vars: TemplateValues; token: string };

function render(bulk: { subject: string; body: string }, r: Pick<Recipient, "vars">, myName: string | null) {
  const values = { ...r.vars, mi_nombre: myName };
  return { subject: fillTemplate(bulk.subject, values, true).text, body: fillTemplate(bulk.body, values, true).text };
}

async function loadForSending(id: string) {
  const env = googleEnv();
  if (!env) return { error: "El envío desde el CRM aún no está activo (falta configurar Google)." } as const;
  const supabase = await createClient();
  const { data: me } = await supabase.rpc("current_profile_id");
  const [{ data: bulk }, { data: profile }] = await Promise.all([
    supabase.from("bulk_emails").select("id, subject, body, status, created_by, template_id").eq("id", id).maybeSingle(),
    supabase.from("profiles").select("full_name").eq("id", me).maybeSingle(),
  ]);
  if (!bulk) return { error: "No se encontró el envío." } as const;
  if (bulk.created_by !== me) return { error: "Solo quien creó el envío puede mandarlo, porque sale de su Gmail." } as const;
  const g = await googleClient(env, supabase);
  if (!g) return { error: "Primero conecta tu cuenta de Google en Integraciones." } as const;
  return { supabase, bulk, me: me as string, myName: profile?.full_name ?? null, g } as const;
}

const googleMessage = (e: unknown) => {
  const status = (e as { status?: number }).status;
  if (status === 403) return "Google no dio permiso para enviar. Desconecta y vuelve a conectar tu cuenta en Integraciones.";
  if (status === 429) return "Google pidió bajar el ritmo. Espera unos minutos y continúa.";
  return e instanceof Error ? e.message : "No se pudo enviar.";
};

// Prueba con los datos del primer destinatario, a tu propio correo.
export async function sendBulkTest(id: string): Promise<ActionState> {
  try {
    const ctx = await loadForSending(id);
    if ("error" in ctx) return { error: ctx.error };
    const { data: first } = await ctx.supabase.from("bulk_email_recipients").select("vars, token").eq("bulk_email_id", id).order("created_at").limit(1).maybeSingle();
    const msg = render(ctx.bulk, { vars: (first?.vars ?? {}) as TemplateValues }, ctx.myName);
    const url = `${await siteOrigin()}/baja/prueba`;
    await ctx.g.sendMessage(buildRawEmail(ctx.g.conn.google_email, `[Prueba] ${msg.subject}`, withUnsubscribe(msg.body, url)));
    return { success: `Prueba enviada a ${ctx.g.conn.google_email}.` };
  } catch (e) {
    return { error: googleMessage(e) };
  }
}

export type BatchResult = { error?: string; sent: number; failed: number; pending: number; limitReached?: boolean };

// Manda el siguiente lote. La pantalla lo llama una y otra vez mientras queden pendientes.
export async function sendBulkBatch(id: string): Promise<BatchResult> {
  const empty = { sent: 0, failed: 0, pending: 0 };
  let claimed: Recipient[] = [];
  try {
    const ctx = await loadForSending(id);
    if ("error" in ctx) return { ...empty, error: ctx.error };
    const { supabase, bulk, me, g } = ctx;
    if (bulk.status === "cancelled" || bulk.status === "done") return { ...empty, error: "Este envío ya terminó." };
    if (bulk.status === "draft") await supabase.from("bulk_emails").update({ status: "sending" }).eq("id", id);
    // Un lote que se cortó a medias (cierre de pestaña, tiempo agotado) no se reintenta: pudo haber salido.
    await supabase.from("bulk_email_recipients").update({ status: "failed", error: "Se interrumpió; revisa en tus Enviados de Gmail si salió." })
      .eq("bulk_email_id", id).eq("status", "sending").lt("claimed_at", new Date(Date.now() - 10 * 60_000).toISOString());

    // Tope diario: todo lo que salió hoy de envíos masivos de esta persona.
    const { data: mine } = await supabase.from("bulk_emails").select("id").eq("created_by", me);
    const { count: today } = await supabase.from("bulk_email_recipients").select("id", { count: "exact", head: true })
      .in("bulk_email_id", (mine ?? []).map((b) => b.id)).eq("status", "sent").gte("sent_at", startOfDayMx().toISOString());
    const room = Math.min(BULK_BATCH, BULK_DAILY_LIMIT - (today ?? 0));
    const pendingCount = async () => (await supabase.from("bulk_email_recipients").select("id", { count: "exact", head: true })
      .eq("bulk_email_id", id).eq("status", "pending")).count ?? 0;
    if (room <= 0) return { ...empty, pending: await pendingCount(), limitReached: true };

    const { data, error } = await supabase.rpc("claim_bulk_recipients", { p_bulk: id, p_limit: room });
    if (error) return { ...empty, error: dbErrorMessage(error) };
    claimed = (data ?? []) as Recipient[];
    const origin = await siteOrigin();
    let sent = 0, failed = 0;
    const logs = [];
    for (const r of [...claimed]) {
      const msg = render(bulk, r, ctx.myName);
      const url = `${origin}/baja/${r.token}`;
      try {
        const out = await g.sendMessage(buildRawEmail(r.email, msg.subject, withUnsubscribe(msg.body, url), {
          "List-Unsubscribe": `<${origin}/api/baja/${r.token}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        }));
        const at = new Date().toISOString();
        await supabase.from("bulk_email_recipients").update({ status: "sent", sent_at: at, external_id: out.id, error: null }).eq("id", r.id);
        sent++;
        if (r.contact_id) logs.push({
          organization_id: null as unknown, owner_id: me, channel: "email", direction: "outbound", external_id: out.id, thread_id: out.threadId,
          subject: msg.subject.slice(0, 500), snippet: msg.body.slice(0, 500), from_email: g.conn.google_email, to_emails: [r.email],
          sent_at: at, contact_id: r.contact_id, institution_id: r.institution_id, status: "sent", sent_from_crm: true, template_id: bulk.template_id,
        });
      } catch (e) {
        const status = (e as { status?: number }).status;
        // Permiso o cuota: se detiene el lote y lo apartado vuelve a pendiente.
        if (status === 401 || status === 403 || status === 429) {
          const rest = claimed.slice(claimed.indexOf(r)).map((x) => x.id);
          await supabase.from("bulk_email_recipients").update({ status: "pending" }).in("id", rest);
          claimed = [];
          return { sent, failed, pending: await pendingCount(), error: googleMessage(e) };
        }
        await supabase.from("bulk_email_recipients").update({ status: "failed", error: googleMessage(e).slice(0, 300) }).eq("id", r.id);
        failed++;
      }
    }
    claimed = [];
    if (logs.length) {
      const { data: org } = await supabase.rpc("current_org_id");
      // Si falla el registro los correos ya salieron; la sincronización de Gmail los vuelve a traer.
      await supabase.from("communications").insert(logs.map((l) => ({ ...l, organization_id: org })));
    }
    const pending = await pendingCount();
    if (!pending) {
      const { count: stuck } = await supabase.from("bulk_email_recipients").select("id", { count: "exact", head: true }).eq("bulk_email_id", id).eq("status", "sending");
      if (!stuck) await supabase.from("bulk_emails").update({ status: "done" }).eq("id", id).eq("status", "sending");
    }
    revalidatePath(`/correos/masivo/${id}`);
    return { sent, failed, pending, limitReached: BULK_DAILY_LIMIT - (today ?? 0) - sent <= 0 && pending > 0 };
  } catch (e) {
    if (claimed.length) {
      const supabase = await createClient();
      await supabase.from("bulk_email_recipients").update({ status: "pending" }).in("id", claimed.map((c) => c.id)).eq("status", "sending");
    }
    return { ...empty, error: googleMessage(e) };
  }
}
