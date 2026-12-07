import { describe, expect, it } from "vitest";
import { dataHealth, isAttributableSource, type BiEvent } from "./bi-data";

const booking = (id: string, source: string | null): BiEvent => ({
  id, workspace_id: "w", source_id: "s", event_name: "wash_booking_completed",
  occurred_at: "2026-12-07T10:00:00Z", received_at: "2026-12-07T10:00:01Z",
  external_event_id: id, booking_external_id: id,
  customer_external_id: "c", location_external_id: null, employee_external_id: null,
  service_external_id: null, session_id: null, utm_source: source,
  utm_medium: null, utm_campaign: null, utm_content: null,
  capability: "wash", revenue_cents: 2900, currency: "EUR", metadata: {},
});

describe("BIIZ Data marketing attribution quality", () => {
  it("does not treat ALPHA_NATIVE as marketing attribution", () => {
    expect(isAttributableSource("ALPHA_NATIVE")).toBe(false);
    expect(dataHealth([booking("a", "ALPHA_NATIVE")], 0).attributionRate).toBe(0);
  });
  it("retains real organic/paid sources", () => {
    const h = dataHealth([booking("a", "ALPHA_NATIVE"), booking("b", "instagram")], 0);
    expect(h.noSource).toBe(1);
    expect(h.attributionRate).toBe(50);
  });
  it("does not count the same business booking twice", () => {
    const h = dataHealth([booking("a", "ALPHA_NATIVE"), booking("a2", "instagram")].map((e) => ({...e, booking_external_id: "same"})), 0);
    expect(h.duplicates).toBe(1);
  });
  it("recognizes missing and unknown labels", () => {
    expect(isAttributableSource(null)).toBe(false);
    expect(isAttributableSource(" unknown ")).toBe(false);
    expect(isAttributableSource("direct")).toBe(true);
  });
});
