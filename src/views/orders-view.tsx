import Link from "next/link";
import type { OrderDetail } from "@/models/order.model";
import { formatDate, ORDER_STATUS, SURVEY_STATUS } from "./labels";
import { ActionForm, Submit, type FormAction } from "./ui";

const isRecent = (date: Date | null) => !!date && Date.now() - date.getTime() < 86_400_000;

export function OrdersView({ orders, changeStatus, simulator }: {
  orders: OrderDetail[];
  changeStatus: FormAction;
  simulator: boolean;
}) {
  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-bold">Pedidos</h1>
        <Link href="/pedidos/nuevo" className="rounded bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white">Nuevo pedido</Link>
      </div>
      <div className="overflow-x-auto rounded border border-stone-200 bg-white">
        <table className="table">
          <thead>
            <tr><th>Pedido</th><th>Cliente</th><th>Productos</th><th>Repartidor</th><th>Estado</th><th>Encuesta</th><th>Acciones</th></tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id}>
                <td>{order.code}<div className="text-xs text-stone-500">{formatDate(order.createdAt)}</div></td>
                <td>{order.customer.name}{!order.customer.whatsappOptIn && <div className="text-xs text-red-700">Sin consentimiento</div>}</td>
                <td>{order.items.map((i) => <div key={i.id}>{i.quantity} × {i.product.name}</div>)}</td>
                <td>{order.deliveryPerson?.name ?? "—"}</td>
                <td>{ORDER_STATUS[order.status]}</td>
                <td>
                  {order.survey ? (
                    simulator
                      ? <Link href={`/simulador/${order.survey.id}`} className="underline">{SURVEY_STATUS[order.survey.status]}</Link>
                      : SURVEY_STATUS[order.survey.status]
                  ) : "—"}
                </td>
                <td>
                  <div className="flex flex-col gap-1">
                    {order.status === "PENDING" && (
                      <ActionForm action={changeStatus}>
                        <input type="hidden" name="orderId" value={order.id} />
                        <input type="hidden" name="status" value="IN_TRANSIT" />
                        <Submit variant="plain">En camino</Submit>
                      </ActionForm>
                    )}
                    {/* El botón queda visible tras entregar: repetirlo no duplica la encuesta */}
                    {order.status !== "DELIVERED" || isRecent(order.deliveredAt) ? (
                      <ActionForm action={changeStatus}>
                        <input type="hidden" name="orderId" value={order.id} />
                        <input type="hidden" name="status" value="DELIVERED" />
                        <Submit>Entregado</Submit>
                      </ActionForm>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
