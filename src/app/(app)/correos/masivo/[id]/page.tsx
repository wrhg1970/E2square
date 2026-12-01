import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Ban, Trash2 } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, TextareaField } from "@/components/ui/field";
import { Pill } from "@/components/ui/pill";
import { Segmented } from "@/components/ui/segmented";
import { StatTile } from "@/components/ui/stat-tile";
import { createClient } from "@/lib/supabase/server";
import { googleEnv } from "@/modules/google/config";
import { cancelBulk, deleteBulk, updateBulkText } from "@/modules/email/bulk-actions";
import { BulkSender } from "@/modules/email/bulk-sender";
import {
  BULK_DAILY_LIMIT, bulkAudiences, bulkStatuses, bulkTone, fillTemplate, recipientStatuses, templateVariables, withUnsubscribe,
  type TemplateValues,
} from "@/modules/email/templates";

// Cada lote manda hasta 10 correos; damos margen por si Gmail tarda.
export const maxDuration = 60;

type Bulk = { id: string; subject: string; body: string; audience: keyof typeof bulkAudiences; status: keyof typeof bulkStatuses; created_by: string; created_at: string };
type Recipient = { id: string; email: string; name: string | null; status: keyof typeof recipientStatuses; error: string | null; sent_at: string | null; unsubscribed_at: string | null; vars: TemplateValues };
const statusTone = { pending: "slate", sending: "amber", sent: "teal", failed: "red", skipped: "slate" } as const;
const PAGE = 200;

