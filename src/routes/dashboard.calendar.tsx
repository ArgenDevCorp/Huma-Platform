import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { translate, useT } from "@/lib/i18n";
import { PageTitle } from "@/components/page-title";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useCompanyEventMutations, useCompanyEvents } from "@/lib/calendar/hooks";
import { companyEventsQueryOptions } from "@/lib/calendar/queries";
import { readLegacyCalendarEvents } from "@/lib/calendar/legacy";
import type { CompanyEventInput } from "@/lib/calendar/schemas";
import type { CompanyEvent } from "@/lib/calendar/types";
import { clearLegacyCalendarStorage } from "@/lib/legacy-storage";
import { accessQueryOptions } from "@/lib/people/queries";
import { peopleErrorCode } from "@/lib/people/types";
import {
  addDays,
  coversDay,
  googleCalendarDates,
  overlapsRange,
  yearsInRange,
} from "@/lib/calendar-range";
import {
  Cake,
  Sparkles,
  UserPlus,
  UserMinus,
  Plus,
  ChevronLeft,
  ChevronRight,
  Mail,
  Clock,
  MoreHorizontal,
  Trash2,
  PartyPopper,
  Sprout,
  Building2,
  ClipboardList,
  type LucideIcon,
  CalendarOff,
  Flag,
  Check,
  X,
} from "lucide-react";
import { useCalendarAbsences } from "@/lib/absences/hooks";
import { useCalendarHolidays } from "@/lib/holidays/hooks";
import { countryFlag, holidayCalendarEvents } from "@/lib/calendar/holidays";
import {
  CALENDAR_EVENT_TYPES,
  byDateHolidaysFirst,
  holidaysFirst,
  locationMatches,
  parseLocationParam,
  parseTypesParam,
  toggleTypeFilter,
  typeVisible,
  typesParam,
  type CalendarEventType,
} from "@/lib/calendar/filters";
import type { AbsenceSlot } from "@/lib/absences/types";
import { absenceTypeLabel } from "@/components/absences/shared";
import { CoverageHeatmap } from "@/components/coverage/coverage-heatmap";
import { useCoverageBlackouts } from "@/lib/coverage/hooks";
import type { CoverageBlackout } from "@/lib/coverage/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Card } from "@/components/ui/card";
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
import { cn } from "@/lib/utils";
import { HandCircle } from "@/components/brand";
import { useModuleAccess, useOrgCatalog, usePayrollModel } from "@/lib/people/hooks";
import type { PayrollPerson } from "@/lib/people/model";
import { peopleEvents } from "@/lib/people-events";
import { toast } from "sonner";
import { UseTemplateDialog, type MailTemplate } from "@/components/use-template-dialog";
import { useEmailTemplates } from "@/lib/email-templates/hooks";
import { ModuleSettingsButton } from "@/components/settings/module-settings-button";

export const Route = createFileRoute("/dashboard/calendar")({
  head: () => humaHead(translate("calendar.meta.title"), translate("calendar.meta.description")),
  // Company events dehydrated after SSR (skipped without calendar access).
  loader: async ({ context }) => {
    const orgId = context.session.activeOrganizationId;
    if (!orgId) return;
    const { access } = await context.queryClient.ensureQueryData(accessQueryOptions(orgId));
    if (access.calendar !== "none")
      await context.queryClient.prefetchQuery(companyEventsQueryOptions(orgId));
  },
  component: CalendarPage,
  validateSearch: (
    search: Record<string, unknown>,
  ): { date?: string; view?: "coverage"; types?: string; loc?: string } => ({
    date:
      typeof search.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search.date)
        ? search.date
        : undefined,
    // B18: the coverage map can be linked (?view=coverage); any other value opens the month.
    view: search.view === "coverage" ? "coverage" : undefined,
    // Category filter ("select to filter": none = all) and location filter, shareable.
    types: typesParam(parseTypesParam(search.types)),
    loc: parseLocationParam(search.loc),
  }),
});

type EventType = CalendarEventType;

type CalEvent = {
  id: string;
  date: string; // YYYY-MM-DD (start)
  endDate?: string; // YYYY-MM-DD (optional end)
  type: EventType;
  title: string;
  team?: string;
  auto?: boolean;
  person?: string;
  /** Absence events: the type color (only with absences:view). */
  color?: string;
  /** People events and absences: the employee (location filter). */
  employeeId?: string;
  /** Holidays: country of the day (its flag is shown first). */
  countryCode?: string | null;
};

const TYPE_META: Record<
  EventType,
  { labelKey: string; emoji: string; color: string; bg: string; icon: LucideIcon }
