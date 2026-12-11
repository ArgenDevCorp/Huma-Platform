import { createFileRoute, useRouteContext } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Repeat2,
} from "lucide-react";
import { PortalCard, PortalPageHeader } from "@/components/portal/portal-card";
import { PersonAvatar } from "@/components/portal/person-avatar";
import { dayInYear } from "@/lib/portal/home";
import { toast } from "sonner";
import {
  DateRange,
  formatDay,
  HalfDayNote,
  PreviewBlock,
  TeamAround,
} from "@/components/absence-requests/request-bits";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { CoverageImpact } from "@/components/coverage/coverage-impact";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DateInput } from "@/components/date-input";
import { Input } from "@/components/ui/input";
import { dateBoundsError } from "@/lib/date-bounds";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { delegateCandidatesFn } from "@/lib/absence-requests.functions";
import {
  useApprovalContext,
  useDecideAsApprover,
  useEndMyDelegation,
  useErrorToast,
  useMyApprovals,
  useMyDelegations,
  useMyTeam,
  useSetMyDelegation,
} from "@/lib/absence-requests/hooks";
import { approvalContextQuery } from "@/lib/absence-requests/queries";
import type { ApprovalItem } from "@/lib/absence-requests/types";
import { useRequestCoverage } from "@/lib/coverage/hooks";
import { needsApprovalConfirmation } from "@/lib/coverage/impact";
import { requestCoverageQueryOptions } from "@/lib/coverage/queries";
import { translate, useT } from "@/lib/i18n";
import { humaHead } from "@/lib/page-head";
import { usePortalMe } from "@/lib/portal/hooks";

export const Route = createFileRoute("/portal/team")({
  head: () =>
    humaHead(translate("absenceRequests.meta.team"), translate("absenceRequests.meta.team")),
  component: PortalTeam,
});

function PortalTeam() {
  const { t } = useT();
  const { portalOrgId } = useRouteContext({ from: "/portal" });
  const orgId = portalOrgId ?? "";
  const me = usePortalMe(orgId);
  const [delegateOpen, setDelegateOpen] = useState(false);
  const visible =
    !!me.data && (me.data.hasReports || me.data.pendingApprovals > 0 || me.data.delegatedToMe);
  if (me.isPending) return <p className="text-sm text-muted-foreground">{t("portal.loading")}</p>;
  if (!visible) {
    return <p className="text-sm text-muted-foreground">{t("absenceRequests.team.noPending")}</p>;
  }
  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <PortalPageHeader
        title={t("absenceRequests.team.title")}
        subtitle={t("portalUx.team.subtitle")}
      />
      <Approvals orgId={orgId} />
      {me.data?.hasReports && <TeamCalendar orgId={orgId} />}
      <PortalCard
        id="team-delegate"
        icon={Repeat2}
        title={t("portalUx.team.delegate")}
        action={
          <Button
            variant="ghost"
            size="sm"
            className="min-h-11"
            aria-expanded={delegateOpen}
            aria-controls="team-delegate-body"
            onClick={() => setDelegateOpen((v) => !v)}
          >
            {delegateOpen ? t("portalUx.team.hide") : t("portalUx.team.show")}
            <ChevronDown
              aria-hidden
              className={`h-4 w-4 transition-transform motion-reduce:transition-none ${delegateOpen ? "rotate-180" : ""}`}
            />
          </Button>
        }
      >
        {delegateOpen ? (
          <div id="team-delegate-body">
            <Delegations orgId={orgId} canDelegate={me.data?.hasReports === true} />
          </div>
        ) : (
          <p id="team-delegate-body" className="text-sm text-muted-foreground">
            {t("portalUx.team.delegateHint")}
          </p>
        )}
      </PortalCard>
    </section>
  );
}

