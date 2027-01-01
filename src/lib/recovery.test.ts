import { describe, expect, it } from "vitest";
import {
  canonicalVaultInput,
  createCandidateRecord,
  validateTimelockedVaultInput,
} from "./recovery";

describe("timelocked vault input", () => {
  it("requires an owner and valid integer constraints", () => {
    expect(validateTimelockedVaultInput({ owner: "", unlockHeight: "0", maxFee: "-1" })).toHaveLength(3);
  });

  it("accepts valid public parameters", () => {
    expect(validateTimelockedVaultInput({
      owner: "o1examplepublicowner",
      unlockHeight: "446900",
      maxFee: "250",
    })).toEqual([]);
  });

  it("keeps u64 values exact without passing through JavaScript Number", () => {
    expect(validateTimelockedVaultInput({
      owner: "o1examplepublicowner",
      unlockHeight: "18446744073709551615",
      maxFee: "18446744073709551615",
    })).toEqual([]);
  });

  it("rejects values beyond u64 and non-canonical decimals", () => {
    expect(validateTimelockedVaultInput({
      owner: "o1examplepublicowner",
      unlockHeight: "18446744073709551616",
      maxFee: "01",
    })).toHaveLength(2);
  });

  it("canonicalizes equivalent owner whitespace", () => {
    const a = canonicalVaultInput({ owner: " owner ", unlockHeight: "10", maxFee: "2" });
    const b = canonicalVaultInput({ owner: "owner", unlockHeight: "10", maxFee: "2" });
    expect(a).toBe(b);
  });

  it("creates an explicitly unverified draft record", () => {
    const record = createCandidateRecord(
      { owner: "owner", unlockHeight: "10", maxFee: "2" },
      "local-test-id",
      "2027-01-01T00:00:00.000Z",
    );
    expect(record.status).toBe("draft");
    expect(record.schema).toBe("relatch.candidate.v1");
    expect(record.notice).toContain("not a reconstructed opening");
  });

  it("rejects invalid data even if called without the UI", () => {
    expect(() => createCandidateRecord(
      { owner: "owner", unlockHeight: "0", maxFee: "2" },
      "local-test-id",
    )).toThrow();
  });
});
