/** Org mail sandbox hooks (under `/dashboard`). */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getEmailSandboxCopyFn,
  getEmailSandboxFn,
  setEmailSandboxFn,
} from "@/lib/email-sandbox.functions";
import { useActiveOrg } from "@/lib/people/hooks";
import type { EmailSandbox } from "./model";

const key = (orgId: string) => ["email-sandbox", orgId] as const;

export function useEmailSandbox(enabled: boolean) {
  const { orgId } = useActiveOrg();
  return useQuery({
    queryKey: key(orgId),
    queryFn: () => getEmailSandboxFn(),
    enabled: enabled && Boolean(orgId),
  });
}

export function useSetEmailSandbox() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: EmailSandbox) => setEmailSandboxFn({ data }),
    onSuccess: (value) => qc.setQueryData(key(orgId), value),
  });
}

export function useEmailSandboxCopy(id: string | null) {
  const { orgId } = useActiveOrg();
  return useQuery({
    queryKey: ["email-sandbox", orgId, "copy", id] as const,
    queryFn: () => getEmailSandboxCopyFn({ data: { id: id ?? "" } }),
    enabled: Boolean(orgId && id),
    // Each fetch writes `email_outbox.sandbox_copy_viewed`: only when the copy opens.
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}