function Approvals({ orgId }: { orgId: string }) {
  const { t } = useT();
  const qc = useQueryClient();
  const list = useMyApprovals(orgId);
  const decide = useDecideAsApprover(orgId);
  const onError = useErrorToast();
  const [open, setOpen] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<ApprovalItem | null>(null);
  const [comment, setComment] = useState("");
  const [over, setOver] = useState<{
    item: ApprovalItem;
    days: number | null;
    coverage: boolean;
  } | null>(null);

  const run = async (item: ApprovalItem, decision: "approve" | "reject", text?: string) => {
    try {
      await decide.mutateAsync({
        id: item.requestId,
        decision,
        version: item.version,
        comment: text?.trim() || undefined,
      });
      toast.success(
        t(
          decision === "approve"
            ? "absenceRequests.team.approved"
            : "absenceRequests.team.rejected",
        ),
      );
    } catch (e) {
      onError(e);
    }
  };

  const approve = async (item: ApprovalItem) => {
    // B18 T6b: the coverage check never blocks; if it fails, approve without that reason.
    const coverage =
      item.kind === "request"
        ? qc
            .fetchQuery(requestCoverageQueryOptions(orgId, item.requestId, "portal"))
            .catch(() => null)
        : Promise.resolve(null);
    try {
      const [ctx, impact] = await Promise.all([
        qc.fetchQuery(approvalContextQuery(orgId, item.requestId)),
        coverage,
      ]);
      const exceeds = !!ctx.preview?.exceeds;
      const covers = needsApprovalConfirmation(impact);
      if (exceeds || covers) {
        setOver({
          item,
          days: exceeds ? (ctx.preview?.availableAfter ?? 0) : null,
          coverage: covers,
        });
        return;
      }
    } catch (e) {
      onError(e);
      return;
    }
    await run(item, "approve");
  };

  return (
    <PortalCard id="team-approvals" icon={Inbox} title={t("absenceRequests.team.toApprove")}>
      {list.isPending ? (
        <p className="text-sm text-muted-foreground">{t("portal.loading")}</p>
      ) : list.isError ? (
        <div className="text-sm">
          <p>{t("absenceRequests.loadError")}</p>
          <Button size="sm" variant="outline" className="mt-2" onClick={() => void list.refetch()}>
            {t("absenceRequests.retry")}
          </Button>
        </div>
      ) : (list.data ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("absenceRequests.team.noPending")}</p>
      ) : (
        <ul className="space-y-2">
          {(list.data ?? []).map((item) => (
            <li
              key={item.assignmentId}
              className="space-y-3 rounded-xl border border-border p-4 text-sm"
            >
              <div className="flex items-start gap-3">
                <NameAvatar name={item.employeeName} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{item.employeeName}</span>
                    <Badge variant="secondary">
                      {item.kind === "notice"
                        ? t("absenceRequests.notice")
                        : item.typeKey
                          ? t(`absences.typeKeys.${item.typeKey}`)
                          : item.typeName}
                    </Badge>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-2 text-muted-foreground">
                    <ShortRange startOn={item.startOn} endOn={item.endOn} />
                    <HalfDayNote halfDay={item.halfDay} />
                  </div>
                </div>
              </div>
              {item.onBehalfOfName && (
                <p className="text-xs text-muted-foreground">
                  {t("absenceRequests.team.onBehalf", { name: item.onBehalfOfName })}
                </p>
              )}
              {item.hasNotes && (
                <Badge variant="outline">{t("absenceRequests.team.hasNotes")}</Badge>
              )}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={decide.isPending} onClick={() => void approve(item)}>
                  {t("absenceRequests.team.approve")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={decide.isPending}
                  onClick={() => {
                    setComment("");
                    setRejecting(item);
                  }}
                >
                  {t("absenceRequests.team.reject")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setOpen(open === item.requestId ? null : item.requestId)}
                >
                  {t("absenceRequests.team.details")}
                </Button>
              </div>
              {open === item.requestId && <ContextPanel orgId={orgId} id={item.requestId} />}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={!!rejecting} onOpenChange={(o) => !o && setRejecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("absenceRequests.team.rejectComment")}</DialogTitle>
            <DialogDescription>{t("absenceRequests.team.rejectHint")}</DialogDescription>
          </DialogHeader>
          <Textarea
            aria-label={t("absenceRequests.team.rejectComment")}
            value={comment}
            maxLength={500}
            onChange={(e) => setComment(e.target.value)}
          />
          <DialogFooter>
            <Button
              variant="destructive"
              disabled={!comment.trim() || decide.isPending}
              onClick={() => {
                const item = rejecting;
                setRejecting(null);
                if (item) void run(item, "reject", comment);
              }}
            >
              {t("absenceRequests.team.reject")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={!!over} onOpenChange={(o) => !o && setOver(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {over?.days !== null && over?.days !== undefined
                ? t("absenceRequests.team.confirmOverTitle")
                : t("coverageCheck.approveConfirmTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-2">
              {over?.days !== null && over?.days !== undefined && (
                <span className="block">
                  {t("absenceRequests.team.confirmOverBody", {
                    name: over.item.employeeName,
                    days: over.days,
                  })}
                </span>
              )}
              {over?.coverage && (
                <span className="block">{t("coverageCheck.approveConfirmCoverage")}</span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("absenceRequests.back")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const item = over?.item;
                setOver(null);
                if (item) void run(item, "approve");
              }}
            >
              {t("absenceRequests.team.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PortalCard>
  );
}

function ContextPanel({ orgId, id }: { orgId: string; id: string }) {
  const { t } = useT();
  const ctx = useApprovalContext(orgId, id);
  if (ctx.isPending) return <p className="text-xs text-muted-foreground">{t("portal.loading")}</p>;
  if (ctx.isError || !ctx.data) {
    return <p className="text-xs text-destructive">{t("absenceRequests.loadError")}</p>;
  }
  const r = ctx.data.request;
  return (
    <div className="space-y-3 border-t border-border pt-3">
      {r.notes && <p className="whitespace-pre-line text-sm">{r.notes}</p>}
      <PreviewBlock preview={ctx.data.preview} />
      {r.kind === "request" && r.status === "pending" && <RequestCoverage orgId={orgId} id={id} />}
      <TeamAround team={ctx.data.team} />
    </div>
  );
}

function RequestCoverage({ orgId, id }: { orgId: string; id: string }) {
  const coverage = useRequestCoverage(orgId, id, "portal");
  return (
    <CoverageImpact
      variant="compact"
      impact={coverage.data}
      isLoading={coverage.isPending}
      isError={coverage.isError}
      unavailableKey="coverageCheck.approveUnavailable"
    />
  );
}

function monthRange(base: Date) {
  const y = base.getFullYear();
  const m = base.getMonth();
  const pad = (n: number) => String(n).padStart(2, "0");
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return { from: `${y}-${pad(m + 1)}-01`, to: `${y}-${pad(m + 1)}-${pad(last)}` };
}

function TeamCalendar({ orgId }: { orgId: string }) {
  const { t, lang } = useT();
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const { from, to } = monthRange(month);
  const team = useMyTeam(orgId, from, to);
  const label = new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
    month: "long",
    year: "numeric",
  }).format(month);
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  return (
    <PortalCard
      id="team-calendar"
      icon={CalendarRange}
      title={t("absenceRequests.team.calendar")}
      action={
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            aria-label={t("absenceRequests.team.prevMonth")}
            onClick={() => shift(-1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="inline-block min-w-[8rem] text-center text-sm first-letter:uppercase">
            {label}
          </span>
          <Button
            size="icon"
            variant="ghost"
            aria-label={t("absenceRequests.team.nextMonth")}
            onClick={() => shift(1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      }
    >
      {team.isPending ? (
        <p className="text-sm text-muted-foreground">{t("portal.loading")}</p>
      ) : team.isError ? (
        <p className="text-sm text-destructive">{t("absenceRequests.loadError")}</p>
      ) : (team.data ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("absenceRequests.team.calendarEmpty")}</p>
      ) : (
        <ul className="-mx-2 divide-y divide-border text-sm">
          {(team.data ?? []).map((a, i) => (
            <li key={i} className="flex items-center gap-3 px-2 py-2.5">
              <NameAvatar name={a.employeeName} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{a.employeeName}</span>
                <span className="block text-xs text-muted-foreground">
                  <ShortRange startOn={a.startOn} endOn={a.endOn} />
                </span>
              </span>
              <Badge variant={a.status === "pending" ? "secondary" : "outline"}>
                {t(`absenceRequests.status.${a.status}`)}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </PortalCard>
  );
}

/** Initials avatar from a full name ("Ana María López" → A + L). */
function NameAvatar({ name }: { name: string }) {
  const parts = name.trim().split(/\s+/);
  return (
    <PersonAvatar firstName={parts[0] ?? ""} lastName={parts.length > 1 ? parts.at(-1) : ""} />
  );
}

/** "25 dic – 29 dic" without the year when it is the current one. */
function ShortRange({ startOn, endOn }: { startOn: string; endOn: string }) {
  const { t, lang } = useT();
  const year = new Date().getFullYear();
  const f = (d: string) => dayInYear(d, lang, year);
  if (startOn === endOn) return <span>{f(startOn)}</span>;
  return <span>{t("absenceRequests.range", { from: f(startOn), to: f(endOn) })}</span>;
}

function Delegations({ orgId, canDelegate }: { orgId: string; canDelegate: boolean }) {
  const { t, lang } = useT();
  const list = useMyDelegations(orgId);
  const setDelegation = useSetMyDelegation(orgId);
  const endDelegation = useEndMyDelegation(orgId);
  const onError = useErrorToast();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ employeeId: string; fullName: string }[]>([]);
  const [picked, setPicked] = useState<{ employeeId: string; fullName: string } | null>(null);
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");

  useEffect(() => {
    if (!canDelegate || query.trim().length < 2 || picked?.fullName === query) {
      setResults([]);
      return;
    }
    const timer = setTimeout(() => {
      delegateCandidatesFn({ data: { query: query.trim() } })
        .then(setResults)
        .catch(() => setResults([]));
    }, 350);
    return () => clearTimeout(timer);
  }, [query, canDelegate, picked]);

  const save = async () => {
    if (!picked || !startsOn || !endsOn) return;
    try {
      await setDelegation.mutateAsync({ delegateEmployeeId: picked.employeeId, startsOn, endsOn });
      toast.success(t("absenceRequests.team.delegationSaved"));
      setPicked(null);
      setQuery("");
      setStartsOn("");
      setEndsOn("");
    } catch (e) {
      onError(e);
    }
  };

  const fmt = (d: string) => formatDay(d, lang);
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">{t("absenceRequests.team.delegation")}</h3>
      {(list.data ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("absenceRequests.team.noDelegations")}</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {(list.data ?? []).map((d) => (
            <li
              key={d.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3"
            >
              <span>
                {d.mine
                  ? t("absenceRequests.team.myDelegation", {
                      name: d.delegateName,
                      from: fmt(d.startsOn),
                      to: fmt(d.endsOn),
                    })
                  : t("absenceRequests.team.delegatedToMe", {
                      name: d.delegatorName,
                      from: fmt(d.startsOn),
                      to: fmt(d.endsOn),
                    })}
              </span>
              {d.mine && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={endDelegation.isPending}
                  onClick={() =>
                    endDelegation
                      .mutateAsync(d.id)
                      .then(() => toast.success(t("absenceRequests.team.delegationEnded")), onError)
                  }
                >
                  {t("absenceRequests.team.endDelegation")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canDelegate && (
        <div className="space-y-3 rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-4">
          <p className="text-sm text-muted-foreground">
            {t("absenceRequests.team.delegationHint")}
          </p>
          <div className="space-y-1">
            <Label htmlFor="del-search">{t("absenceRequests.team.delegate")}</Label>
            <Input
              id="del-search"
              placeholder={t("absenceRequests.team.delegateSearch")}
              value={query}
              maxLength={60}
              onChange={(e) => {
                setQuery(e.target.value);
                setPicked(null);
              }}
            />
            {results.length > 0 && !picked && (
              <ul className="rounded-md border border-border text-sm">
                {results.map((r) => (
                  <li key={r.employeeId}>
                    <button
                      type="button"
                      className="w-full px-3 py-2 text-left hover:bg-muted"
                      onClick={() => {
                        setPicked(r);
                        setQuery(r.fullName);
                        setResults([]);
                      }}
                    >
                      {r.fullName}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="del-from" required>
                {t("absenceRequests.team.startsOn")}
              </Label>
              <DateInput id="del-from" value={startsOn} onChange={setStartsOn} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="del-to" required>
                {t("absenceRequests.team.endsOn")}
              </Label>
              <DateInput id="del-to" min={startsOn || null} value={endsOn} onChange={setEndsOn} />
            </div>
          </div>
          <Button
            disabled={
              !picked ||
              dateBoundsError(startsOn) !== null ||
              dateBoundsError(endsOn, { min: startsOn }) !== null ||
              setDelegation.isPending
            }
            onClick={() => void save()}
          >
            {t("absenceRequests.team.addDelegation")}
          </Button>
        </div>
      )}
    </div>
  );
}
