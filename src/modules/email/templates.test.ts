import { describe, expect, it } from "vitest";
import { audienceArgs, bulkSchema, fillTemplate, gmailComposeUrl, startOfDayMx, templateSchema, withUnsubscribe } from "./templates";

describe("plantillas de correo", () => {
  it("llena variables y acepta sinónimos y espacios", () => {
    const r = fillTemplate("Hola {{contacto}}, {{ nombre_colegio }} y {{contacto_principal}} — {{mi_nombre}}", {
      contacto: "Ana Pérez", nombre_institucion: "Colegio Uno", mi_nombre: "Will",
    });
    expect(r.text).toBe("Hola Ana Pérez, Colegio Uno y Ana Pérez — Will");
    expect(r.missing).toEqual([]);
  });

  it("deja visibles las variables sin dato y avisa cuáles faltan", () => {
    const r = fillTemplate("En {{ciudad}} con {{cargo_contacto}} y {{otra}}", { ciudad: " ", cargo_contacto: null });
    expect(r.text).toBe("En {{ciudad}} con {{cargo_contacto}} y {{otra}}");
    expect(r.missing).toEqual(["Ciudad de la institución", "Puesto del contacto"]);
  });

  it("arma el enlace de Gmail con texto codificado", () => {
    const url = new URL(gmailComposeUrl("ana@uno.mx", "Propuesta & más", "Línea 1\nLínea 2"));
    expect(url.searchParams.get("to")).toBe("ana@uno.mx");
    expect(url.searchParams.get("su")).toBe("Propuesta & más");
    expect(url.searchParams.get("body")).toBe("Línea 1\nLínea 2");
  });

  it("valida la plantilla", () => {
    expect(templateSchema.safeParse({ category: "otra", title: "Hola", subject: "Hola", body: "Hola" }).success).toBe(false);
    expect(templateSchema.safeParse({ category: "proposal", title: " Pr ", subject: "Asunto", body: "Texto" }).success).toBe(true);
  });

  it("en envío masivo deja en blanco lo que falta", () => {
    const r = fillTemplate("Hola {{nombre_contacto}}, saludos a {{ciudad}}.", { nombre_contacto: "Ana" }, true);
    expect(r.text).toBe("Hola Ana, saludos a .");
    expect(r.missing).toEqual(["Ciudad de la institución"]);
  });

  it("agrega siempre la liga de baja al final", () => {
    expect(withUnsubscribe("Texto", "https://crm.x/baja/abc")).toMatch(/Texto\n\n--\n.*https:\/\/crm\.x\/baja\/abc$/);
  });

  it("valida filtros del envío masivo", () => {
    const id = "6f1c1f0e-8f5e-4f62-9d55-2b8f6a1f3c11";
    const ok = bulkSchema.parse({ template_id: id, audience: "contacts", types: ["school"], status: "", country: "mx", owner: "", only_primary: "on" });
    expect(ok).toMatchObject({ country: "MX", status: null, owner: null, only_primary: true, lead_status: null, product: null });
    expect(audienceArgs(ok)).toMatchObject({ p_audience: "contacts", p_types: ["school"], p_country: "MX", p_only_primary: true });
    expect(bulkSchema.safeParse({ template_id: id, audience: "todos" }).success).toBe(false);
    expect(bulkSchema.safeParse({ template_id: "", audience: "leads" }).success).toBe(false);
  });

  it("calcula el inicio del día en Ciudad de México", () => {
    // 2026-11-27 02:00 UTC todavía es 26 de noviembre en CDMX (UTC-6).
    expect(startOfDayMx(new Date("2026-11-27T02:00:00Z")).toISOString()).toBe("2026-11-26T06:00:00.000Z");
    expect(startOfDayMx(new Date("2026-11-27T18:00:00Z")).toISOString()).toBe("2026-11-27T06:00:00.000Z");
  });
});
