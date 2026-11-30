import { api } from "./api.js";

export const INTENT = "unipars.regenerateIntent"; // що згенерувати після оплати

export async function startRegeneration(submissionId, options) {
  return api(`/submissions/${submissionId}/regenerate`, { method: "POST", body: options });
}
