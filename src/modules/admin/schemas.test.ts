import { describe, expect, it } from "vitest";
import { automationSchema, stageAutomationSchema, companySchema, invitationSchema, officeSchema, userProfileSchema } from "./schemas";

const uuid = "3f1c2a8e-9b7d-4c1e-8a2b-1d2e3f4a5b6c";

describe("admin schemas", () => {
  it("normaliza país y RFC vacío", () => {
    expect(companySchema.parse({ legal_name: " E2 Square SA ", tax_id: "", country_code: "mx" })).toEqual({
      legal_name: "E2 Square SA",
      tax_id: null,
      country_code: "MX",
    });
  });

  it("rechaza país inválido", () => {
    expect(companySchema.safeParse({ legal_name: "E2", tax_id: "", country_code: "MEX" }).success).toBe(false);
  });

  it("oficina: unidad opcional y zona horaria IANA", () => {
    const base = { name: "CDMX", company_id: uuid, business_unit_id: "", country_code: "MX" };
    expect(officeSchema.parse({ ...base, timezone: "America/Mexico_City" }).business_unit_id).toBeNull();
    expect(officeSchema.safeParse({ ...base, timezone: "Mexico/Inventada" }).success).toBe(false);
  });

  it("usuario: nombre obligatorio y equipo opcional", () => {
    expect(userProfileSchema.parse({ full_name: " Ana López ", team_id: "" })).toEqual({ full_name: "Ana López", team_id: "" });
    expect(userProfileSchema.safeParse({ full_name: "  " }).success).toBe(false);
    expect(userProfileSchema.safeParse({ full_name: "Ana", team_id: "x" }).success).toBe(false);
  });

  it("invitación normaliza el correo", () => {
    expect(invitationSchema.parse({ email: " Ana@Colegio.MX ", role_id: uuid }).email).toBe("ana@colegio.mx");
  });
});

describe("automationSchema", () => {
  it("lee la casilla y limita los días", () => {
    expect(automationSchema.parse({ key: "first_contact", enabled: "on", days: "1" })).toEqual({ key: "first_contact", enabled: true, days: 1 });
    expect(automationSchema.parse({ key: "won_handoff", days: "0" }).enabled).toBe(false);
    expect(automationSchema.safeParse({ key: "first_contact", days: "91" }).success).toBe(false);
    expect(automationSchema.safeParse({ key: "otra", days: "1" }).success).toBe(false);
  });
});

describe("stageAutomationSchema", () => {
  const base = { id: "", stage_id: uuid, activity_type: "follow_up", subject: "  Seguimiento a propuesta ", days: "3" };
  it("alta: sin id, recorta el asunto y lee la casilla", () => {
    expect(stageAutomationSchema.parse({ ...base, enabled: "on" })).toEqual({
      id: undefined, stage_id: uuid, activity_type: "follow_up", subject: "Seguimiento a propuesta", days: 3, enabled: true,
    });
    expect(stageAutomationSchema.parse(base).enabled).toBe(false);
  });
  it("exige etapa, tipo válido, asunto y días entre 0 y 90", () => {
    expect(stageAutomationSchema.safeParse({ ...base, stage_id: "" }).success).toBe(false);
    expect(stageAutomationSchema.safeParse({ ...base, activity_type: "sms" }).success).toBe(false);
    expect(stageAutomationSchema.safeParse({ ...base, subject: " " }).success).toBe(false);
    expect(stageAutomationSchema.safeParse({ ...base, days: "91" }).success).toBe(false);
  });
});
