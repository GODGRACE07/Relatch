export interface TimelockedVaultInput {
  owner: string;
  unlockHeight: number;
  maxFee: number;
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

export function validateTimelockedVaultInput(input: TimelockedVaultInput): string[] {
  const errors: string[] = [];
  if (!input.owner.trim()) errors.push("Enter the known public owner address.");
  if (!Number.isSafeInteger(input.unlockHeight) || input.unlockHeight <= 0) {
    errors.push("Unlock height must be a positive whole number.");
  }
  if (!Number.isSafeInteger(input.maxFee) || input.maxFee < 0) {
    errors.push("Maximum fee must be a non-negative whole number.");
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