> = {
  birthday: {
    labelKey: "calendar.types.birthday",
    emoji: "🎂",
    color: "#3A1747",
    bg: "#FF9EC7",
    icon: Cake,
  },
  anniversary: {
    labelKey: "calendar.types.anniversary",
    emoji: "🎉",
    color: "#3A1747",
    bg: "#E8FD65",
    icon: Sparkles,
  },
  firstMonth: {
    labelKey: "calendar.types.firstMonth",
    emoji: "🌱",
    color: "#3A1747",
    bg: "#A9C9EE",
    icon: Sprout,
  },
  hire: {
    labelKey: "calendar.types.hire",
    emoji: "👋",
    color: "#E8FD65",
    bg: "#3A1747",
    icon: UserPlus,
  },
  exit: {
    labelKey: "calendar.types.exit",
    emoji: "🚪",
    color: "#3A1747",
    bg: "#EFEDE4",
    icon: UserMinus,
  },
  company: {
    labelKey: "calendar.types.company",
    emoji: "🏢",
    color: "#FFFBF5",
    bg: "#6E5A78",
    icon: Building2,
  },
  // B13: absences are a separate read-only source (never stored in company_events).
  absence: {
    labelKey: "absences.calendar.filter",
    emoji: "🌴",
    color: "#3A1747",
    bg: "#D9D2E9",
    icon: CalendarOff,
  },
  // B17: holidays and days off are a read-only source (catalog, company and agreement days).
  holiday: {
    labelKey: "calendar.holidays.filter",
    emoji: "📅",
    color: "#3A1747",
    bg: "#BFE3C0",
    icon: CalendarOff,
  },
  // B18: key dates are a read-only source (coverage_blackouts, never copied to company_events).
  blackout: {
    labelKey: "coverage.calendar.blackoutChip",
    emoji: "🚩",
    color: "#3A1747",
    bg: "#FCD34D",
    icon: Flag,
  },
};

/** Types an editor can pick for a company event (absences come from their own module). */
const EDITABLE_TYPES = (Object.keys(TYPE_META) as EventType[]).filter(
  (k) => k !== "absence" && k !== "blackout" && k !== "holiday",
);

/** Calendar event of a key date (B18): id without anything after the uuid (not a person). */
function fromBlackout(b: CoverageBlackout, blocksLabel: string): CalEvent {
  return {
    id: `blackout-${b.id}`,
    date: b.startOn,
    endDate: b.endOn === b.startOn ? undefined : b.endOn,
    type: "blackout",
    title: b.mode === "block_requests" ? `${b.name} · ${blocksLabel}` : b.name,
    auto: true,
  };
}

/** Calendar event of an absence (minimal visibility: no type without absences:view). */
function fromAbsence(a: AbsenceSlot, label: string): CalEvent {
  return {
    id: `absence-${a.id}`,
    date: a.startOn,
    endDate: a.endOn === a.startOn ? undefined : a.endOn,
    type: "absence",
    title: `${label} · ${a.employeeName}`,
    team: a.departmentName,
    auto: true,
    color: a.type?.color,
    employeeId: a.employeeId,
  };
}

const MONTH_KEYS = [
  "calendar.months.jan",
  "calendar.months.feb",
  "calendar.months.mar",
  "calendar.months.apr",
  "calendar.months.may",
  "calendar.months.jun",
  "calendar.months.jul",
  "calendar.months.aug",
  "calendar.months.sep",
  "calendar.months.oct",
  "calendar.months.nov",
  "calendar.months.dec",
] as const;

const WEEKDAY_KEYS = [
  "calendar.weekdays.mon",
  "calendar.weekdays.tue",
  "calendar.weekdays.wed",
  "calendar.weekdays.thu",
  "calendar.weekdays.fri",
  "calendar.weekdays.sat",
  "calendar.weekdays.sun",
] as const;

function pad(n: number) {
  return n.toString().padStart(2, "0");
}
function fmt(y: number, m: number, d: number) {
  return `${y}-${pad(m + 1)}-${pad(d)}`;
}
/** Splits the organization's "today" (YYYY-MM-DD) into year, 0-based month and day. */
function todayParts(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m: m - 1, d };
}

/** Calendar event of a stored company event. */
function fromCompanyEvent(e: CompanyEvent): CalEvent {
  return {
    id: e.id,
    date: e.startsOn,
    endDate: e.endsOn ?? undefined,
    type: e.kind,
    title: e.title,
    team: e.audience ?? undefined,
  };
}

/** Payload of the edit dialog; fields the dialog does not show keep their stored value. */
function toEventInput(ev: CalEvent, stored?: CompanyEvent): CompanyEventInput {
  return {
    title: ev.title.trim(),
    kind:
      ev.type === "absence" || ev.type === "blackout" || ev.type === "holiday"
        ? "company"
        : ev.type,
    startsOn: ev.date,
    endsOn: ev.endDate && ev.endDate !== ev.date ? ev.endDate : null,
    audience: ev.team?.trim() || null,
    description: stored?.description ?? null,
    location: stored?.location ?? null,
    allDay: stored?.allDay ?? true,
    visibility: stored?.visibility ?? "organization",
  };
}

/** Catalog template offered for each event type's mail action (B4 T5). */
const MAIL_TEMPLATE_BY_TYPE: Record<EventType, string | null> = {
  birthday: "birthday",
  anniversary: "anniversary",
  firstMonth: "first_month",
  hire: "welcome",
  exit: "offboarding",
  company: "event",
  absence: null,
  blackout: null,
  holiday: null,
};

const UUID_IN_ID = /^[a-zA-Z]+-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-/;

/** Employee of an automatic event (`<type>-<employee uuid>-<date>`, see people-events). */
function eventEmployeeId(ev: CalEvent): string | null {
  if (!ev.auto && !ev.person) return null;
  return UUID_IN_ID.exec(ev.id)?.[1] ?? null;
}

// Automatic events come from the shared people model: that way exits,
// cancellations and reactivations in Payroll also show up in the calendar.
function autoEventsFor(people: PayrollPerson[], from: string, to: string): CalEvent[] {
  return yearsInRange(from, to)
    .flatMap((y) => peopleEvents(people, y))
    .filter((e) => overlapsRange(e, from, to));
}

/**
 * Flag of a holiday's country (emoji from the ISO code). Without a valid code it falls back to
 * the generic flag icon; systems without flag emojis draw the two letters, which still reads.
 */
