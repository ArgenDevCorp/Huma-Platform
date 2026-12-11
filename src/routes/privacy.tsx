import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { translate, useT } from "@/lib/i18n";
import { LEGAL_CONTACT, LegalPage } from "@/components/legal-page";

// Survey texts (anonymous and identified surveys, minimum of 3): approved by owner decision on
// 2026-12-11, without a lawyer review (docs/plan/PENDIENTES-USUARIO.md). They match the
// survey_privacy_v2 platform flag, on since migration 20270207000000.
const PRIVACY_UPDATED = new Date(2026, 11, 11);

export const Route = createFileRoute("/privacy")({
  head: () =>
    humaHead(translate("legal.privacy.metaTitle"), translate("legal.privacy.metaDescription")),
  component: Privacy,
});

function Privacy() {
  const { t } = useT();
  return (
    <LegalPage
      title={t("legal.privacy.title")}
      intro={t("legal.privacy.intro")}
      updated={PRIVACY_UPDATED}
    >
      <section>
        <h2>{t("legal.privacy.whoWeAre.heading")}</h2>
        <p>
          {t("legal.privacy.whoWeAre.p1")} <b>{t("legal.privacy.whoWeAre.controller")}</b>{" "}
          {t("legal.privacy.whoWeAre.p2")} <b>{t("legal.privacy.whoWeAre.processor")}</b>
          {t("legal.privacy.whoWeAre.p3")}
        </p>
      </section>
      <section>
        <h2>{t("legal.privacy.dataWeProcess.heading")}</h2>
        <ul>
          <li>
            <b>{t("legal.privacy.dataWeProcess.usersLabel")}</b>{" "}
            {t("legal.privacy.dataWeProcess.usersText")}
          </li>
          <li>
            <b>{t("legal.privacy.dataWeProcess.employeesLabel")}</b>
            {t("legal.privacy.dataWeProcess.employeesText")}
          </li>
          <li>
            <b>{t("legal.privacy.dataWeProcess.surveysLabel")}</b>
            {t("legal.privacy.dataWeProcess.surveysText")}
          </li>
          <li>
            <b>{t("legal.privacy.dataWeProcess.contactsLabel")}</b>{" "}
            {t("legal.privacy.dataWeProcess.contactsText")}
          </li>
        </ul>
      </section>
      <section>
        <h2>{t("legal.privacy.purposes.heading")}</h2>
        <ul>
          <li>{t("legal.privacy.purposes.service")}</li>
          <li>{t("legal.privacy.purposes.support")}</li>
          <li>{t("legal.privacy.purposes.improve")}</li>
        </ul>
        <p>{t("legal.privacy.purposes.noSale")}</p>
      </section>
      <section id="surveys">
        <h2>{t("legal.privacy.surveys.heading")}</h2>
        <p>{t("legal.privacy.surveys.types")}</p>
        <p>{t("legal.privacy.surveys.anonymousSees")}</p>
        <p>{t("legal.privacy.surveys.anonymousDoesNotSee")}</p>
        <p>{t("legal.privacy.surveys.anonymousLimit")}</p>
        <p>{t("legal.privacy.surveys.identified")}</p>
        <p>{t("legal.privacy.surveys.previous")}</p>
        <p>{t("legal.privacy.surveys.roles")}</p>
        <p>{t("legal.privacy.surveys.retention")}</p>
      </section>
      <section>
        <h2>{t("legal.privacy.sharing.heading")}</h2>
        <p>{t("legal.privacy.sharing.body")}</p>
      </section>
      <section>
        <h2>{t("legal.privacy.retention.heading")}</h2>
        <p>{t("legal.privacy.retention.body")}</p>
      </section>
      <section>
        <h2>{t("legal.privacy.rights.heading")}</h2>
        <p>
          {t("legal.privacy.rights.body")} {LEGAL_CONTACT}.
        </p>
        <p>{t("legal.privacy.rights.authority")}</p>
      </section>
      <section>
        <h2>{t("legal.privacy.changes.heading")}</h2>
        <p>{t("legal.privacy.changes.body")}</p>
      </section>
    </LegalPage>
  );
}
