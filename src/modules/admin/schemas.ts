import { z } from "zod";
import { CURRENCIES } from "@/modules/catalog/labels";
import { activityTypes } from "@/modules/activities/labels";

const name = z.string().trim().min(2, "El nombre es muy corto").max(200);
const countryCode = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Usa el código de país de 2 letras (MX, CO, US…)");
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === "" ? null : v), schema.nullable());

export const companySchema = z.object({
  legal_name: name,
  tax_id: optional(z.string().trim().max(50)),
  country_code: countryCode,
});

export const businessUnitSchema = z.object({
  name,
  company_id: z.uuid("Elige una empresa"),
});

export const officeSchema = z.object({
  name,
  company_id: z.uuid("Elige una empresa"),
  business_unit_id: optional(z.uuid()),
  country_code: countryCode,
  timezone: z.string().refine((tz) => Intl.supportedValuesOf("timeZone").includes(tz), "Zona horaria no válida"),
});

export const teamSchema = z.object({
  name: z.string().trim().min(2, "Ponle nombre al equipo").max(120),
  leader_id: optional(z.uuid()),
});

export const teamMemberSchema = z.object({ team_id: z.uuid("Elige un equipo"), profile_id: z.uuid("Elige una persona") });

export const invitationSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Correo no válido")),
  role_id: z.uuid("Elige un rol"),
});

export const userProfileSchema = z.object({
  full_name: z.string().trim().min(1, "Escribe el nombre").max(120, "Nombre demasiado largo"),
  // Vacío = sin equipo.
  team_id: z.union([z.literal(""), z.uuid("Elige un equipo")]).optional(),
});

export const exchangeRateSchema = z
  .object({
    base_currency: z.enum(CURRENCIES, "Elige la moneda base"),
    quote_currency: z.enum(CURRENCIES, "Elige la moneda destino"),
    rate: z.coerce.number().positive("La tasa debe ser mayor a 0"),
    effective_at: z.iso.date("Fecha no válida"),
  })
  .refine((r) => r.base_currency !== r.quote_currency, "Elige dos monedas distintas");

// Reglas sugeridas de AUTOMATIONS.md que hoy soporta la base (solo crean tareas internas).
export const automationRules = {
  first_contact: { title: "Primer contacto", when: "Al crear una oportunidad, programar una llamada de primer contacto para su dueño." },
  won_handoff: { title: "Entrega a operación", when: "Al ganar una oportunidad, programar la tarea de entrega a operación." },
  owner_change: { title: "Oportunidad reasignada", when: "Al cambiar el dueño, programar una revisión para el nuevo responsable." },
} as const;

export const automationSchema = z.object({
  key: z.enum(Object.keys(automationRules) as [keyof typeof automationRules]),
  enabled: z.preprocess((v) => v === "on", z.boolean()),
  days: z.coerce.number().int("Usa días completos").min(0, "Mínimo 0 días").max(90, "Máximo 90 días"),
});

// Automatizaciones que da de alta el administrador: al entrar a una etapa (de un producto) se programa una tarea.
export const stageAutomationSchema = z.object({
  id: z.preprocess((v) => (v === "" ? undefined : v), z.uuid().optional()),
  stage_id: z.uuid("Elige el producto y la etapa"),
  activity_type: z.enum(Object.keys(activityTypes) as [keyof typeof activityTypes], "Elige el tipo de tarea"),
  subject: z.string().trim().min(2, "Escribe el asunto de la tarea").max(120, "Máximo 120 caracteres"),
  days: z.coerce.number().int("Usa días completos").min(0, "Mínimo 0 días").max(90, "Máximo 90 días"),
  enabled: z.preprocess((v) => v === "on", z.boolean()),
});
