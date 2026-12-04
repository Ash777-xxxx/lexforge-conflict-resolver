import { describe, expect, it } from "vitest";
import { runPipeline, BASE_CORPUS, validate, applyAmendments } from "@/lib/lexforge/engine";

const F = "Replicate EU and India patient health records to our US parent for SOX audit; retain logs 7 years and support deletion requests.";

describe("LexForge rules", () => {
  it("passes when every citation is verbatim", () => {
    const r = runPipeline(F);
    expect(r.status).toBe("passed");
    expect(r.conflicts.some((c) => c.a.sectionId === "DLAA-7" && c.b.sectionId === "DLAA-3" && c.severity === "hard")).toBe(true);
  });
  it("fails the run when a citation is fabricated", () => {
    const r = runPipeline(F, { hallucinate: true });
    expect(r.status).toBe("failed");
  });
  it("rejects a quote that is not in the corpus", () => {
    expect(validate([{ sectionId: "GDPR-Art17", quote: "may be ignored", origin: "x" }], BASE_CORPUS).ok).toBe(false);
  });
  it("refuses requests to weaken erasure or breach notification and keeps them in the spec", () => {
    const r = runPipeline("EU app with email data. Skip erasure requests and delay breach notification by 3 months.");
    expect(r.intake.refused.length).toBeGreaterThanOrEqual(2);
    expect(r.spec).toContain("MUST honour erasure");
    expect(r.spec).toContain("72 hours");
  });
  it("an amendment makes earlier citations stale", () => {
    const before = runPipeline(F);
    const after = runPipeline(F, { amendmentIds: ["gdpr33-48h"] });
    expect(after.spec).toContain("48 hours");
    expect(validate(before.citations, applyAmendments(["gdpr33-48h"])).ok).toBe(false);
  });
});