function HolidayFlag({ code }: { code?: string | null }) {
  const { t, lang } = useT();
  const flag = countryFlag(code);
  if (!flag || !code) return <Flag className="h-3 w-3 shrink-0" aria-hidden />;
  let name = code;
  try {
    name =
      new Intl.DisplayNames([lang === "en" ? "en" : "es"], { type: "region" }).of(code) ?? code;
  } catch {
    // Old engines without Intl.DisplayNames keep the code.
  }
  return (
    <span
      role="img"
      aria-label={t("calendar.holidays.countryFlag", { country: name })}
      title={name}
      className="shrink-0 text-[12px] leading-none"
    >
      {flag}
    </span>
  );
}

function CalendarPage() {
  const { t } = useT();
  if (useModuleAccess().calendar === "none")
    return (
      <div className="space-y-6">
        <PageTitle>{t("calendar.pageTitle")}</PageTitle>
        <Card className="p-8 text-center text-muted-foreground">
          {t("shell.noModuleAccess", { module: t("shell.nav.calendar") })}
        </Card>
      </div>
    );
  return <CalendarContent />;
}

function CalendarContent() {
  const { t } = useT();
  // Same data and "today" (organization timezone) as Payroll, Onboarding and Home.
  const { all: people, today: orgToday } = usePayrollModel();
  const today = todayParts(orgToday);
  // Custom events are local; only editors of the calendar module create or change them.
  const canEdit = useModuleAccess().calendar === "edit";
  // From Home the calendar can be opened on a date (?date=).
  const { date: targetDate, view: searchView } = Route.useSearch();
  const navigate = Route.useNavigate();
  const catalog = useOrgCatalog();
  const [year, setYear] = useState(targetDate ? Number(targetDate.slice(0, 4)) : today.y);
  const [month, setMonth] = useState(targetDate ? Number(targetDate.slice(5, 7)) - 1 : today.m);
  const [view, setViewState] = useState<"month" | "week" | "coverage">(searchView ?? "month");
  // The coverage view lives in the URL (?view=coverage) so B14 or Inicio can link it.
  const setView = (next: "month" | "week" | "coverage") => {
    setViewState(next);
    void navigate({
      search: (s) => ({ ...s, view: next === "coverage" ? ("coverage" as const) : undefined }),
      replace: true,
    });
  };
  const [weekAnchor, setWeekAnchor] = useState<Date>(() => new Date(today.y, today.m, today.d));
  // Company events live in the database (company_events); automatic ones come from people.
  const eventsQuery = useCompanyEvents();
  const stored = useMemo(() => eventsQuery.data?.events ?? [], [eventsQuery.data]);
  const custom = useMemo(() => stored.map(fromCompanyEvent), [stored]);
  const mutations = useCompanyEventMutations();
  useEffect(() => {
    if (eventsQuery.isError) toast.error(t("calendar.store.loadError"));
  }, [eventsQuery.isError, t]);
  // One-time import of events this browser kept before they moved to the database. Read after
  // mount (localStorage is client only); never imported without the editor asking for it.
  const [legacy, setLegacy] = useState<CompanyEventInput[]>([]);
  useEffect(() => {
    if (canEdit) setLegacy(readLegacyCalendarEvents());
  }, [canEdit]);
  const importLegacy = () =>
    mutations.importLegacy.mutate(legacy, {
      onSuccess: ({ count }) => {
        clearLegacyCalendarStorage();
        setLegacy([]);
        toast.success(t("calendar.legacyImport.done", { count }));
      },
      onError: () => toast.error(t("calendar.legacyImport.error")),
    });
  const [editing, setEditing] = useState<CalEvent | null>(null);
  const [openDialog, setOpenDialog] = useState(false);
  // Category filter in the URL (?types=): nothing selected = every category.
  const { types: typesSearch, loc: locationSearch } = Route.useSearch();
  const selectedTypes = useMemo(() => parseTypesParam(typesSearch), [typesSearch]);
  // Location filter (?loc=), for every category: holidays by where they apply, people events and
  // absences by the person's location; company events and key dates are company-wide.
  const location = locationSearch ?? "";
  const setFilters = (next: { types?: EventType[]; loc?: string }) =>
    void navigate({
      search: (s) => ({
        ...s,
        ...("types" in next ? { types: typesParam(next.types ?? []) } : {}),
        ...("loc" in next ? { loc: next.loc || undefined } : {}),
      }),
      replace: true,
    });
  const personLocation = useMemo(() => {
    const map = new Map(people.map((p) => [p.id, p.locationId]));
    return (id: string) => map.get(id);
  }, [people]);
  const blackoutsQuery = useCoverageBlackouts();
  const blackoutEvents = useMemo(
    () =>
      (blackoutsQuery.data ?? []).map((b) =>
        fromBlackout(b, t("coverage.calendar.blocksRequests")),
      ),
    [blackoutsQuery.data, t],
  );
  // Absences of the visible month plus its neighbours (the week view can cross months).
  const absenceFrom = fmt(month === 0 ? year - 1 : year, (month + 11) % 12, 1);
  const absenceTo = fmt(
    month === 11 ? year + 1 : year,
    (month + 1) % 12,
    new Date(month === 11 ? year + 1 : year, ((month + 1) % 12) + 1, 0).getDate(),
  );
  const absencesQuery = useCalendarAbsences(absenceFrom, absenceTo);
  const holidaysQuery = useCalendarHolidays(absenceFrom, absenceTo);
  const holidayEvents = useMemo(
    () =>
      holidayCalendarEvents(holidaysQuery.data?.holidays ?? [], {
        location: location || null,
        locationName: (id) => {
          const l = catalog.locations.find((x) => x.id === id);
          return l ? l.city || l.country : null;
        },
        labels: {
          provisional: t("calendar.holidays.provisional"),
          agreement: t("calendar.holidays.agreement"),
          withoutLocation: t("calendar.holidays.withoutLocation"),
        },
      }).map((h): CalEvent => ({ ...h, type: "holiday", auto: true })),
    [holidaysQuery.data, location, catalog.locations, t],
  );
  const absenceEvents = useMemo(
    () =>
      (absencesQuery.data?.absences ?? []).map((a) => fromAbsence(a, absenceTypeLabel(t, a.type))),
    [absencesQuery.data, t],
  );

  // Events of a date range: multi-day events count on every day they cover, so an event that
  // starts in the previous month (or week) still shows up.
  const eventsIn = useCallback(
    (from: string, to: string) =>
      [
        ...autoEventsFor(people, from, to),
        ...custom.filter((c) => overlapsRange(c, from, to)),
        ...absenceEvents.filter((c) => overlapsRange(c, from, to)),
        ...blackoutEvents.filter((c) => overlapsRange(c, from, to)),
        ...holidayEvents.filter((c) => overlapsRange(c, from, to)),
      ].filter(
        (e) => typeVisible(selectedTypes, e.type) && locationMatches(e, location, personLocation),
      ),
    [
      people,
      custom,
      absenceEvents,
      blackoutEvents,
      holidayEvents,
      selectedTypes,
      location,
      personLocation,
    ],
  );
  const all = useMemo(
    () => eventsIn(fmt(year, month, 1), fmt(year, month, new Date(year, month + 1, 0).getDate())),
    [eventsIn, year, month],
  );

  const byDay = useMemo(() => {
    const map: Record<number, CalEvent[]> = {};
    all.forEach((e) => {
      const startD = Number(e.date.slice(-2));
      if (!e.endDate || e.endDate === e.date) {
        (map[startD] ||= []).push(e);
        return;
      }
      // multi-day: fill each day of the current month within [start, end]
      const [sy, sm, sd] = e.date.split("-").map(Number);
      const [ey, em, ed] = e.endDate.split("-").map(Number);
      const start = new Date(sy, sm - 1, sd);
      const end = new Date(ey, em - 1, ed);
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        if (d.getFullYear() === year && d.getMonth() === month) {
          (map[d.getDate()] ||= []).push(e);
        }
      }
    });
    // Holidays always first inside a day.
    for (const k of Object.keys(map)) map[Number(k)] = holidaysFirst(map[Number(k)]);
    return map;
  }, [all, year, month]);

  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: { day: number | null; date?: string }[] = [];
  for (let i = 0; i < firstDow; i++) cells.push({ day: null });
  for (let d = 1; d <= daysInMonth; d++) cells.push({ day: d, date: fmt(year, month, d) });
  while (cells.length % 7 !== 0) cells.push({ day: null });

  // Always include the visible year (a ?date= link or week navigation can leave the range).
  const yearOptions = Array.from(
    new Set([...Array.from({ length: 7 }, (_, i) => today.y - 2 + i), year]),
  ).sort((a, b) => a - b);

  const openNewAt = (date: string, type: EventType = "company") => {
    if (!canEdit) return;
    setEditing({ id: "", date, type, title: "" });
    setOpenDialog(true);
  };
  const openExisting = (ev: CalEvent) => {
    if (ev.auto || !canEdit) return;
    setEditing(ev);
    setOpenDialog(true);
  };
  const saving = mutations.create.isPending || mutations.update.isPending;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const dateError = !editing
    ? null
    : !editing.date || (editing.endDate !== undefined && !editing.endDate)
      ? "calendar.dialog.dateRequired"
      : editing.endDate && editing.endDate < editing.date
        ? "calendar.dialog.endBeforeStart"
        : null;
  const canSave = !!editing?.title.trim() && !dateError && !saving;
  const save = () => {
    if (!editing || !canSave) return;
    const event = toEventInput(
      editing,
      stored.find((e) => e.id === editing.id),
    );
    const done = {
      onSuccess: () => {
        setOpenDialog(false);
        toast.success(t("calendar.store.saved"));
      },
      onError: (error: Error) =>
        toast.error(
          t(
            peopleErrorCode(error) === "invalid"
              ? "calendar.store.invalid"
              : "calendar.store.saveError",
          ),
        ),
    };
    if (editing.id) mutations.update.mutate({ id: editing.id, event }, done);
    else mutations.create.mutate(event, done);
  };
  const remove = () => {
    if (!editing?.id || mutations.remove.isPending) return;
    mutations.remove.mutate(editing.id, {
      onSuccess: () => {
        setConfirmDelete(false);
        setOpenDialog(false);
        toast.success(t("calendar.store.deleted"));
      },
      onError: () => toast.error(t("calendar.store.deleteError")),
    });
  };

  const goPrev = () => {
    if (view === "week") {
      const d = new Date(weekAnchor);
      d.setDate(d.getDate() - 7);
      setWeekAnchor(d);
      setYear(d.getFullYear());
      setMonth(d.getMonth());
      return;
    }
    if (month === 0) {
      setMonth(11);
      setYear(year - 1);
    } else setMonth(month - 1);
  };
  const goNext = () => {
    if (view === "week") {
      const d = new Date(weekAnchor);
      d.setDate(d.getDate() + 7);
      setWeekAnchor(d);
      setYear(d.getFullYear());
      setMonth(d.getMonth());
      return;
    }
    if (month === 11) {
      setMonth(0);
      setYear(year + 1);
    } else setMonth(month + 1);
  };
  const goToday = () => {
    const now = new Date(today.y, today.m, today.d);
    setMonth(now.getMonth());
    setYear(now.getFullYear());
    setWeekAnchor(now);
  };

  const toggleType = (type: EventType) =>
    setFilters({ types: toggleTypeFilter(selectedTypes, type) });
  const filtering = selectedTypes.length > 0 || !!location;

  const todayStr = fmt(today.y, today.m, today.d);

  // Week-view cells (Mon-Sun anchored on weekAnchor)
  const weekStart = useMemo(() => {
    const d = new Date(weekAnchor);
    const dow = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - dow);
    d.setHours(0, 0, 0, 0);
    return d;
  }, [weekAnchor]);

  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    return d;
  });
  const weekFrom = fmt(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate());
  const weekTo = addDays(weekFrom, 6);
  const weekEvents = useMemo(() => eventsIn(weekFrom, weekTo), [eventsIn, weekFrom, weekTo]);

  const gcal = (title: string, startISO: string, endISO?: string) =>
    `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${googleCalendarDates(startISO, endISO)}`;

  // Mail actions go through the mail queue (B4 T5): a template sent to people of the
  // company, picked by id. Sending needs templates:edit.
  const canMail = useModuleAccess().templates === "edit";
  const { data: templateList } = useEmailTemplates();
  const [mailing, setMailing] = useState<{ template: MailTemplate; employeeIds: string[] } | null>(
    null,
  );
  const templateFor = (key: string | null): MailTemplate | null => {
    const own = key ? templateList.templates.find((x) => x.sourceKey === key) : undefined;
    if (own)
      return { ref: { templateId: own.id }, name: own.name, subject: own.subject, body: own.body };
    const entry = key ? templateList.catalog.find((x) => x.key === key) : undefined;
    if (entry)
      return {
        ref: { sourceKey: entry.key },
        name: entry.name,
        subject: entry.subject,
        body: entry.body,
      };
    const first = templateList.templates[0];
    if (first)
      return {
        ref: { templateId: first.id },
        name: first.name,
        subject: first.subject,
        body: first.body,
      };
    const firstEntry = templateList.catalog[0];
    return firstEntry
      ? {
          ref: { sourceKey: firstEntry.key },
          name: firstEntry.name,
          subject: firstEntry.subject,
          body: firstEntry.body,
        }
      : null;
  };
  const openMail = (ev: CalEvent) => {
    const template = templateFor(MAIL_TEMPLATE_BY_TYPE[ev.type]);
    if (!template) {
      toast.error(t("calendar.mail.noTemplates"));
      return;
    }
    // A farewell or company event goes to the team: nobody preselected (an exited employee
    // is not a valid recipient anyway).
    const employeeId = ev.type === "exit" || ev.type === "company" ? null : eventEmployeeId(ev);
    setMailing({ template, employeeIds: employeeId ? [employeeId] : [] });
  };

  type EventAction = { icon: LucideIcon; label: string; href?: string; onClick?: () => void };
  const eventActions = (ev: CalEvent): EventAction[] => {
    const mail = (label: string, icon: LucideIcon): EventAction[] =>
      canMail ? [{ icon, label, onClick: () => openMail(ev) }] : [];
    if (ev.type === "birthday") return mail(`🎂 ${t("calendar.actions.sendGreeting")}`, Cake);
    if (ev.type === "anniversary")
      return mail(`🎉 ${t("calendar.actions.sendGreeting")}`, PartyPopper);
    if (ev.type === "hire") return mail(`👋 ${t("calendar.actions.sendWelcome")}`, Mail);
    if (ev.type === "exit") return mail(`🚪 ${t("calendar.actions.sendFarewell")}`, Mail);
    if (ev.type === "absence" || ev.type === "blackout") return [];
    if (ev.type === "company")
      return [
        ...mail(`📧 ${t("calendar.actions.announceEvent")}`, Mail),
        {
          icon: Clock,
          label: `📅 ${t("calendar.actions.schedule")}`,
          href: gcal(ev.title, ev.date, ev.endDate),
        },
      ];
    return mail(t("calendar.actions.sendEmail"), Mail);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle>{t("calendar.pageTitle")}</PageTitle>
        <div className="flex flex-wrap items-center gap-2">
          <ModuleSettingsButton group="calendar" hash="holidays" />
          {canEdit && (
            <Button onClick={() => openNewAt(todayStr)} className="gap-2">
              <Plus className="h-4 w-4" /> {t("calendar.addEvent")}
            </Button>
          )}
        </div>
      </div>

      {canEdit && legacy.length > 0 && (
        <Card className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-dashed p-4">
          <p className="text-sm text-muted-foreground">
            {t("calendar.legacyImport.message", { count: legacy.length })}
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setLegacy([])}>
              {t("calendar.legacyImport.dismiss")}
            </Button>
            <Button onClick={importLegacy} disabled={mutations.importLegacy.isPending}>
              {t("calendar.legacyImport.action", { count: legacy.length })}
            </Button>
          </div>
        </Card>
      )}

      {/* Top bar */}
      <Card className="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 rounded-full"
            onClick={goPrev}
            aria-label={t(view === "week" ? "calendar.nav.prevWeek" : "calendar.nav.prevMonth")}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Select value={String(month)} onValueChange={(v) => setMonth(Number(v))}>
            <SelectTrigger
              aria-label={t("calendar.nav.month")}
              className="h-9 w-[140px] rounded-full border-none bg-muted/60 font-medium"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MONTH_KEYS.map((m, i) => (
                <SelectItem key={m} value={String(i)}>
                  {t(m)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
            <SelectTrigger
              aria-label={t("calendar.nav.year")}
              className="h-9 w-[100px] rounded-full border-none bg-muted/60 font-medium"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {yearOptions.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 rounded-full"
            onClick={goNext}
            aria-label={t(view === "week" ? "calendar.nav.nextWeek" : "calendar.nav.nextMonth")}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={goToday}
            className="ml-1 h-9 rounded-full px-4 font-medium"
          >
            {t("common.today")}
          </Button>
        </div>
        <div className="flex rounded-full bg-muted/60 p-1">
          <button
            aria-pressed={view === "month"}
            onClick={() => setView("month")}
            className={cn(
              "rounded-full px-4 py-1.5 text-xs font-semibold transition-all",
              view === "month"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t("calendar.monthView")}
          </button>
          <button
            aria-pressed={view === "week"}
            onClick={() => {
              // Month navigation does not move the week anchor: open the week of the visible
              // month (today if it is in it, otherwise its first day).
              if (weekAnchor.getFullYear() !== year || weekAnchor.getMonth() !== month)
                setWeekAnchor(
                  today.y === year && today.m === month
                    ? new Date(today.y, today.m, today.d)
                    : new Date(year, month, 1),
                );
              setView("week");
            }}
            className={cn(
              "rounded-full px-4 py-1.5 text-xs font-semibold transition-all",
              view === "week"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t("calendar.weekView")}
          </button>
          <button
            aria-pressed={view === "coverage"}
            onClick={() => setView("coverage")}
            className={cn(
              "rounded-full px-4 py-1.5 text-xs font-semibold transition-all",
              view === "coverage"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t("coverage.calendar.viewToggle")}
          </button>
        </div>
      </Card>

      {view === "coverage" && (
        <CoverageHeatmap
          departments={catalog.departments}
          locations={catalog.locations}
          month={{ year, month }}
          onMonthChange={(m) => {
            setYear(m.year);
            setMonth(m.month);
          }}
          today={orgToday}
        />
      )}

      {/* Filters: categories ("select to filter") and location (every category) */}
      {view !== "coverage" && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("calendar.categories")}
            </span>
            {CALENDAR_EVENT_TYPES.map((k) => {
              const m = TYPE_META[k];
              const selected = selectedTypes.includes(k);
              const dimmed = selectedTypes.length > 0 && !selected;
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleType(k)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium transition-all",
                    selected && "ring-2 ring-ciruela ring-offset-1 ring-offset-background",
                    dimmed && "opacity-40 grayscale hover:opacity-70",
                  )}
                  style={{ background: m.bg, color: m.color }}
                >
                  {selected ? (
                    <Check className="h-3.5 w-3.5" aria-hidden />
                  ) : (
                    <span className="text-sm leading-none" aria-hidden>
                      {m.emoji}
                    </span>
                  )}
                  {t(m.labelKey)}
                </button>
              );
            })}
            {catalog.locations.length > 0 && (
              <select
                aria-label={t("calendar.filters.location")}
                className="h-8 rounded-sm border border-input bg-background px-2 text-xs"
                value={location}
                onChange={(e) => setFilters({ loc: e.target.value })}
              >
                <option value="">{t("calendar.holidays.allLocations")}</option>
                {catalog.locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {[l.city, l.country].filter(Boolean).join(", ")}
                  </option>
                ))}
              </select>
            )}
            {filtering && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 gap-1 px-2 text-xs"
                onClick={() => setFilters({ types: [], loc: "" })}
              >
                <X className="h-3.5 w-3.5" aria-hidden />
                {t("calendar.filters.clear")}
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground" role="status">
            {selectedTypes.length === 0
              ? t("calendar.filters.hintAll")
              : t("calendar.filters.hintSome", { count: selectedTypes.length })}
            {location ? ` ${t("calendar.filters.locationNote")}` : ""}
          </p>
        </div>
      )}

      {/* Calendar grid */}
      {view === "coverage" ? null : view === "month" ? (
        <Card className="overflow-hidden p-0">
          <div className="grid grid-cols-7 border-b border-border bg-muted/40 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {WEEKDAY_KEYS.map((d) => (
              <div key={d} className="px-3 py-2 text-center">
                {t(d)}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {cells.map((c, i) => {
              const isToday = c.date === todayStr;
              const evs = c.day ? byDay[c.day] || [] : [];
              return (
                <div
                  key={i}
                  onClick={() => c.date && openNewAt(c.date)}
                  className={cn(
                    "group relative min-h-[110px] border-b border-r border-border p-2 transition-colors",
                    canEdit && "cursor-pointer hover:bg-rosa/10",
                    c.day ? "" : "bg-muted/20",
                    (i + 1) % 7 === 0 && "border-r-0",
                  )}
                >
                  {c.day && (
                    <>
                      <div className="mb-1 flex items-center justify-between">
                        <span
                          className={cn(
                            "relative inline-grid h-6 w-6 place-items-center text-xs",
                            isToday
                              ? "font-bold text-ciruela dark:text-crema"
                              : "font-medium text-foreground",
                          )}
                        >
                          {c.day}
                          {isToday && (
                            <HandCircle className="absolute -inset-1 h-8 w-8 text-rosa" width={2} />
                          )}
                        </span>
                        {evs.length > 0 && (
                          <div className="flex gap-0.5">
                            {Array.from(new Set(evs.map((e) => e.type)))
                              .slice(0, 4)
                              .map((type) => (
                                <span
                                  key={type}
                                  className="h-2 w-2 rounded-full ring-1 ring-ciruela/20"
                                  style={{ background: TYPE_META[type].bg }}
                                />
                              ))}
                          </div>
                        )}
                      </div>
                      <div className="space-y-1">
                        {evs.slice(0, 3).map((e) => {
                          const m = TYPE_META[e.type];
                          const Icon = m.icon;
                          return (
                            <button
                              key={e.id}
                              onClick={(ev) => {
                                ev.stopPropagation();
                                openExisting(e);
                              }}
                              className="flex w-full items-center gap-1 truncate rounded-sm px-1.5 py-0.5 text-left text-[11px] font-medium leading-tight transition-transform hover:scale-[1.02]"
                              style={{ background: e.color ?? m.bg, color: m.color }}
                              title={e.title}
                            >
                              {e.type === "holiday" ? (
                                <HolidayFlag code={e.countryCode} />
                              ) : (
                                <Icon className="h-3 w-3 shrink-0" />
                              )}
                              <span className="truncate">{e.title}</span>
                            </button>
                          );
                        })}
                        {evs.length > 3 && (
                          <button
                            type="button"
                            // Hidden events are reachable: open the week of that day.
                            onClick={(ev) => {
                              ev.stopPropagation();
                              setWeekAnchor(new Date(year, month, c.day!));
                              setView("week");
                            }}
                            className="px-1 text-[10px] text-muted-foreground hover:text-foreground hover:underline"
                          >
                            {t("calendar.moreCount", { count: evs.length - 3 })}
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="grid grid-cols-7 border-b border-border bg-muted/40">
            {weekDays.map((d) => {
              const isToday = fmt(d.getFullYear(), d.getMonth(), d.getDate()) === todayStr;
              return (
                <div key={d.toISOString()} className="px-3 py-2 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {t(WEEKDAY_KEYS[weekDays.indexOf(d)])}
                  </p>
                  <p
                    className={cn(
                      "mx-auto mt-1 inline-grid h-7 w-7 place-items-center rounded-full text-sm font-medium",
                      isToday ? "bg-primary text-primary-foreground" : "text-foreground",
                    )}
                  >
                    {d.getDate()}
                  </p>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-7 min-h-[320px]">
            {weekDays.map((d) => {
              const ds = fmt(d.getFullYear(), d.getMonth(), d.getDate());
              const dayEvs = holidaysFirst(weekEvents.filter((e) => coversDay(e, ds)));
              return (
                <div
                  key={ds}
                  onClick={() => openNewAt(ds)}
                  className={cn(
                    "space-y-1.5 border-r border-border p-3 last:border-r-0",
                    canEdit && "cursor-pointer hover:bg-accent/20",
                  )}
                >
                  {dayEvs.map((e) => {
                    const m = TYPE_META[e.type];
                    const Icon = m.icon;
                    return (
                      <button
                        key={e.id}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          openExisting(e);
                        }}
                        className="flex w-full items-center gap-1.5 rounded-sm px-2 py-1.5 text-left text-xs font-medium hover:scale-[1.02] transition-transform"
                        style={{ background: e.color ?? m.bg, color: m.color }}
                      >
                        {e.type === "holiday" ? (
                          <HolidayFlag code={e.countryCode} />
                        ) : (
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="truncate">{e.title}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Summary lists */}
      {view !== "coverage" &&
        (() => {
          const sorted = byDateHolidaysFirst(all);
          // Independent of the visible month: the next 7 days can cross into the next month, and
          // a multi-day event that started earlier but is still running counts too.
          const next7 = byDateHolidaysFirst(eventsIn(todayStr, addDays(todayStr, 6)));
          // All events of the month (including past ones)
          const monthAll = sorted;

          const renderCard = (e: CalEvent) => {
            const m = TYPE_META[e.type];
            const Icon = m.icon;
            const day = Number(e.date.slice(-2));
            const actions = eventActions(e);
            return (
              <Card key={e.id} className="p-3 transition-shadow hover:shadow-md">
                <div className="flex items-center gap-3">
                  <div
                    className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-md"
                    style={{ background: e.color ?? m.bg, color: m.color }}
                  >
                    <span className="text-base font-black leading-none">{pad(day)}</span>
                    <span className="mt-0.5 text-[9px] uppercase tracking-wider">
                      {t(MONTH_KEYS[Number(e.date.slice(5, 7)) - 1]).slice(0, 3)}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {e.type === "holiday" ? (
                        <HolidayFlag code={e.countryCode} />
                      ) : (
                        <Icon className="h-3 w-3 text-muted-foreground" />
                      )}
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {t(m.labelKey)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-sm font-semibold">
                      {/* Holiday names may contain "·" (e.g. "… · provisorio"): keep them whole. */}
                      {e.person ?? (e.type === "holiday" ? e.title : e.title.replace(/^.*· /, ""))}
                    </p>
                    {e.team && (
                      <p className="truncate text-[11px] text-muted-foreground">
                        {t("calendar.team", { team: e.team })}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    {actions.map((a) =>
                      a.href ? (
                        <Button
                          key={a.label}
                          asChild
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 px-2 text-[11px]"
                        >
                          <a href={a.href} target="_blank" rel="noreferrer">
                            {a.label}
                          </a>
                        </Button>
                      ) : (
                        <Button
                          key={a.label}
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 px-2 text-[11px]"
                          onClick={a.onClick}
                        >
                          {a.label}
                        </Button>
                      ),
                    )}
                  </div>
                </div>
              </Card>
            );
          };

          return (
            <div className="space-y-8">
              <div>
                <h2 className="text-lg font-semibold tracking-tight">
                  {t("calendar.upcoming.title")}
                </h2>
                <p className="mb-3 text-xs text-muted-foreground">
                  {t("calendar.upcoming.subtitle")}
                </p>
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                  {next7.length === 0 ? (
                    <Card className="p-6 text-center text-sm text-muted-foreground md:col-span-2 lg:col-span-3">
                      {t("calendar.upcoming.empty")}
                    </Card>
                  ) : (
                    next7.map(renderCard)
                  )}
                </div>
              </div>
              <div>
                <h2 className="mb-3 text-lg font-semibold tracking-tight">
                  {t("calendar.monthEvents.title")}
                </h2>
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                  {monthAll.length === 0 ? (
                    <Card className="p-6 text-center text-sm text-muted-foreground md:col-span-2 lg:col-span-3">
                      {t("calendar.monthEvents.empty")}
                    </Card>
                  ) : (
                    monthAll.map(renderCard)
                  )}
                </div>
              </div>
            </div>
          );
        })()}

      {/* Dialog create/edit */}
      <Dialog open={openDialog} onOpenChange={setOpenDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing?.id ? t("calendar.dialog.editTitle") : t("calendar.dialog.newTitle")}
            </DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="calendar-event-title" required>
                  {t("calendar.dialog.titleLabel")}
                </Label>
                <Input
                  id="calendar-event-title"
                  autoFocus
                  maxLength={200}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") save();
                  }}
                  value={editing.title}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  placeholder={t("calendar.dialog.titlePlaceholder")}
                />
              </div>
              <div className="space-y-2">
                <Label>{t("calendar.dialog.duration")}</Label>
                <div className="flex gap-4 text-sm">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="radio"
                      checked={!editing.endDate}
                      onChange={() => setEditing({ ...editing, endDate: undefined })}
                    />
                    {t("calendar.dialog.singleDay")}
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="radio"
                      checked={!!editing.endDate}
                      onChange={() => setEditing({ ...editing, endDate: editing.date })}
                    />
                    {t("calendar.dialog.dateRange")}
                  </label>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="event-date" required>
                    {editing.endDate ? t("calendar.dialog.startDate") : t("common.date")}
                  </Label>
                  <Input
                    id="event-date"
                    type="date"
                    aria-required
                    value={editing.date}
                    onChange={(e) => setEditing({ ...editing, date: e.target.value })}
                  />
                </div>
                {editing.endDate ? (
                  <div className="space-y-2">
                    <Label htmlFor="event-end-date" required>
                      {t("calendar.dialog.endDate")}
                    </Label>
                    <Input
                      id="event-end-date"
                      type="date"
                      aria-required
                      value={editing.endDate}
                      onChange={(e) => setEditing({ ...editing, endDate: e.target.value })}
                    />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Label>{t("calendar.dialog.type")}</Label>
                    <Select
                      value={editing.type}
                      onValueChange={(v) => setEditing({ ...editing, type: v as EventType })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {EDITABLE_TYPES.map((k) => (
                          <SelectItem key={k} value={k}>
                            {t(TYPE_META[k].labelKey)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
              {editing.endDate && (
                <div className="space-y-2">
                  <Label>{t("calendar.dialog.type")}</Label>
                  <Select
                    value={editing.type}
                    onValueChange={(v) => setEditing({ ...editing, type: v as EventType })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {EDITABLE_TYPES.map((k) => (
                        <SelectItem key={k} value={k}>
                          {t(TYPE_META[k].labelKey)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {dateError && (
                <p role="alert" className="text-sm text-destructive">
                  {t(dateError)}
                </p>
              )}
              <div className="space-y-2">
                <Label>{t("calendar.dialog.teamLabel")}</Label>
                <Input
                  value={editing.team || ""}
                  onChange={(e) => setEditing({ ...editing, team: e.target.value })}
                  placeholder={t("calendar.dialog.teamPlaceholder")}
                />
              </div>
            </div>
          )}
          <DialogFooter className="gap-2 sm:justify-between">
            {editing?.id ? (
              <Button
                variant="ghost"
                className="text-destructive"
                onClick={() => setConfirmDelete(true)}
                disabled={mutations.remove.isPending}
              >
                <Trash2 className="mr-2 h-4 w-4" /> {t("common.delete")}
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setOpenDialog(false)}>
                {t("common.cancel")}
              </Button>
              <Button onClick={save} disabled={!canSave}>
                {t("common.save")}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("calendar.dialog.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("calendar.dialog.deleteDescription", { title: editing?.title ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={mutations.remove.isPending}
              onClick={(e) => {
                e.preventDefault();
                remove();
              }}
            >
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <UseTemplateDialog
        template={mailing?.template ?? null}
        initialEmployeeIds={mailing?.employeeIds}
        pickTemplate
        onClose={() => setMailing(null)}
      />
    </div>
  );
}
