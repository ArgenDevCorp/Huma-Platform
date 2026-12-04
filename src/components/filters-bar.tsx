import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const opts = {
  año: ["2026", "2025", "2024"],
  mes: ["Todos", "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio"],
  área: ["Todas", "Ingeniería", "Ventas", "Diseño", "Marketing", "Soporte", "Personas"],
  país: [
    "Todos",
    "España",
    "Argentina",
    "Portugal",
    "México",
    "EE.UU.",
    "Japón",
    "Reino Unido",
    "Alemania",
  ],
  oficina: [
    "Todas",
    "Madrid",
    "Buenos Aires",
    "Lisboa",
    "CDMX",
    "Nueva York",
    "Tokio",
    "Londres",
    "Berlín",
  ],
};

export function FiltersBar() {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
      {(Object.keys(opts) as Array<keyof typeof opts>).map((k) => (
        <Select key={k} defaultValue={opts[k][0]}>
          <SelectTrigger className="h-9 w-[140px] capitalize">
            <SelectValue placeholder={k} />
          </SelectTrigger>
          <SelectContent>
            {opts[k].map((v) => (
              <SelectItem key={v} value={v}>
                {v}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
    </div>
  );
}
