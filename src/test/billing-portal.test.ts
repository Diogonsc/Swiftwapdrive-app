import { describe, expect, it } from "vitest";
import {
  BILLING_PORTAL_RETURN_URL,
  isPortalNotConfiguredError,
} from "../../supabase/functions/_shared/billingPortal";

describe("cancelamento self-service (Stripe Customer Portal)", () => {
  it("volta para Configurações após o portal", () => {
    expect(BILLING_PORTAL_RETURN_URL).toContain("/settings?tab=general");
  });

  it("reconhece portal ainda não ativado na conta Stripe", () => {
    expect(
      isPortalNotConfiguredError(
        "No configuration provided and your customer portal settings have not been configured.",
      ),
    ).toBe(true);
    expect(isPortalNotConfiguredError("The billing portal is not enabled")).toBe(true);
    expect(isPortalNotConfiguredError("No such customer: cus_123")).toBe(false);
    expect(isPortalNotConfiguredError(null)).toBe(false);
    expect(isPortalNotConfiguredError("")).toBe(false);
  });
});
