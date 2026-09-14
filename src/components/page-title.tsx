import { useT } from "@/lib/i18n";

/** Título de pantalla traducido automáticamente (ES/EN). */
export function PageTitle({ children }: { children: string }) {
  const { t } = useT();
  return <h1 className="text-4xl font-black uppercase tracking-tight">{t(children)}</h1>;
}