export default async function BulkPage({ params, searchParams }: PageProps<"/correos/masivo/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const filter = typeof sp.estado === "string" && sp.estado in recipientStatuses ? sp.estado : "";
  const supabase = await createClient();
  const [{ data }, { data: me }, { data: stats }, { data: conn }] = await Promise.all([
    supabase.from("bulk_emails").select("id, subject, body, audience, status, created_by, created_at").eq("id", id).maybeSingle(),
    supabase.rpc("current_profile_id"),
    supabase.from("bulk_email_stats").select("total, sent, failed, pending, skipped, unsubscribed").eq("bulk_email_id", id).maybeSingle(),
    supabase.from("google_connections").select("google_email, scopes").maybeSingle(),
  ]);
  if (!data) notFound();
  const bulk = data as Bulk;
  const s = stats ?? { total: 0, sent: 0, failed: 0, pending: 0, skipped: 0, unsubscribed: 0 };
  const mine = bulk.created_by === me;
  const open = bulk.status === "draft" || bulk.status === "sending";

  let q = supabase.from("bulk_email_recipients").select("id, email, name, status, error, sent_at, unsubscribed_at, vars")
    .eq("bulk_email_id", id).order("created_at").limit(PAGE);
  if (filter) q = q.eq("status", filter);
  const [{ data: rows }, { data: profile }] = await Promise.all([q, supabase.from("profiles").select("full_name").eq("id", bulk.created_by).maybeSingle()]);
  const recipients = (rows ?? []) as Recipient[];

  // Variables que usa el correo y cuántos destinatarios no tienen ese dato (quedan en blanco).
  const used = [...new Set([...`${bulk.subject} ${bulk.body}`.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/gi)].map((m) => m[1].toLowerCase()))]
    .filter((v): v is Exclude<keyof typeof templateVariables, "mi_nombre"> => v in templateVariables && v !== "mi_nombre");
  const gaps = (await Promise.all(used.map(async (v) => {
    const { count } = await supabase.from("bulk_email_recipients").select("id", { count: "exact", head: true }).eq("bulk_email_id", id).is(`vars->>${v}`, null);
    return { label: templateVariables[v], count: count ?? 0 };
  }))).filter((g) => g.count > 0);

  const sample = recipients[0] ?? null;
  const values = { ...(sample?.vars ?? {}), mi_nombre: profile?.full_name ?? null };
  const preview = { subject: fillTemplate(bulk.subject, values, true).text, body: withUnsubscribe(fillTemplate(bulk.body, values, true).text, "https://…/baja/…") };
  const canSend = mine && Boolean(googleEnv() && conn?.scopes?.includes("gmail.send"));
  const fmt = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Mexico_City" });

  return (
    <div className="max-w-6xl space-y-6">
      <div className="on-band page-header space-y-2">
        <Link href="/correos?ver=masivo" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"><ArrowLeft className="size-4" aria-hidden />Envíos masivos</Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{bulk.subject}</h1>
          <Pill tone={bulkTone[bulk.status]}>{bulkStatuses[bulk.status]}</Pill>
        </div>
        <p className="text-sm text-muted-foreground">
          {bulkAudiences[bulk.audience]} · armado por {profile?.full_name ?? "—"} el {fmt.format(new Date(bulk.created_at))}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatTile label="Destinatarios" value={s.total.toLocaleString("es-MX")} />
        <StatTile label="Enviados" value={s.sent.toLocaleString("es-MX")} tone="good" />
        <StatTile label="Pendientes" value={s.pending.toLocaleString("es-MX")} />
        <StatTile label="Fallidos" value={s.failed} tone={s.failed ? "alert" : "default"} />
        <StatTile label="Bajas" value={s.unsubscribed} tone={s.unsubscribed ? "warn" : "default"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-xl border border-border bg-background p-5 shadow-sm">
          <h2 className="font-semibold">Así le llega{sample ? ` a ${sample.name || sample.email}` : ""}</h2>
          {gaps.length > 0 && (
            <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Sin dato en el CRM (queda en blanco): {gaps.map((g) => `${g.label} en ${g.count}`).join(" · ")}.
            </p>
          )}
          <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
            <p><span className="text-muted-foreground">Asunto: </span><span className="font-medium">{preview.subject}</span></p>
            <p className="mt-2 whitespace-pre-line">{preview.body}</p>
          </div>
          {mine && bulk.status === "draft" && (
            <details className="group">
              <summary className={`${buttonVariants({ variant: "outline", size: "sm" })} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
                <span className="group-open:hidden">Editar texto</span><span className="hidden group-open:inline">Cerrar</span>
              </summary>
              <div className="mt-3">
                <ActionForm action={updateBulkText.bind(null, bulk.id)} submitLabel="Guardar cambios" className="space-y-3">
                  <Field label="Asunto" name="subject" defaultValue={bulk.subject} required maxLength={300} />
                  <TextareaField label="Mensaje" name="body" defaultValue={bulk.body} rows={12} required maxLength={20000} />
                  <p className="text-xs text-muted-foreground">Cambia solo este envío; la plantilla queda igual. La liga de baja se agrega sola al final.</p>
                </ActionForm>
              </div>
            </details>
          )}
        </section>

        <section className="h-fit space-y-4 rounded-xl border border-border bg-background p-5 shadow-sm">
          <h2 className="font-semibold">Envío</h2>
          {open ? (
            <>
              <BulkSender id={bulk.id} total={s.total} sent={s.sent} pending={s.pending} canSend={canSend} canStart={open} />
              <p className="text-xs text-muted-foreground">
                {!mine ? "Solo quien armó el envío lo puede mandar, porque sale de su Gmail."
                  : canSend ? `Sale desde ${conn?.google_email}, de 10 en 10, con un tope de ${BULK_DAILY_LIMIT} correos al día. Si cierras la pantalla se pausa; vuelve y continúa.`
                    : "Para enviar conecta tu cuenta de Google en Integraciones (con permiso de envío)."}
              </p>
              {mine && (
                <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                  {bulk.status === "draft" ? (
                    <form action={deleteBulk.bind(null, bulk.id)}>
                      <Button type="submit" variant="outline" size="sm"><Trash2 className="size-4" aria-hidden />Borrar borrador</Button>
                    </form>
                  ) : (
                    <form action={cancelBulk.bind(null, bulk.id)}>
                      <Button type="submit" variant="outline" size="sm"><Ban className="size-4" aria-hidden />Cancelar lo pendiente</Button>
                    </form>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {bulk.status === "done" ? "Este envío terminó." : "Este envío se canceló; lo pendiente no salió."} Quien se da de baja no vuelve a recibir envíos masivos.
            </p>
          )}
        </section>
      </div>

      <section className="space-y-3">
        <Segmented label="Estado" items={[
          { href: `/correos/masivo/${id}`, label: `Todos (${s.total})`, current: !filter },
          { href: `/correos/masivo/${id}?estado=pending`, label: `Pendientes (${s.pending})`, current: filter === "pending" },
          { href: `/correos/masivo/${id}?estado=sent`, label: `Enviados (${s.sent})`, current: filter === "sent" },
          { href: `/correos/masivo/${id}?estado=failed`, label: `Fallidos (${s.failed})`, current: filter === "failed" },
        ]} />
        {recipients.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nadie en este estado.</p>
        ) : (
          <div className="table-card">
            <table className="w-full text-left text-sm">
              <thead className="text-muted-foreground">
                <tr>{["Nombre", "Correo", "Estado", "Enviado"].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {recipients.map((r) => (
                  <tr key={r.id} className="border-t border-border align-top">
                    <td className="py-2 pr-4">{r.name || "—"}</td>
                    <td className="py-2 pr-4 break-all">{r.email}</td>
                    <td className="py-2 pr-4">
                      <Pill tone={statusTone[r.status]}>{recipientStatuses[r.status]}</Pill>
                      {r.unsubscribed_at && <span className="ml-1"><Pill tone="amber">Se dio de baja</Pill></span>}
                      {r.error && <p className="mt-1 text-xs text-red-700">{r.error}</p>}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-4 tabular-nums">{r.sent_at ? fmt.format(new Date(r.sent_at)) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {recipients.length === PAGE && <p className="text-xs text-muted-foreground">Se muestran los primeros {PAGE}.</p>}
      </section>
    </div>
  );
}
