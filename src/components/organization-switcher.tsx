import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronsUpDown } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { switchOrganizationFn } from "@/lib/auth.functions";
import { useT } from "@/lib/i18n";

type Membership = { organizationId: string; organizationName: string };

/**
 * Company name in the sidebar; with more than one membership it opens a menu to
 * switch the active organization (server-validated, stored in the huma-org cookie).
 */
export function OrganizationSwitcher({
  memberships,
  activeOrganizationId,
  label,
}: {
  memberships: Membership[];
  activeOrganizationId: string | null;
  label: string;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const [switching, setSwitching] = useState(false);

  if (memberships.length <= 1) {
    return <span className="truncate text-sm font-semibold">{label}</span>;
  }

  const onSelect = async (organizationId: string) => {
    if (organizationId === activeOrganizationId || switching) return;
    setSwitching(true);
    try {
      const res = await switchOrganizationFn({ data: { organizationId } });
      if (!res.ok) throw new Error("switch rejected");
      queryClient.clear();
      // Full reload: every loader, cache and client store re-reads for the new org.
      window.location.assign("/dashboard");
    } catch {
      setSwitching(false);
      toast.error(t("shell.switchOrganizationError"));
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={switching}
        aria-label={t("shell.switchOrganization")}
        className="flex min-w-0 flex-1 items-center gap-1 rounded-md px-1 py-0.5 text-left transition-colors hover:bg-muted disabled:opacity-60"
      >
        <span className="truncate text-sm font-semibold">{label}</span>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel>{t("shell.switchOrganization")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {memberships.map((m) => (
          <DropdownMenuItem key={m.organizationId} onSelect={() => void onSelect(m.organizationId)}>
            <span className="flex-1 truncate">{m.organizationName}</span>
            {m.organizationId === activeOrganizationId && <Check className="h-4 w-4" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
