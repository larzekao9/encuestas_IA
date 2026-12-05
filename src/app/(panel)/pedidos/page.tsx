import { changeStatus } from "@/app/actions/orders";
import { requireUser } from "@/app/auth";
import { getContainer } from "@/lib/container";
import { OrdersView } from "@/views/orders-view";

export default async function Page() {
  await requireUser();
  const { orders, surveys } = getContainer();
  await surveys.expireStale();
  return <OrdersView orders={await orders.list()} changeStatus={changeStatus} />;
}
