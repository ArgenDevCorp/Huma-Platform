import type { PayrollPerson } from "@/lib/payroll-model";
import { translate } from "@/lib/i18n";
export type PeopleEvent = {
  id: string;
  date: string;
  type: "birthday" | "anniversary" | "firstMonth" | "hire" | "exit";
  title: string;
  team: string;
  person: string;
  auto: boolean;
};
export function peopleEvents(people: PayrollPerson[], year: number): PeopleEvent[] {
  return people
    .flatMap((p) => {
      const events: PeopleEvent[] = [];
      const add = (type: PeopleEvent["type"], date: string, title: string) => {
        if (date.startsWith(`${year}-`))
          events.push({
            id: `${type}-${p.id}-${date}`,
            date,
            type,
            title: `${title} · ${p.name}`,
            team: p.dept,
            person: p.name,
            auto: true,
          });
      };
      add("hire", p.joined, translate("shell.events.hire"));
      if (p.exitDate) add("exit", p.exitDate, translate("shell.events.exit"));
      if (p.lifecycle !== "Baja") {
        if (p.birthday)
          add("birthday", `${year}-${p.birthday.slice(5)}`, translate("shell.events.birthday"));
        if (Number(p.joined.slice(0, 4)) < year)
          add("anniversary", `${year}-${p.joined.slice(5)}`, translate("shell.events.anniversary"));
        const month = new Date(`${p.joined}T12:00:00Z`);
        month.setUTCMonth(month.getUTCMonth() + 1);
        add("firstMonth", month.toISOString().slice(0, 10), translate("shell.events.firstMonth"));
      }
      return events;
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
