import { cn } from "@/lib/utils";

/**
 * Humi: personaje de HUMA. Un cuerpito redondo y blando, con un brote lima en la cabeza
 * (crecimiento) y cachetes rosa. Saluda con el brazo derecho (clase .humi-wave).
 */
export function HumiAvatar({
  className,
  waving = false,
}: {
  className?: string;
  waving?: boolean;
}) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden className={cn("overflow-visible", className)}>
      {/* brazos (detrás del cuerpo) */}
      <ellipse
        cx="17"
        cy="62"
        rx="6"
        ry="11"
        transform="rotate(28 17 62)"
        fill="#FFFDF8"
        stroke="#3A1747"
        strokeWidth="3"
      />
      <g className={cn(waving && "humi-wave")} style={{ transformOrigin: "78px 56px" }}>
        <ellipse
          cx="85"
          cy="46"
          rx="6"
          ry="11"
          transform="rotate(32 85 46)"
          fill="#FFFDF8"
          stroke="#3A1747"
          strokeWidth="3"
        />
      </g>
      {/* brote */}
      <path
        d="M50 18C50 13 50 10 51 6"
        fill="none"
        stroke="#3A1747"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M50 12C43 6 35 8 35 8C38 15 46 16 50 12Z"
        fill="#E8FD65"
        stroke="#3A1747"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M51 9C57 2 65 4 65 4C62 11 55 12 51 9Z"
        fill="#E8FD65"
        stroke="#3A1747"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {/* cuerpo */}
      <path
        d="M50 17C73 17 85 35 85 57C85 79 70 92 50 92C30 92 15 79 15 57C15 35 27 17 50 17Z"
        fill="#FFFDF8"
        stroke="#3A1747"
        strokeWidth="3"
      />
      <ellipse cx="50" cy="77" rx="23" ry="11" fill="#A9C9EE" opacity="0.4" />
      {/* cara */}
      <ellipse cx="39" cy="51" rx="3.8" ry="4.8" fill="#3A1747" />
      <ellipse cx="61" cy="51" rx="3.8" ry="4.8" fill="#3A1747" />
      <circle cx="40.3" cy="49.2" r="1.3" fill="#FFFDF8" />
      <circle cx="62.3" cy="49.2" r="1.3" fill="#FFFDF8" />
      <ellipse cx="31" cy="60" rx="5.5" ry="3.2" fill="#FF9EC7" opacity="0.85" />
      <ellipse cx="69" cy="60" rx="5.5" ry="3.2" fill="#FF9EC7" opacity="0.85" />
      <path
        d="M44 60Q50 66.5 56 60"
        fill="none"
        stroke="#3A1747"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
