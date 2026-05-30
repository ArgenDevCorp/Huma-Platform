import humaIsotype from "@/assets/huma-isotype.png";

type Size = "sm" | "md" | "lg";

const sizes: Record<Size, { img: string; text: string; gap: string }> = {
  sm: { img: "h-11 w-11", text: "text-2xl", gap: "gap-2" },
  md: { img: "h-14 w-14", text: "text-3xl", gap: "gap-2.5" },
  lg: {
    img: "h-20 w-20 sm:h-[88px] sm:w-[88px]",
    text: "text-[2.25rem] sm:text-[2.75rem]",
    gap: "gap-3",
  },
};

/**
 * HUMA wordmark — isotipo + "huma" text (clean lowercase, bold).
 */
export function HumaLogo({ size = "lg" }: { size?: Size }) {
  const s = sizes[size];
  return (
    <span className={`inline-flex items-center ${s.gap}`}>
      <img
        src={humaIsotype}
        alt="HUMA"
        className={`${s.img} object-contain drop-shadow-[0_6px_24px_rgba(110,27,135,0.28)]`}
        style={{ mixBlendMode: "multiply" }}
      />
      <span
        className={`font-black lowercase leading-none tracking-tight text-[#3b1758] dark:text-[#e9d5ff] ${s.text}`}
      >
        huma
      </span>
    </span>
  );
}
