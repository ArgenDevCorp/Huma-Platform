/**
 * Decorative organic background — only soft blurred blobs, no lines.
 * Pointer-events disabled and aria-hidden — purely visual.
 */
export function HeroDecor({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
    >
      <div
        className="absolute -left-24 top-8 h-[440px] w-[440px] rounded-full opacity-50 blur-3xl"
        style={{ background: "radial-gradient(circle, #CBB7FF 0%, transparent 70%)" }}
      />
      <div
        className="absolute right-[-90px] top-28 h-[400px] w-[400px] rounded-full opacity-40 blur-3xl"
        style={{ background: "radial-gradient(circle, #D7F54A 0%, transparent 70%)" }}
      />
      <div
        className="absolute left-1/3 -bottom-24 h-[340px] w-[340px] rounded-full opacity-35 blur-3xl"
        style={{ background: "radial-gradient(circle, #3A1747 0%, transparent 70%)" }}
      />
      <div
        className="absolute right-1/4 bottom-12 h-[300px] w-[300px] rounded-full opacity-30 blur-3xl"
        style={{ background: "radial-gradient(circle, #D7F54A 0%, transparent 70%)" }}
      />
      <div
        className="absolute left-1/2 top-1/2 h-[260px] w-[260px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-20 blur-3xl"
        style={{ background: "radial-gradient(circle, #CBB7FF 0%, transparent 70%)" }}
      />
    </div>
  );
}
