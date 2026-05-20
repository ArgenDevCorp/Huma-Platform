import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const opts = {
  year: ["2026", "2025", "2024"],
  month: ["All", "January", "February", "March", "April", "May", "June"],
  department: ["All", "Engineering", "Sales", "Design", "Marketing", "Support", "People"],
  country: ["All", "Portugal", "Brazil", "USA", "Japan", "Spain", "UK", "Germany"],
  office: ["All", "Lisbon", "Porto", "São Paulo", "New York", "Tokyo", "Madrid", "London", "Berlin"],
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
              <SelectItem key={v} value={v}>{v}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
    </div>
  );
}
