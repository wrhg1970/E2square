import { z } from "zod";
import type { PillTone } from "@/components/ui/pill";

export const templateCategories = {
  first_contact: "Primer contacto", proposal: "Propuesta", meeting: "Agendamiento", follow_up: "Seguimiento", customer: "Cliente",
} as const;
export type TemplateCategory = keyof typeof templateCategories;
export const categoryTone: Record<TemplateCategory, PillTone> = {
  first_contact: "sky", proposal: "teal", meeting: "violet", follow_up: "amber", customer: "slate",
};

const keys = Object.keys(templateCategories) as [TemplateCategory, ...TemplateCategory[]];
export const templateSchema = z.object({
  category: z.enum(keys, "Elige una categoría"),
  title: z.string().trim().min(2, "El título es muy corto").max(200),
  subject: z.string().trim().min(2, "El asunto es muy corto").max(300),
  body: z.string().trim().min(2, "Escribe el texto del correo").max(20000),
});

export const sendSchema = z.object({
  to: z.email("Correo del destinatario no válido").toLowerCase(),
  subject: z.string().trim().min(1, "Falta el asunto").max(300),
  body: z.string().trim().min(1, "Falta el texto").max(20000),
  institution_id: z.preprocess((v) => v || null, z.uuid().nullable()),
  contact_id: z.preprocess((v) => v || null, z.uuid().nullable()),
  template_id: z.preprocess((v) => v || null, z.uuid().nullable()),
});

// Variables disponibles; las de la derecha son sinónimos que también se aceptan.
export const templateVariables = {
  nombre_institucion: "Nombre de la institución",
  contacto: "Nombre completo del contacto",
  nombre_contacto: "Solo el nombre del contacto",
  cargo_contacto: "Puesto del contacto",
  ciudad: "Ciudad de la institución",
  mi_nombre: "Tu nombre",
} as const;
const aliases: Record<string, keyof typeof templateVariables> = { nombre_colegio: "nombre_institucion", contacto_principal: "contacto" };

export type TemplateValues = Partial<Record<keyof typeof templateVariables, string | null>>;

// Reemplaza {{variable}}; las que no tienen dato se dejan tal cual para que se vean y se llenen a mano.
// Con blank, las que no tienen dato quedan vacías (envío masivo: nadie las corrige a mano).
export function fillTemplate(text: string, values: TemplateValues, blank = false) {
  const missing = new Set<string>();
  const out = text.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (whole, raw: string) => {
    const name = raw.toLowerCase();
    const key = (aliases[name] ?? name) as keyof typeof templateVariables;
    const v = values[key]?.trim();
    if (v) return v;
    if (key in templateVariables) missing.add(templateVariables[key]);
    return blank ? "" : whole;
  });
  return { text: out, missing: [...missing] };
}

// Enlace que abre la ventana de redactar de Gmail con todo lleno (funciona sin conectar Google).
export function gmailComposeUrl(to: string, subject: string, body: string) {
  return `https://mail.google.com/mail/?${new URLSearchParams({ view: "cm", fs: "1", to, su: subject, body })}`;
}

// ============ Envío masivo ============

// shortcut: tope propio por persona y día, debajo del de Google Workspace (2,000); subir si el dominio lo aguanta.
export const BULK_DAILY_LIMIT = 400;
export const BULK_BATCH = 10;
export const BULK_MAX_RECIPIENTS = 2000;

export const bulkAudiences = { contacts: "Contactos de instituciones", leads: "Prospectos" } as const;
export const bulkStatuses = { draft: "Borrador", sending: "Enviando", done: "Terminado", cancelled: "Cancelado" } as const;
export const bulkTone: Record<keyof typeof bulkStatuses, PillTone> = { draft: "slate", sending: "amber", done: "teal", cancelled: "red" };
export const recipientStatuses = { pending: "Pendiente", sending: "Enviando", sent: "Enviado", failed: "Falló", skipped: "Omitido" } as const;

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const optional = <T extends z.ZodType>(s: T) => z.preprocess(blankToNull, s.nullable().default(null));

export const bulkSchema = z.object({
  template_id: z.uuid("Elige una plantilla"),
  audience: z.enum(["contacts", "leads"], "Elige a quién se envía"),
  types: z.array(z.string().trim().max(40)).max(10).default([]),
  status: optional(z.string().trim().max(40)),
  country: optional(z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "País con 2 letras (MX, CO…)")),
  owner: optional(z.uuid()),
  only_primary: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
  lead_status: optional(z.string().trim().max(40)),
  product: optional(z.uuid()),
});
export type BulkFilters = z.infer<typeof bulkSchema>;

// Parámetros de la función bulk_email_audience a partir de los filtros guardados.
export function audienceArgs(f: Omit<BulkFilters, "template_id">) {
  return {
    p_audience: f.audience, p_types: f.types, p_status: f.status, p_country: f.country, p_owner: f.owner,
    p_only_primary: f.only_primary, p_lead_status: f.lead_status, p_product: f.product,
  };
}

export const bulkTextSchema = z.object({
  subject: z.string().trim().min(1, "Falta el asunto").max(300),
  body: z.string().trim().min(1, "Falta el texto").max(20000),
});

// Pie obligatorio de cada correo masivo: la liga de baja no se puede quitar.
export function withUnsubscribe(body: string, url: string) {
  return `${body}\n\n--\nSi no deseas recibir más correos como este, date de baja aquí: ${url}`;
}

// Hora de inicio del día en Ciudad de México, para el tope diario.
export function startOfDayMx(now = new Date()) {
  const day = now.toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
  const probe = new Date(`${day}T12:00:00Z`);
  const offset = probe.getTime() - new Date(probe.toLocaleString("en-US", { timeZone: "America/Mexico_City" })).getTime();
  return new Date(new Date(`${day}T00:00:00Z`).getTime() + offset);
}
