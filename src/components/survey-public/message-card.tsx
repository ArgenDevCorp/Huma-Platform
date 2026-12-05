import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

export function SurveyMessageCard({
  icon,
  title,
  description,
  children,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <Card className="p-8 text-center sm:p-10" role="status">
      {icon && (
        <div
          aria-hidden="true"
          className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
        >
          {icon}
        </div>
      )}
      <h1 className="text-2xl font-black tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground" suppressHydrationWarning>
        {description}
      </p>
      {children}
    </Card>
  );
}
