// Worker ID checks on the server: the worker asks, staff decide.
import { api } from "@/lib/api";
import type { ClientModule } from "@/lib/modules";
import type { VerificationRow, WorkerVerification } from "@/lib/store";

export const verificationModule: ClientModule = {
  name: "verification",
  apply(state, x) {
    const v = (x as { verification: WorkerVerification | null }).verification;
    return { ...state, verification: v };
  },
  applyAdmin(state, data) {
    const rows = (data as { verifications: VerificationRow[] }).verifications;
    return { ...state, adminVerifications: rows };
  },
  send(a, ctx) {
    switch (a.type) {
      case "submitVerification":
        return api("/me/verification", {
          body: { idType: a.idType, idNumber: a.idNumber, nameOnId: a.nameOnId, image: a.image },
        }).then(() => true);
      case "decideVerification":
        if (!ctx.admin) return undefined;
        return api(`/admin/verifications/${a.id}/decide`, {
          body: { decision: a.decision, note: a.note },
          admin: true,
        }).then(() => true);
      default:
        return undefined;
    }
  },
};
