import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { translate, useT } from "@/lib/i18n";
import { LEGAL_CONTACT, LegalPage } from "@/components/legal-page";

export const Route = createFileRoute("/terms")({
  head: () =>
    humaHead(translate("legal.terms.metaTitle"), translate("legal.terms.metaDescription")),
  component: Terms,
});

function Terms() {
  const { t } = useT();
  return (
    <LegalPage title={t("legal.terms.title")} intro={t("legal.terms.intro")}>
      <section>
        <h2>{t("legal.terms.service.heading")}</h2>
        <p>{t("legal.terms.service.body")}</p>
      </section>
      <section>
        <h2>{t("legal.terms.accounts.heading")}</h2>
        <ul>
          <li>{t("legal.terms.accounts.access")}</li>
          <li>{t("legal.terms.accounts.password")}</li>
          <li>{t("legal.terms.accounts.data")}</li>
        </ul>
      </section>
      <section>
        <h2>{t("legal.terms.billing.heading")}</h2>
        <ul>
          <li>{t("legal.terms.billing.plans")}</li>
          <li>{t("legal.terms.billing.setup")}</li>
          <li>{t("legal.terms.billing.enterprise")}</li>
          <li>{t("legal.terms.billing.upgrade")}</li>
          <li>{t("legal.terms.billing.downgrade")}</li>
          <li>{t("legal.terms.billing.currency")}</li>
        </ul>
      </section>
      <section>
        <h2>{t("legal.terms.acceptableUse.heading")}</h2>
        <p>{t("legal.terms.acceptableUse.body")}</p>
      </section>
      <section>
        <h2>{t("legal.terms.ownership.heading")}</h2>
        <p>{t("legal.terms.ownership.body")}</p>
      </section>
      <section>
        <h2>{t("legal.terms.cancellation.heading")}</h2>
        <p>{t("legal.terms.cancellation.body")}</p>
      </section>
      <section>
        <h2>{t("legal.terms.liability.heading")}</h2>
        <p>{t("legal.terms.liability.body")}</p>
      </section>
      <section>
        <h2>{t("legal.terms.contact.heading")}</h2>
        <p>
          {t("legal.terms.contact.body")} {LEGAL_CONTACT}.
        </p>
      </section>
    </LegalPage>
  );
}
