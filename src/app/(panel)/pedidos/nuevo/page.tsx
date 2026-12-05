import { createOrder } from "@/app/actions/orders";
import { requireUser } from "@/app/auth";
import { getContainer } from "@/lib/container";
import { NewOrderView } from "@/views/new-order-view";

export default async function Page() {
  await requireUser();
  return <NewOrderView options={await getContainer().orders.options()} action={createOrder} />;
}
