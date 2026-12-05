import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { translate, useT } from "@/lib/i18n";
import { LEGAL_CONTACT, LegalPage } from "@/components/legal-page";

// DRAFT_LEGAL (B5): the survey anonymity texts are drafts pending legal review. They only show
// in development builds until the user and their lawyer approve them (docs/plan/PENDIENTES-USUARIO.md).
const SHOW_SURVEY_LEGAL_DRAFT = import.meta.env.DEV;

export const Route = createFileRoute("/security")({
  head: () =>
    humaHead(translate("legal.security.metaTitle"), translate("legal.security.metaDescription")),
  component: Security,
});

function Security() {
  const { t } = useT();
  return (
    <LegalPage title={t("legal.security.title")} intro={t("legal.security.intro")}>
      <section>
        <h2>{t("legal.security.access.heading")}</h2>
        <ul>
          <li>{t("legal.security.access.perModule")}</li>
          <li>{t("legal.security.access.staff")}</li>
          <li>
            {SHOW_SURVEY_LEGAL_DRAFT
              ? t("legal.security.access.surveysDraft")
              : t("legal.security.access.surveys")}
          </li>
        </ul>
      </section>
      <section>
        <h2>{t("legal.security.data.heading")}</h2>
        <ul>
          <li>{t("legal.security.data.encryption")}</li>
          <li>{t("legal.security.data.isolation")}</li>
          <li>{t("legal.security.data.backups")}</li>
        </ul>
      </section>
      <section>
        <h2>{t("legal.security.practices.heading")}</h2>
        <ul>
          <li>{t("legal.security.practices.passwords")}</li>
          <li>{t("legal.security.practices.reviewAccess")}</li>
          <li>{t("legal.security.practices.signOut")}</li>
        </ul>
      </section>
      <section>
        <h2>{t("legal.security.report.heading")}</h2>
        <p>
          {t("legal.security.report.before")} {LEGAL_CONTACT}
          {t("legal.security.report.after")}
        </p>
      </section>
    </LegalPage>
  );
}
