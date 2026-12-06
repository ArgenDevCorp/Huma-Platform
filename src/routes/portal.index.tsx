import { createFileRoute, useRouteContext } from "@tanstack/react-router";
import { useT } from "@/lib/i18n";
import { usePortalMe } from "@/lib/portal/hooks";

export const Route = createFileRoute("/portal/")({
  component: PortalHome,
});

function PortalHome() {
  const { t } = useT();
  const { portalOrgId } = useRouteContext({ from: "/portal" });
  const me = usePortalMe(portalOrgId ?? "");

  if (me.isPending) return <p className="text-sm text-muted-foreground">{t("portal.loading")}</p>;
  if (me.isError || !me.data) {
    return (
      <div className="rounded-md border border-border bg-card p-6 text-center">
        <p className="text-sm">{t("portal.error")}</p>
        <button
          type="button"
          className="mt-3 text-sm font-semibold text-primary hover:underline"
          onClick={() => void me.refetch()}
        >
          {t("portal.retry")}
        </button>
      </div>
    );
  }
  const data = me.data;
  return (
    <section className="space-y-4">
      <h1 className="text-2xl">{t("portal.home.hello", { name: data.firstName })}</h1>
      <div className="rounded-md border border-border bg-card p-4 text-sm">
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {data.position ? (
            <div>
              <dt className="text-xs text-muted-foreground">{t("portal.home.position")}</dt>
              <dd>{data.position}</dd>
            </div>
          ) : null}
          {data.department ? (
            <div>
              <dt className="text-xs text-muted-foreground">{t("portal.home.department")}</dt>
              <dd>{data.department}</dd>
            </div>
          ) : null}
          {data.managerName ? (
            <div>
              <dt className="text-xs text-muted-foreground">{t("portal.home.manager")}</dt>
              <dd>{data.managerName}</dd>
            </div>
          ) : null}
          <div>
            <dt className="text-xs text-muted-foreground">{t("portal.home.hireDate")}</dt>
            <dd>{data.hireDate}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
