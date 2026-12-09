import Link from "next/link";
import { orderLabel } from "@/lib/order-code";
import type { AlertDetail } from "@/models/alert.model";
import { productNames } from "@/services/survey-form";
import { Conversation } from "./conversation";
import { ALERT_STATUS, formatDate, SEVERITY } from "./labels";
import { ActionForm, Submit, type FormAction } from "./ui";

export function AlertsView({ alerts }: { alerts: AlertDetail[] }) {
  return (
    <>
      <h1 className="mb-4 text-xl font-bold">Alertas</h1>
      {alerts.length === 0 && <p className="card">No hay alertas.</p>}
      <div className="overflow-x-auto rounded border border-stone-200 bg-white">
        <table className="table">
          <thead><tr><th>Fecha</th><th>Cliente</th><th>Producto</th><th>Motivo</th><th>Estado</th><th>Responsable</th></tr></thead>
          <tbody>
            {alerts.map((a) => (
              <tr key={a.id}>
                <td><Link href={`/alertas/${a.id}`} className="underline">{formatDate(a.createdAt)}</Link></td>
                <td>{a.survey.order.customer.name}</td>
                <td>{productNames(a.survey)}</td>
                <td>{a.reason}</td>
                <td>{ALERT_STATUS[a.status]}</td>
                <td>{a.assignee?.name ?? "Sin asignar"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function AlertDetailView({ alert, users, action }: {
  alert: AlertDetail;
  users: { id: string; name: string }[];
  action: FormAction;
}) {
  const { survey } = alert;
  return (
    <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
      <section className="space-y-3">
        <h1 className="text-lg font-bold">Alerta · {survey.order.customer.name}</h1>
        <p className="text-sm">
          {orderLabel(survey.order.number)} · {productNames(survey)} · {survey.order.customer.phone}
          {survey.analysis && ` · Gravedad ${SEVERITY[survey.analysis.severity].toLowerCase()}`}
        </p>
        <p className="card text-sm"><strong>Motivo:</strong> {alert.reason}</p>
        <div className="rounded-lg bg-stone-200 p-3"><Conversation messages={survey.messages} /></div>
      </section>
      <ActionForm action={action} className="card h-fit space-y-3 text-sm">
        <input type="hidden" name="id" value={alert.id} />
        <label className="block">Estado
          <select name="status" defaultValue={alert.status} className="input">
            {Object.entries(ALERT_STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="block">Responsable
          <select name="assigneeId" defaultValue={alert.assigneeId ?? ""} className="input">
            <option value="">Sin asignar</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </label>
        <label className="block">Notas<textarea name="notes" rows={4} defaultValue={alert.notes ?? ""} className="input" /></label>
        <Submit>Guardar</Submit>
      </ActionForm>
    </div>
  );
}
