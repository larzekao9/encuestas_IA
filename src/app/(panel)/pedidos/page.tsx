import { changeStatus } from "@/app/actions/orders";
import { requireUser } from "@/app/auth";
import { getContainer } from "@/lib/container";
import { OrdersView } from "@/views/orders-view";

export default async function Page() {
  await requireUser();
  const { orders, surveys, config } = getContainer();
  await surveys.expireStale();
  return <OrdersView orders={await orders.list()} changeStatus={changeStatus} simulator={config.WHATSAPP_PROVIDER === "mock"} />;
}
