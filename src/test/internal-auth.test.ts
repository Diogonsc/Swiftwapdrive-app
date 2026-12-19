import { describe, expect, it } from "vitest";
import { isInternalRequest, timingSafeEqual } from "../../supabase/functions/_shared/internalAuth";

const headers = (map: Record<string, string>) => ({
  get: (name: string) => map[name.toLowerCase()] ?? null,
});

describe("isInternalRequest", () => {
  const env = { internalSecret: "segredo-interno-atual", serviceRoleKey: "service-role-atual" };

  it("aceita x-internal-secret correto (trigger via Vault)", () => {
    expect(isInternalRequest(headers({ "x-internal-secret": "segredo-interno-atual" }), env)).toBe(true);
  });

  it("aceita Bearer com segredo interno ou service role atual", () => {
    expect(isInternalRequest(headers({ authorization: "Bearer segredo-interno-atual" }), env)).toBe(true);
    expect(isInternalRequest(headers({ authorization: "Bearer service-role-atual" }), env)).toBe(true);
  });

  it("recusa chave antiga rotacionada e ausência de credencial", () => {
    expect(isInternalRequest(headers({ authorization: "Bearer service-role-antiga" }), env)).toBe(false);
    expect(isInternalRequest(headers({}), env)).toBe(false);
    expect(isInternalRequest(headers({ "x-internal-secret": "errado" }), env)).toBe(false);
  });

  it("recusa tudo quando segredo não está configurado", () => {
    expect(isInternalRequest(headers({ "x-internal-secret": "qualquer" }), {})).toBe(false);
    expect(isInternalRequest(headers({ authorization: "Bearer qualquer" }), { internalSecret: "", serviceRoleKey: "" })).toBe(false);
  });
});

describe("timingSafeEqual", () => {
  it("compara sem aceitar prefixo", () => {
    expect(timingSafeEqual("abc", "abc")).toBe(true);
    expect(timingSafeEqual("abc", "abcd")).toBe(false);
    expect(timingSafeEqual("", "")).toBe(false);
  });
});
