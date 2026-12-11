/**
 * Combobox (Popover + cmdk). Unlike a `<datalist>`, it opens with every option (the search box
 * starts empty) and the current value checked and highlighted. With `allowCustom`, a typed text
 * that is not an option can be used as the value ("Usar «…»").
 */
import { useState } from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { optionsWithCurrent, type ComboOption } from "@/lib/combobox/options";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function Combobox({
  id,
  value,
  currentLabel,
  options,
  onChange,
  placeholder,
  searchPlaceholder,
  emptyText,
  allowCustom = false,
  clearable = false,
  clearLabel,
  invalid = false,
  ariaLabelledBy,
}: {
  id?: string;
  value: string;
  /** Label of the current value when it is not among the options (legacy free text). */
  currentLabel?: string;
  options: readonly ComboOption[];
  onChange: (value: string, option: ComboOption | null) => void;
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  allowCustom?: boolean;
  clearable?: boolean;
  /** Accessible name of the clear button, naming what it removes (default "Quitar"). */
  clearLabel?: string;
  invalid?: boolean;
  ariaLabelledBy?: string;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const all = optionsWithCurrent(options, value ? { value, label: currentLabel } : null);
  const current = all.find((o) => o.value === value) ?? null;
  // Highlighted item: the current one when the list opens.
  const [highlight, setHighlight] = useState("");
  const typed = search.trim();
  const canUseTyped =
    allowCustom &&
    typed.length > 0 &&
    !all.some((o) => o.label.toLowerCase() === typed.toLowerCase());

  const pick = (option: ComboOption | null, raw?: string) => {
    onChange(option?.value ?? raw ?? "", option);
    setOpen(false);
  };

  return (
    <Popover
      // modal: scrolling and focus work inside a Dialog.
      modal
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setSearch("");
          setHighlight(current ? `opt:${current.value}` : "");
        }
      }}
    >
      <div className="flex gap-1">
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-labelledby={ariaLabelledBy}
            aria-invalid={invalid || undefined}
            className={cn(
              "h-10 w-full min-w-0 justify-between px-3 font-normal",
              !current && "text-muted-foreground",
            )}
          >
            <span className="truncate">{current ? current.label : placeholder}</span>
            <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden />
          </Button>
        </PopoverTrigger>
        {clearable && current && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-10 w-10 shrink-0"
            aria-label={clearLabel ?? t("common.clear")}
            onClick={() => onChange("", null)}
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
      <PopoverContent
        className="w-[var(--radix-popover-trigger-width)] min-w-[220px] p-0"
        align="start"
      >
        <Command
          value={highlight}
          onValueChange={setHighlight}
          // Search by label / hint only (the item value is an internal key).
          filter={(_value, query, keywords) =>
            (keywords ?? []).join(" ").toLowerCase().includes(query.trim().toLowerCase()) ? 1 : 0
          }
        >
          <CommandInput placeholder={searchPlaceholder} value={search} onValueChange={setSearch} />
          <CommandList>
            <CommandEmpty>{emptyText}</CommandEmpty>
            <CommandGroup>
              {all.map((o) => (
                <CommandItem
                  key={o.value}
                  value={`opt:${o.value}`}
                  keywords={[o.label, o.hint ?? ""]}
                  onSelect={() => pick(o)}
                >
                  <Check
                    className={cn("mr-2 h-4 w-4", o.value === value ? "opacity-100" : "opacity-0")}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  {o.hint && (
                    <span className="ml-2 truncate text-xs text-muted-foreground">{o.hint}</span>
                  )}
                </CommandItem>
              ))}
              {canUseTyped && (
                <CommandItem
                  value={`custom:${typed}`}
                  keywords={[typed]}
                  onSelect={() => pick(null, typed)}
                >
                  <span className="mr-2 h-4 w-4" aria-hidden />
                  {t("common.useTyped", { value: typed })}
                </CommandItem>
              )}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
