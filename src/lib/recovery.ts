export interface TimelockedVaultInput {
  owner: string;
  unlockHeight: string;
  maxFee: string;
}

export interface CandidateRecord {
  schema: "relatch.candidate.v1";
  template: "timelocked_vault";
  status: "draft";
  input: TimelockedVaultInput;
  createdAt: string;
  recordId: string;
  notice: string;
}

const U64_MAX = (1n << 64n) - 1n;

function parseU64(value: string, field: string): bigint | null {
  if (!/^(0|[1-9][0-9]*)$/.test(value)) return null;
  const parsed = BigInt(value);
  if (parsed > U64_MAX) return null;
  return parsed;
}

export function validateTimelockedVaultInput(input: TimelockedVaultInput): string[] {
  const errors: string[] = [];
  if (!input.owner.trim()) errors.push("Enter the known public owner address.");
  const unlockHeight = parseU64(input.unlockHeight, "unlockHeight");
  if (unlockHeight === null || unlockHeight === 0n) {
    errors.push("Unlock height must be a canonical positive u64 decimal string.");
  }
  if (parseU64(input.maxFee, "maxFee") === null) {
    errors.push("Maximum fee must be a canonical u64 decimal string in μNOID.");
  }
  return errors;
}

export function canonicalVaultInput(input: TimelockedVaultInput): string {
  return JSON.stringify({
    template: "timelocked_vault",
    owner: input.owner.trim(),
    unlockHeight: input.unlockHeight,
    maxFee: input.maxFee,
  });
}

export function createCandidateRecord(
  input: TimelockedVaultInput,
  recordId: string,
  createdAt = new Date().toISOString(),
): CandidateRecord {
  const errors = validateTimelockedVaultInput(input);
  if (errors.length) throw new Error(errors.join(" "));
  if (!recordId.trim()) throw new Error("A local record identifier is required.");

  return {
    schema: "relatch.candidate.v1",
    template: "timelocked_vault",
    status: "draft",
    input: {
      owner: input.owner.trim(),
      unlockHeight: input.unlockHeight,
      maxFee: input.maxFee,
    },
    createdAt,
    recordId,
    notice:
      "This is a local parameter draft only. It is not a reconstructed opening, a verified commitment, or evidence of a funded instance.",
  };
}
