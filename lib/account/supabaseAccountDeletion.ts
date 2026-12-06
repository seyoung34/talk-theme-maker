import { createAdminClient } from "@/lib/supabase/server";
import { fetchEngine, getEngineConfig, getEngineHeaders } from "@/lib/theme/server/aiEngineProxy";
import { deleteAccount, type AccountDeletionRepository, type AccountDeletionResult } from "@/lib/account/deleteAccount";

export async function deleteSupabaseAccount(userId: string): Promise<AccountDeletionResult> {
  const admin = createAdminClient();

  const repository: AccountDeletionRepository = {
    async isAdmin(candidateUserId) {
      const { data, error } = await admin
        .from("admin_profiles")
        .select("user_id")
        .eq("user_id", candidateUserId)
        .maybeSingle();
      return { value: Boolean(data), error };
    },
    async hasPendingExport(candidateUserId) {
      const { data, error } = await admin
        .from("export_jobs")
        .select("id")
        .eq("user_id", candidateUserId)
        .eq("status", "pending")
        .limit(1)
        .maybeSingle();
      return { value: Boolean(data), error };
    },
    async hasPendingPayment(candidateUserId) {
      const { data, error } = await admin
        .from("payments")
        .select("id")
        .eq("user_id", candidateUserId)
        .eq("status", "pending")
        .limit(1)
        .maybeSingle();
      return { value: Boolean(data), error };
    },
    async hasBillingHold(candidateUserId) {
      const { data, error } = await admin
        .from("credit_balances")
        .select("user_id")
        .eq("user_id", candidateUserId)
        .eq("billing_hold", true)
        .maybeSingle();
      return { value: Boolean(data), error };
    },
    async deleteEngineData(candidateUserId) {
      // Avoid deleting engine data for a withdrawal the DB already must reject.
      const pending = await admin.from("generation_jobs").select("id")
        .eq("user_id", candidateUserId).in("status", ["reserved", "running", "reconciling"])
        .limit(1).maybeSingle();
      if (pending.error) return { error: { code: "ENGINE_DELETION_PREFLIGHT_FAILED" } };
      if (pending.data) return { conflict: true, error: null };
      const { baseUrl } = getEngineConfig();
      if (!baseUrl) {
        // An invalid or partial configuration must not silently bypass cleanup.
        if (!process.env.TALKTHEME_ENGINE_URL?.trim() && !process.env.ENGINE_API_TOKEN?.trim()) {
          const { data, error } = await admin.from("generation_jobs").select("id")
            .eq("user_id", candidateUserId).limit(1).maybeSingle();
          if (!error && !data) return { error: null };
        }
        return { error: { code: "ENGINE_DELETION_UNAVAILABLE" } };
      }
      try {
        const response = await fetchEngine(`${baseUrl}/api/engine/owners/${encodeURIComponent(candidateUserId)}`, {
          method: "DELETE", headers: await getEngineHeaders(candidateUserId), cache: "no-store",
        });
        // Do not propagate the upstream body, URL, or authentication errors to logs.
        await response.body?.cancel();
        if (response.status === 409) return { conflict: true, error: null };
        if (response.status !== 200 && response.status !== 204) return { error: { code: "ENGINE_DELETION_FAILED", status: response.status } };
        // Owner deletion is idempotent: retry safely if the subsequent DB RPC fails.
        return { error: null };
      } catch {
        return { error: { code: "ENGINE_DELETION_FAILED" } };
      }
    },
    async prepareServiceDataDeletion(candidateUserId) {
      const { error } = await admin.rpc("prepare_account_deletion", {
        p_user_id: candidateUserId,
      });
      return { error };
    },
    async deleteAuthUser(candidateUserId) {
      const { error } = await admin.auth.admin.deleteUser(candidateUserId);
      return { error };
    },
    async completeDeletionAudit(candidateUserId) {
      const { error } = await admin.rpc("complete_account_deletion", {
        p_user_id: candidateUserId,
      });
      return { error };
    },
  };

  return deleteAccount(userId, repository);
}
