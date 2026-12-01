import Link from "next/link";
import { Megaphone } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, SelectField } from "@/components/ui/field";
import { Pill } from "@/components/ui/pill";
import { FormBlock, Reveal } from "@/components/ui/reveal";
import { StatTile } from "@/components/ui/stat-tile";
import { createClient } from "@/lib/supabase/server";
import { institutionStatuses, institutionTypes, toOptions } from "@/modules/institutions/labels";
import { leadStatuses } from "@/modules/leads/labels";
import { createBulk } from "./bulk-actions";
import { BULK_DAILY_LIMIT, BULK_MAX_RECIPIENTS, bulkAudiences, bulkStatuses, bulkTone } from "./templates";

type Bulk = { id: string; subject: string; audience: keyof typeof bulkAudiences; status: keyof typeof bulkStatuses; created_at: string; created_by: string };
type Stats = { bulk_email_id: string; total: number; sent: number; failed: number; unsubscribed: number };

// Pestaña "Envío masivo" de Correos: lista de envíos y alta de uno nuevo.
export async function BulkList({ templates }: { templates: { id: string; title: string }[] }) {
  const supabase = await createClient();
  const { data: allowed } = await supabase.rpc("has_permission", { permission: "email.bulk_send" });
  if (!allowed) {
    return <p className="text-sm text-muted-foreground">Los envíos masivos los arman administración, dirección y marketing. Pide acceso si lo necesitas.</p>;
  }
  const [{ data, error }, { data: people }, { data: products }, { count: unsubscribed }] = await Promise.all([
    supabase.from("bulk_emails").select("id, subject, audience, status, created_at, created_by").order("created_at", { ascending: false }).limit(100),
    supabase.from("profiles").select("id, full_name, email").eq("status", "active").order("full_name"),
    supabase.from("products").select("id, name").is("supplier_id", null).eq("active", true).order("name"),
    supabase.from("email_suppressions").select("id", { count: "exact", head: true }),
  ]);
  if (error) return <p role="alert" className="text-sm text-red-700">No se pudieron cargar los envíos. ¿Ya se aplicó la migración 20261229?</p>;
  const bulks = (data ?? []) as Bulk[];
  const { data: rows } = bulks.length
    ? await supabase.from("bulk_email_stats").select("bulk_email_id, total, sent, failed, unsubscribed").in("bulk_email_id", bulks.map((b) => b.id))
    : { data: [] };
  const stats = new Map(((rows ?? []) as Stats[]).map((r) => [r.bulk_email_id, r]));
  const who = new Map((people ?? []).map((p) => [p.id, p.full_name || p.email]));
  const totalSent = [...stats.values()].reduce((a, s) => a + s.sent, 0);
  const fmt = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeZone: "America/Mexico_City" });

  const form = (
    <ActionForm action={createBulk} submitLabel="Armar lista de destinatarios" className="space-y-4">
      <FormBlock title="Qué y a quién" cols={2}>
        <SelectField label="Plantilla" name="template_id" required options={[{ value: "", label: "Elige una plantilla" }, ...templates.map((t) => ({ value: t.id, label: t.title }))]} />
        <SelectField label="Enviar a" name="audience" options={toOptions(bulkAudiences)} />
      </FormBlock>
      <FormBlock title="Si son contactos de instituciones" cols={3}>
        <SelectField label="Estatus de la institución" name="status" options={toOptions(institutionStatuses, "Todas menos inactivas")} />
        <Field label="País" name="country" placeholder="MX" maxLength={2} />
        <SelectField label="Responsable" name="owner" options={[{ value: "", label: "Cualquiera" }, ...(people ?? []).map((p) => ({ value: p.id, label: p.full_name || p.email }))]} />
        <fieldset className="text-sm sm:col-span-2">
          <legend className="mb-1 font-medium">Tipo de institución <span className="font-normal text-muted-foreground">(ninguno = todos)</span></legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {Object.entries(institutionTypes).map(([v, l]) => (
              <label key={v} className="flex items-center gap-1.5"><input type="checkbox" name="types" value={v} className="size-4 accent-primary" />{l}</label>
            ))}
          </div>
        </fieldset>
        <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" name="only_primary" className="size-4 accent-primary" />Solo el contacto principal</label>
      </FormBlock>
      <FormBlock title="Si son prospectos" cols={2}>
        <SelectField label="Estatus del prospecto" name="lead_status" options={toOptions(leadStatuses, "Todos menos descartados")} />
        <SelectField label="Producto" name="product" options={[{ value: "", label: "Cualquiera" }, ...(products ?? []).map((p) => ({ value: p.id, label: p.name }))]} />
      </FormBlock>
      <p className="text-xs text-muted-foreground">
        Solo entran personas con correo que tú puedes ver, una vez cada correo, y nunca quien se dio de baja. Hasta {BULK_MAX_RECIPIENTS.toLocaleString("es-MX")} por envío.
        Antes de mandar verás cuántos son y cómo queda el correo.
      </p>
    </ActionForm>
  );

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile label="Envíos" value={bulks.length} />
        <StatTile label="Correos enviados" value={totalSent.toLocaleString("es-MX")} hint={`Tope: ${BULK_DAILY_LIMIT} por persona al día`} />
        <StatTile label="Bajas" value={unsubscribed ?? 0} hint="No vuelven a recibir envíos masivos" />
      </div>
      {!bulks.length ? (
        <EmptyState icon={Megaphone} title="Todavía no hay envíos masivos"
          action={<div className="w-full max-w-3xl text-left"><Reveal label="Armar el primer envío" title="Nuevo envío masivo">{form}</Reveal></div>}>
          Manda una plantilla a muchos contactos o prospectos a la vez, desde tu Gmail, con sus datos puestos y una liga para darse de baja.
        </EmptyState>
      ) : (
        <>
          <Reveal label="Nuevo envío masivo" title="Nuevo envío masivo">{form}</Reveal>
          <div className="table-card">
            <table className="w-full text-left text-sm">
              <thead className="text-muted-foreground">
                <tr>{["Fecha", "Asunto", "A quién", "Enviados", "Fallidos", "Bajas", "Envió", "Estado"].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {bulks.map((b) => {
                  const s = stats.get(b.id) ?? { total: 0, sent: 0, failed: 0, unsubscribed: 0 };
                  return (
                    <tr key={b.id} className="border-t border-border align-top">
                      <td className="whitespace-nowrap py-2 pr-4 tabular-nums">{fmt.format(new Date(b.created_at))}</td>
                      <td className="py-2 pr-4"><Link href={`/correos/masivo/${b.id}`} className="font-medium hover:underline">{b.subject}</Link></td>
                      <td className="py-2 pr-4">{bulkAudiences[b.audience]}</td>
                      <td className="py-2 pr-4 tabular-nums">{s.sent} / {s.total}</td>
                      <td className={`py-2 pr-4 tabular-nums ${s.failed ? "text-red-700" : ""}`}>{s.failed}</td>
                      <td className="py-2 pr-4 tabular-nums">{s.unsubscribed}</td>
                      <td className="py-2 pr-4">{who.get(b.created_by) ?? "—"}</td>
                      <td className="py-2 pr-4"><Pill tone={bulkTone[b.status]}>{bulkStatuses[b.status]}</Pill></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
