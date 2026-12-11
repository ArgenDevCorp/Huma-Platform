/**
 * Date input with min/max that never fails silently: the bounds constrain the picker AND a typed
 * date outside them (or an incomplete one) shows an inline error explaining the rule. The form
 * still has to block its save with `dateBoundsError(value, bounds)` (src/lib/date-bounds.ts).
 */
import { useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { dateBoundsError, dateBoundsMessage } from "@/lib/date-bounds";
import { useT } from "@/lib/i18n";
import { formatDate } from "@/lib/people/display";
import { cn } from "@/lib/utils";

type Props = Omit<ComponentProps<"input">, "type" | "value" | "onChange" | "min" | "max"> & {
  id: string;
  value: string;
  onChange: (value: string) => void;
  min?: string | null;
  max?: string | null;
  /** Empty is an error once the field was left (default true). */
  required?: boolean;
  /** Always-visible explanation of the rule (e.g. "Hasta ayer: hoy se edita desde el legajo."). */
  rule?: string;
  /** Classes of the wrapper (the input keeps `className`). */
  wrapperClassName?: string;
};

export function DateInput({
  id,
  value,
  onChange,
  min,
  max,
  required = true,
  rule,
  className,
  wrapperClassName,
  onBlur,
  ...rest
}: Props) {
  const { t } = useT();
  const [touched, setTouched] = useState(false);
  // The browser reports "" for a half-typed date; validity.badInput tells it apart from empty.
  const [badInput, setBadInput] = useState(false);
  const bounds = { min, max, required };
  const code = badInput ? "invalid" : dateBoundsError(value, bounds);
  const visible = code !== null && (value !== "" || touched || badInput) && !rest.disabled;
  const msg = code
    ? dateBoundsMessage(code, bounds, (iso) => formatDate(iso, t("payroll.locale")))
    : null;
  const errorId = `${id}-error`;
  const ruleId = `${id}-rule`;
  const describedBy =
    [rest["aria-describedby"], rule ? ruleId : null, visible ? errorId : null]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <div className={cn("space-y-1", wrapperClassName)}>
      <Input
        {...rest}
        id={id}
        type="date"
        min={min ?? undefined}
        max={max ?? undefined}
        value={value}
        aria-invalid={visible || undefined}
        aria-required={required || undefined}
        aria-describedby={describedBy}
        className={className}
        onChange={(e) => {
          setBadInput(e.currentTarget.validity.badInput);
          onChange(e.target.value);
        }}
        onBlur={(e) => {
          setTouched(true);
          setBadInput(e.currentTarget.validity.badInput);
          onBlur?.(e);
        }}
      />
      {rule && (
        <p id={ruleId} className="text-xs text-muted-foreground">
          {rule}
        </p>
      )}
      {visible && msg && (
        <p id={errorId} role="alert" className="text-xs text-destructive">
          {t(msg.key, msg.vars)}
        </p>
      )}
    </div>
  );
}
