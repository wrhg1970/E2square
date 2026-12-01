"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical, Pause, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/lib/action-state";
import { sendBulkBatch, sendBulkTest } from "./bulk-actions";

// Manda lote tras lote mientras la pantalla esté abierta; se puede pausar y continuar después.
export function BulkSender({ id, total, sent: sent0, pending: pending0, canSend, canStart }: {
  id: string; total: number; sent: number; pending: number; canSend: boolean; canStart: boolean;
}) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [sent, setSent] = useState(sent0);
  const [pending, setPending] = useState(pending0);
  const [msg, setMsg] = useState<ActionState>(null);
  const [testing, startTest] = useTransition();
  const stop = useRef(false);

  const run = async () => {
    stop.current = false;
    setRunning(true);
    setMsg(null);
    let left = pending;
    while (!stop.current && left > 0) {
      const r = await sendBulkBatch(id);
      left = r.pending;
      setSent((s) => s + r.sent);
      setPending(r.pending);
      if (r.error) { setMsg({ error: r.error }); break; }
      if (r.limitReached) { setMsg({ error: "Llegaste al tope de envíos de hoy. Continúa mañana desde esta misma pantalla." }); break; }
      if (!r.sent && !r.failed) break;
    }
    if (left === 0) setMsg({ success: "Envío terminado." });
    setRunning(false);
    router.refresh();
  };

  const pct = total ? Math.round(((total - pending) / total) * 100) : 0;
  return (
    <div className="space-y-3">
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Avance del envío" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-sm tabular-nums text-muted-foreground">{sent.toLocaleString("es-MX")} enviados · {pending.toLocaleString("es-MX")} pendientes de {total.toLocaleString("es-MX")}</p>
      <div className="flex flex-wrap items-center gap-2">
        {canSend && canStart && pending > 0 && (running
          ? <Button type="button" variant="outline" onClick={() => { stop.current = true; }}><Pause className="size-4" aria-hidden />Pausar</Button>
          : <Button type="button" onClick={run}><Send className="size-4" aria-hidden />{sent ? "Continuar envío" : `Enviar a ${pending.toLocaleString("es-MX")}`}</Button>)}
        {canSend && canStart && (
          <Button type="button" variant="outline" disabled={testing || running}
            onClick={() => startTest(async () => setMsg(await sendBulkTest(id)))}>
            <FlaskConical className="size-4" aria-hidden />{testing ? "Enviando prueba…" : "Enviarme una prueba"}
          </Button>
        )}
        <p role="status" aria-live="polite" className="text-sm">
          {running && <span>Enviando… deja esta pantalla abierta.</span>}
          {!running && msg?.error && <span className="text-red-700">{msg.error}</span>}
          {!running && msg?.success && <span className="text-green-700">{msg.success}</span>}
        </p>
      </div>
    </div>
  );
}
