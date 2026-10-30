import { useT } from "@/lib/i18n";

/** Título de pantalla traducido automáticamente (ES/EN), en Bricolage ExtraBold y tipo oración. */
export function PageTitle({ children }: { children: string }) {
  const { t } = useT();
  const text = t(children);
  // Los títulos llegan en mayúsculas ("NÓMINA"); el brief los usa en tipo oración ("Nómina").
  const label = text === text.toUpperCase() ? text.charAt(0) + text.slice(1).toLocaleLowerCase("es") : text;
  return <h1 className="text-4xl tracking-tight sm:text-5xl">{label}</h1>;
}
