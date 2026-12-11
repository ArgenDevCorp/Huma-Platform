/** Initials avatar for portal people (no photos yet): a brand tint picked from the name. */
import { initials } from "@/lib/portal/home";
import { cn } from "@/lib/utils";

const TINTS = [
  "bg-[#ffe3ef] text-[#3a1747]", // rosa suave
  "bg-[#f6fec7] text-[#3a1747]", // lima suave
  "bg-[#dfeafa] text-[#3a1747]", // celeste suave
  "bg-[#ece4f0] text-[#3a1747]", // ciruela suave
] as const;

function tint(seed: string): string {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TINTS[h % TINTS.length];
}

const SIZES = {
  xs: "h-7 w-7 text-[10px]",
  sm: "h-9 w-9 text-xs",
  md: "h-11 w-11 text-sm",
  lg: "h-16 w-16 text-lg",
} as const;

export function PersonAvatar({
  firstName,
  lastName,
  size = "sm",
  className,
  ring,
}: {
  firstName: string;
  lastName?: string;
  size?: keyof typeof SIZES;
  className?: string;
  /** White ring for stacked avatars. */
  ring?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid shrink-0 select-none place-items-center rounded-full font-semibold",
        SIZES[size],
        tint(`${firstName} ${lastName ?? ""}`),
        ring && "ring-2 ring-card",
        className,
      )}
    >
      {initials(firstName, lastName)}
    </span>
  );
}
