import type { ReactNode } from "react";
import { createFileRoute, useRouteContext } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { translate, useT } from "@/lib/i18n";
import { useActiveOrg, useModuleAccess } from "@/lib/people/hooks";
import { AccountSection } from "@/components/settings/account-section";
import { CompanySection } from "@/components/settings/company-section";
import { EmailAutomationsSection } from "@/components/settings/email-automations";
import { StructureSection } from "@/components/settings/structure-section";
import { AbsenceTypesSection } from "@/components/settings/absence-types-section";
import { AbsenceRequestsSection } from "@/components/settings/absence-requests-section";
import { BuddyKitSection } from "@/components/settings/buddy-kit-section";
import { OnboardingPulsesSection } from "@/components/settings/onboarding-pulses-section";
import { LeaderAlertsSection } from "@/components/settings/leader-alerts-section";
import { EmailSandboxSection } from "@/components/settings/email-sandbox-section";
import { CoverageSection } from "@/components/settings/coverage-section";
import { HolidaysSection } from "@/components/settings/holidays-section";
import { LaborAgreementsSection } from "@/components/settings/labor-agreements-section";
import { RecruitingSettingsSection } from "@/components/settings/recruiting-settings-section";

export const Route = createFileRoute("/dashboard/settings")({
  head: () => humaHead(translate("settings.meta.title"), translate("settings.meta.description")),
  component: Settings,
});

/** Modules whose viewers see departments and locations (same as `listCatalogFn`). */
const CATALOG_VIEW = ["payroll", "records", "onboarding", "offboarding"] as const;

function Section({
  title,
  description,
  children,
  id,
}: {
  title: string;
  description: string;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className="scroll-mt-6 space-y-4">
      <div>
        <h2 className="text-2xl font-black uppercase tracking-tight">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

/**
 * B12: owners and admins only. With the pilot off the section shows only the data requests,
 * and only while the company still has Selección data.
 */
function RecruitingSettingsBlock({ orgId, userId }: { orgId: string; userId: string }) {
  const { t } = useT();
  return (
    <RecruitingSettingsSection
      orgId={orgId}
      userId={userId}
      frame={(children) => (
        <Section
          id="recruiting"
          title={t("ats.settings.sectionTitle")}
          description={t("ats.settings.sectionDescription")}
        >
          {children}
        </Section>
      )}
    />
  );
}

function Settings() {
  const { t } = useT();
  const { session } = useRouteContext({ from: "/dashboard" });
  const { orgId } = useActiveOrg();
  const access = useModuleAccess();
  // UI gating only; every server function checks the role/permission again.
  const role = session.memberships.find((m) => m.organizationId === orgId)?.role;
  const isOrgAdmin = role === "owner" || role === "admin";
  const seesCatalog = CATALOG_VIEW.some((m) => access[m] !== "none");
  const editsCatalog = access.payroll === "edit";
  // B17: the province of a location (payroll or absences edit) and the holidays section.
  const editsRegion = access.payroll === "edit" || access.absences === "edit";
  const seesHolidays = access.calendar !== "none" || access.absences !== "none";
  const editsHolidays = access.calendar === "edit" || access.absences === "edit";
  const seesAgreements =
    access.absences !== "none" || access.payroll !== "none" || access.records !== "none";
  // Automations: owner/admin; the preboarding notice opt-in: anyone with onboarding:view.
  const seesAutomations = isOrgAdmin || access.onboarding !== "none";

  return (
    <div className="space-y-10">
      <h1 className="text-4xl font-black uppercase tracking-tight">{t("settings.title")}</h1>

      <Section
        title={t("settings.sections.account")}
        description={t("settings.sections.accountDescription")}
      >
        <AccountSection />
      </Section>

      {isOrgAdmin && (
        <Section
          title={t("settings.sections.company")}
          description={t("settings.sections.companyDescription")}
        >
          <CompanySection />
        </Section>
      )}

      {seesAutomations && (
        <Section
          title={t("settings.sections.automations")}
          description={t("settings.sections.automationsDescription")}
        >
          <EmailAutomationsSection />
        </Section>
      )}

      {isOrgAdmin && (
        <Section title={t("leaderAlerts.title")} description={t("leaderAlerts.description")}>
          <LeaderAlertsSection />
        </Section>
      )}

      {isOrgAdmin && orgId && <RecruitingSettingsBlock orgId={orgId} userId={session.user.id} />}

      {role === "owner" && (
        <Section
          title={t("settings.emailSandbox.title")}
          description={t("settings.emailSandbox.description")}
        >
          <EmailSandboxSection />
        </Section>
      )}

      {seesCatalog && (
        <Section
          title={t("settings.sections.structure")}
          description={t("settings.sections.structureDescription")}
        >
          <StructureSection canEdit={editsCatalog} canEditRegion={editsRegion} />
        </Section>
      )}

      {seesHolidays && (
        <Section title={t("holidays.sectionTitle")} description={t("holidays.sectionDescription")}>
          <HolidaysSection canEdit={editsHolidays} />
        </Section>
      )}

      {seesAgreements && (
        <Section
          title={t("laborAgreements.sectionTitle")}
          description={t("laborAgreements.sectionDescription")}
        >
          <LaborAgreementsSection />
        </Section>
      )}

      {access.onboarding !== "none" && (
        <Section
          title={t("onboarding.buddyKit.sectionTitle")}
          description={t("onboarding.buddyKit.sectionDescription")}
        >
          <BuddyKitSection canEdit={access.onboarding === "edit"} />
        </Section>
      )}

      {access.onboarding !== "none" && (
        <Section
          title={t("onboardingPulses.settings.title")}
          description={t("onboardingPulses.settings.description")}
        >
          <OnboardingPulsesSection />
        </Section>
      )}

      {access.absences !== "none" && (
        <Section title={t("absences.types.title")} description={t("absences.types.description")}>
          <AbsenceTypesSection canEdit={access.absences === "edit"} />
        </Section>
      )}

      {access.absences !== "none" && (
        <Section
          title={t("absenceRequestsHr.settings.title")}
          description={t("absenceRequestsHr.settings.description")}
        >
          <AbsenceRequestsSection canEdit={access.absences === "edit"} />
        </Section>
      )}

      {access.absences !== "none" && (
        <Section
          title={t("coverageSettings.title")}
          description={t("coverageSettings.description")}
        >
          <CoverageSection canEdit={access.absences === "edit"} />
        </Section>
      )}
    </div>
  );
}
