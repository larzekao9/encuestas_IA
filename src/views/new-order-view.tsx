import type { OrderOptions } from "@/models/order.model";
import { ActionForm, Submit, type FormAction } from "./ui";

export function NewOrderView({ options, action }: { options: OrderOptions; action: FormAction }) {
  return (
    <>
      <h1 className="mb-4 text-xl font-bold">Nuevo pedido</h1>
      <ActionForm action={action} className="max-w-xl space-y-4">
        <fieldset className="card space-y-2">
          <legend className="font-semibold">Cliente</legend>
          <label className="block text-sm">Cliente registrado
            <select name="customerId" className="input">
              <option value="">— Registrar uno nuevo —</option>
              {options.customers.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.phone})</option>)}
            </select>
          </label>
          <p className="text-xs text-stone-500">Si registra uno nuevo, complete estos datos:</p>
          <label className="block text-sm">Nombre<input name="name" className="input" /></label>
          <label className="block text-sm">WhatsApp<input name="phone" placeholder="+59171234567" className="input" /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="optIn" /> El cliente aceptó recibir WhatsApp</label>
        </fieldset>
        <fieldset className="card space-y-2">
          <legend className="font-semibold">Productos</legend>
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex items-end gap-2">
              <label className="flex-1 text-sm">{row === 0 ? "Producto (la encuesta pregunta por cada uno)" : "Otro producto (opcional)"}
                <select name="productId" required={row === 0} className="input">
                  <option value="">—</option>
                  {options.products.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.category.name}</option>)}
                </select>
              </label>
              <label className="w-24 text-sm">Cantidad<input name="quantity" type="number" min={1} defaultValue={1} className="input" /></label>
            </div>
          ))}
        </fieldset>
        <label className="block text-sm">Repartidor
          <select name="deliveryPersonId" required className="input">
            {options.deliveryPeople.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        <Submit>Crear pedido</Submit>
      </ActionForm>
    </>
  );
}
