import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Mail, Send, X } from "lucide-react";
import { HumiAvatar } from "@/components/humi-avatar";
import {
  humiGreeting,
  SUPPORT_EMAIL,
  humiReply,
  menuReply,
  otherReply,
  sectionReply,
  taskReply,
  type HumiChoice,
  type HumiReply,
} from "@/lib/humi";
import { usePeopleStore } from "@/lib/people-store";
import { payrollModel } from "@/lib/payroll-model";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type Message = { id: number; from: "humi" | "user" } & HumiReply;

/** Humi bubble at the bottom right: opening it shows a small chat that guides step by step. */
export function HumiChat() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const [messages, setMessages] = useState<Message[]>(() => [
    { id: 0, from: "humi", ...humiGreeting() },
  ]);
  const nextId = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const store = usePeopleStore();
  const ctx = useMemo(() => {
    const { counts, upcoming, leaving } = payrollModel(
      store,
      new Date().toLocaleDateString("sv-SE"),
    );
    return {
      active: counts.active,
      upcoming: upcoming.length,
      leaving: leaving.filter((p) => p.lifecycle === "En proceso de baja").length,
      exits: counts.exits,
    };
  }, [store]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, typing]);

  /** Shows what the person said and, after a short pause, Humi's answer. */
  const respond = (userText: string, reply: () => HumiReply) => {
    if (typing) return;
    setMessages((m) => [...m, { id: nextId.current++, from: "user", text: userText }]);
    setTyping(true);
    window.setTimeout(() => {
      setMessages((m) => [...m, { id: nextId.current++, from: "humi", ...reply() }]);
      setTyping(false);
    }, 550);
  };

  const ask = (question: string) => {
    const text = question.trim();
    if (!text) return;
    setInput("");
    respond(text, () => humiReply(text, ctx));
  };

  const choose = (c: HumiChoice) => {
    const reply =
      c.kind === "section"
        ? () => sectionReply(c.id)
        : c.kind === "task"
          ? () => taskReply(c.section, c.id)
          : c.kind === "other"
            ? () => {
                window.setTimeout(() => inputRef.current?.focus(), 0);
                return otherReply();
              }
            : () => menuReply();
    respond(c.label, reply);
  };

  const lastId = messages[messages.length - 1].id;

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3 print:hidden">
      {open && (
        <section
          role="dialog"
          aria-label={t("humi.chat.dialogLabel")}
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          className="humi-pop flex h-[min(560px,calc(100dvh-7rem))] w-[min(380px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-3xl border border-border huma-humi-bg text-card-foreground shadow-2xl"
        >
          <header className="flex items-center gap-3 bg-ciruela px-4 py-3 text-crema">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-lima">
              <HumiAvatar className="h-8 w-8" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-base font-extrabold leading-tight">Humi</p>
              <p className="text-xs text-crema/75">{t("humi.chat.subtitle")}</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t("humi.chat.close")}
              className="rounded-full p-1.5 transition-colors hover:bg-crema/15"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div
            ref={listRef}
            className="flex-1 space-y-3 overflow-y-auto px-4 py-4"
            aria-live="polite"
          >
            {messages.map((m) => (
              <div key={m.id} className="space-y-2">
                <div className={cn("flex", m.from === "user" ? "justify-end" : "items-end gap-2")}>
                  {m.from === "humi" && <HumiAvatar className="mb-0.5 h-7 w-7 shrink-0" />}
                  <div
                    className={cn(
                      "max-w-[85%] space-y-2 rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed",
                      m.from === "user"
                        ? "rounded-br-md bg-lima text-ciruela"
                        : "rounded-bl-md bg-white/85 shadow-sm dark:bg-card/85",
                    )}
                  >
                    <p>{m.text}</p>
                    {m.steps && (
                      <ol className="space-y-1.5">
                        {m.steps.map((s, i) => (
                          <li key={i} className="flex gap-2">
                            {s.startsWith("💡") ? (
                              <span className="text-muted-foreground">{s}</span>
                            ) : (
                              <>
                                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-ciruela text-[11px] font-bold text-crema">
                                  {i + 1}
                                </span>
                                <span>{s}</span>
                              </>
                            )}
                          </li>
                        ))}
                      </ol>
                    )}
                    {(m.links?.length || m.support) && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {m.links?.map((l) => (
                          <Link
                            key={l.to + l.label}
                            to={l.to}
                            className="inline-flex items-center gap-1 rounded-full border border-ciruela/20 bg-card px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-rosa/25"
                          >
                            {l.label} <ArrowRight className="h-3 w-3" />
                          </Link>
                        ))}
                        {m.support && (
                          <a
                            href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(t("humi.chat.mailSubject"))}`}
                            className="inline-flex items-center gap-1 rounded-full bg-ciruela px-2.5 py-1 text-xs font-medium text-crema transition-opacity hover:opacity-90"
                          >
                            <Mail className="h-3 w-3" /> {SUPPORT_EMAIL}
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                {/* Options are only shown on the last message, so nobody answers something old. */}
                {m.from === "humi" && m.id === lastId && !typing && m.choices && (
                  <div className="flex flex-wrap gap-1.5 pl-9">
                    {m.choices.map((c) => (
                      <button
                        key={`${c.kind}-${c.label}`}
                        type="button"
                        onClick={() => choose(c)}
                        className={cn(
                          "rounded-full border bg-white/70 px-3 py-1.5 text-left text-xs transition-colors dark:bg-card/70",
                          c.kind === "menu"
                            ? "border-dashed border-border text-muted-foreground hover:text-foreground"
                            : c.kind === "other"
                              ? "border-ciruela/30 font-medium hover:bg-rosa/25"
                              : "border-border hover:border-primary/40 hover:bg-rosa/25",
                        )}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {typing && (
              <div className="flex items-end gap-2">
                <HumiAvatar className="mb-0.5 h-7 w-7 shrink-0" />
                <div
                  className="flex gap-1 rounded-2xl rounded-bl-md bg-white/85 px-3.5 py-3 dark:bg-card/85"
                  aria-label={t("humi.chat.typing")}
                >
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      className="humi-dot h-1.5 w-1.5 rounded-full bg-ciruela/60"
                      style={{ animationDelay: `${i * 0.15}s` }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
            className="flex items-center gap-2 border-t border-border/60 bg-white/60 p-3 backdrop-blur-sm dark:bg-card/60"
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t("humi.chat.placeholder")}
              aria-label={t("humi.chat.inputLabel")}
              className="h-10 min-w-0 flex-1 rounded-full border border-input bg-background px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <button
              type="submit"
              disabled={!input.trim() || typing}
              aria-label={t("humi.chat.send")}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ciruela text-crema transition-opacity disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? t("humi.chat.closeBubble") : t("humi.chat.openBubble")}
        aria-expanded={open}
        className="group grid h-16 w-16 place-items-center rounded-full border-[3px] border-ciruela bg-lima shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-celeste"
      >
        <HumiAvatar className="humi-float h-12 w-12" waving />
      </button>
    </div>
  );
}
