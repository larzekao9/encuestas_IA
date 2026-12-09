import { describe, expect, it } from "vitest";
import { orderLabel } from "@/lib/order-code";

describe("orderLabel", () => {
  it("rellena con ceros", () => {
    expect(orderLabel(7)).toBe("PED-0007");
    expect(orderLabel(12345)).toBe("PED-12345");
  });
});
