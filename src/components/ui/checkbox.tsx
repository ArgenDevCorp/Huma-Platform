import * as React from "react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";

import { HandTick } from "@/components/brand";
import { cn } from "@/lib/utils";

/**
 * Brand checkbox (manual, p. 36): square with a thin plum border; when checked the
 * hand-drawn pink check mark appears and sticks out of the box.
 */
const Checkbox = React.forwardRef<
  React.ElementRef<typeof CheckboxPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>
>(({ className, ...props }, ref) => (
  <CheckboxPrimitive.Root
    ref={ref}
    className={cn(
      "peer relative grid h-4 w-4 shrink-0 cursor-pointer place-content-center overflow-visible rounded-[2px] border-[1.5px] border-ciruela bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 dark:border-crema",
      className,
    )}
    {...props}
  >
    <CheckboxPrimitive.Indicator className="pointer-events-none absolute inset-0">
      <HandTick
        className="absolute -left-[1px] -top-[5px] h-[22px] w-[22px] text-rosa"
        width={2.4}
      />
    </CheckboxPrimitive.Indicator>
  </CheckboxPrimitive.Root>
));
Checkbox.displayName = CheckboxPrimitive.Root.displayName;

export { Checkbox };
