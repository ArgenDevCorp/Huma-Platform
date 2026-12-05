import type React from "react";
import { AlertTriangle, CheckCircle2, Clock, FileCheck2, Loader2, X, XCircle } from "lucide-react";
import type { DocumentStatus } from "@/lib/files/types";
import { useT } from "@/lib/i18n";

const STYLE = {
  pending: { bg: "#E8FD65", fg: "#3A1747", icon: <Clock className="h-3 w-3" /> },
  expired: { bg: "#FF9EC7", fg: "#3A1747", icon: <AlertTriangle className="h-3 w-3" /> },
  signed: { bg: "#A9C9EE", fg: "#3A1747", icon: <CheckCircle2 className="h-3 w-3" /> },
  evidence_pending: {
    bg: "#A9C9EE",
    fg: "#3A1747",
    icon: <Loader2 className="h-3 w-3 animate-spin" />,
  },
  signed_offline: { bg: "#A9C9EE", fg: "#3A1747", icon: <FileCheck2 className="h-3 w-3" /> },
  declined: { bg: "#FFD3C2", fg: "#7A1F00", icon: <XCircle className="h-3 w-3" /> },
  cancelled: { bg: "#EFEDE4", fg: "#6E5A78", icon: <X className="h-3 w-3" /> },
} as const satisfies Record<DocumentStatus, { bg: string; fg: string; icon: React.ReactNode }>;

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  const { t } = useT();
  const c = STYLE[status];
  return (
    <span
      className="inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-[11px] font-semibold"
      style={{ background: c.bg, color: c.fg }}
    >
      {c.icon} {t(`documents.b6.status.${status}`)}
    </span>
  );
}
