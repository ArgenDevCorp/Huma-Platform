import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { translate, useT } from "@/lib/i18n";
import { LEGAL_CONTACT, LegalPage } from "@/components/legal-page";

export const Route = createFileRoute("/privacy")({
  head: () =>
    humaHead(translate("legal.privacy.metaTitle"), translate("legal.privacy.metaDescription")),
  component: Privacy,
});

function Privacy() {
  const { t } = useT();
  return (
    <LegalPage title={t("legal.privacy.title")} intro={t("legal.privacy.intro")}>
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
