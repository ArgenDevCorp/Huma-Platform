/** Portal home banner: org mark, long date, greeting by the org's hour and quick actions. */
import { Link } from "@tanstack/react-router";
import { CheckSquare, Plane, TriangleAlert } from "lucide-react";
import { PersonAvatar } from "@/components/portal/person-avatar";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { dayPart, longDate, orgHour, orgInitials } from "@/lib/portal/home";

export function HomeHero({
  firstName,
  lastName,
  orgName,
  logoUrl,
  timeZone,
  today,
  canRequestVacation,
  canNotice,
  pendingApprovals,
}: {
  firstName: string;
  lastName: string;
  orgName: string;
  logoUrl: string | null;
  timeZone: string;
  today: string;
  canRequestVacation: boolean;
  canNotice: boolean;
  pendingApprovals: number;
}) {
  const { t, lang } = useT();
  const part = dayPart(orgHour(timeZone));
  return (
    <section
      aria-labelledby="portal-greeting"
      className="relative overflow-hidden rounded-2xl bg-[#3a1747] text-[#f7f5ee] ring-1 ring-inset ring-white/10"
    >
      {/* Brand shapes (lima, rosa, celeste) – decorative only. */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -right-16 -top-24 h-64 w-64 rounded-full bg-[#e8fd65] opacity-60" />
        <div className="absolute right-28 top-16 h-40 w-40 rounded-full bg-[#ff9ec7] opacity-50 mix-blend-normal" />
        <div className="absolute -bottom-20 right-4 h-44 w-44 rounded-full bg-[#a9c9ee] opacity-40" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#3a1747] via-[#3a1747]/95 to-[#3a1747]/10" />
      </div>
      <div className="relative flex flex-col gap-5 p-5 sm:p-7 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <PersonAvatar
            firstName={firstName}
            lastName={lastName}
            size="lg"
            className="hidden ring-4 ring-white/15 sm:inline-grid"
          />
          <div className="min-w-0 space-y-1">
            <p className="flex items-center gap-2 text-sm text-[#f7f5ee]/80">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt=""
                  className="h-5 w-5 rounded bg-white object-contain p-px"
                />
              ) : (
                <span
                  aria-hidden
                  className="grid h-5 w-5 place-items-center rounded bg-[#e8fd65] text-[9px] font-bold text-[#3a1747]"
                >
                  {orgInitials(orgName)}
                </span>
              )}
              <span className="truncate">{orgName}</span>
              <span aria-hidden>·</span>
              <span className="first-letter:uppercase" suppressHydrationWarning>
                {longDate(today, lang)}
              </span>
            </p>
            <h1
              id="portal-greeting"
              className="text-2xl font-semibold tracking-tight sm:text-3xl"
              suppressHydrationWarning
            >
              {t(`portalUx.hero.${part}`, { name: firstName })}
            </h1>
          </div>
        </div>
        {(canRequestVacation || canNotice || pendingApprovals > 0) && (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {canRequestVacation && (
              <Button
                asChild
                className="min-h-11 bg-[#e8fd65] text-[#3a1747] hover:bg-[#e8fd65]/90 focus-visible:ring-[#e8fd65] focus-visible:ring-offset-2 focus-visible:ring-offset-[#3a1747]"
              >
                <Link to="/portal/requests" search={{ new: "request" }}>
                  <Plane aria-hidden />
                  {t("absenceRequests.home.requestVacation")}
                </Link>
              </Button>
            )}
            {canNotice && (
              <Button
                asChild
                variant="outline"
                className="min-h-11 border-white/30 bg-[#3a1747]/85 text-[#f7f5ee] backdrop-blur hover:bg-white/10 hover:text-[#f7f5ee] focus-visible:ring-[#e8fd65]"
              >
                <Link to="/portal/requests" search={{ new: "notice" }}>
                  <TriangleAlert aria-hidden />
                  {t("absenceRequests.home.reportAbsence")}
                </Link>
              </Button>
            )}
            {pendingApprovals > 0 && (
              <Button
                asChild
                variant="outline"
                className="min-h-11 border-white/30 bg-[#3a1747]/85 text-[#f7f5ee] backdrop-blur hover:bg-white/10 hover:text-[#f7f5ee] focus-visible:ring-[#e8fd65]"
              >
                <Link to="/portal/team">
                  <CheckSquare aria-hidden />
                  {t("portalUx.hero.approvals", { count: pendingApprovals })}
                </Link>
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
