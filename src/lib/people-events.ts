import { isCancelledHire, type PayrollPerson } from "@/lib/people/model";
import { translate } from "@/lib/i18n";
export type PeopleEvent = {
  id: string;
  date: string;
  type: "birthday" | "anniversary" | "firstMonth" | "hire" | "exit";
  title: string;
  team: string;
  person: string;
  /** The employee behind the event (location filter of the calendar). */
  employeeId: string;
  auto: boolean;
};
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/**
 * Yearly date of a birthday or anniversary (`MM-DD` of `date`) in `year`. A Feb 29 falls on
 * Feb 28 in non-leap years, the same rule as the birthday mails (`private.email_same_day`).
 */
export function yearlyDate(date: string, year: number): string {
  const md = date.slice(5);
  return `${year}-${md === "02-29" && !isLeap(year) ? "02-28" : md}`;
}

export function peopleEvents(people: PayrollPerson[], year: number): PeopleEvent[] {
  // PL-04: a cancelled hire never started nor left; it has no hire, exit or yearly events.
  return people
    .filter((p) => !isCancelledHire(p))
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
            employeeId: p.id,
            auto: true,
          });
      };
      add("hire", p.joined, translate("shell.events.hire"));
      if (p.exitDate) add("exit", p.exitDate, translate("shell.events.exit"));
      if (p.lifecycle !== "Baja") {
        if (p.birthday)
          add("birthday", yearlyDate(p.birthday, year), translate("shell.events.birthday"));
        if (Number(p.joined.slice(0, 4)) < year)
          add("anniversary", yearlyDate(p.joined, year), translate("shell.events.anniversary"));
        const month = new Date(`${p.joined}T12:00:00Z`);
        month.setUTCMonth(month.getUTCMonth() + 1);
        add("firstMonth", month.toISOString().slice(0, 10), translate("shell.events.firstMonth"));
      }
      return events;
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
