import { describe, expect, it } from "vitest";
import { createToken, readToken, REMEMBER_SECONDS, SESSION_SECONDS } from "@/lib/session";

describe("sesión", () => {
  const secret = "x".repeat(32);

  it("acepta un token propio y rechaza alterados o vencidos", () => {
    const token = createToken("u1", secret, 0);
    expect(readToken(token, secret, 1)).toBe("u1");
    expect(readToken(token.replace("u1", "u2"), secret, 1)).toBeNull();
    expect(readToken(token, "y".repeat(32), 1)).toBeNull();
    expect(readToken(token, secret, SESSION_SECONDS * 1000 + 1)).toBeNull();
  });

  it("con recordar, la sesión dura 30 días", () => {
    const token = createToken("u1", secret, 0, REMEMBER_SECONDS);
    expect(readToken(token, secret, SESSION_SECONDS * 1000 + 1)).toBe("u1");
    expect(readToken(token, secret, REMEMBER_SECONDS * 1000 + 1)).toBeNull();
  });
});
