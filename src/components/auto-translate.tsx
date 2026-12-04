import { useEffect } from "react";
import { useT } from "@/lib/i18n";
import { EN_DICT, EN_PATTERNS } from "@/lib/i18n-dict";

/**
 * Traduce automáticamente todo el texto visible del panel (texto, placeholders,
 * títulos) cuando el idioma es inglés, y lo restaura al volver a español.
 */
const ORIGINAL = new WeakMap<Node, string>();
const ATTRS = ["placeholder", "title", "aria-label"] as const;

function tr(s: string): string | null {
  const key = s.trim();
  if (!key) return null;
  const hit = EN_DICT[key];
  if (hit) return s.replace(key, hit);
  for (const [re, out] of EN_PATTERNS) {
    // Las partes variables (ej. "Área" en "Todos · Área") también pasan por el diccionario.
    if (re.test(key))
      return s.replace(
        key,
        key.replace(re, (...m) =>
          out.replace(/\$(\d)/g, (_, i) => EN_DICT[m[Number(i)]] ?? m[Number(i)]),
        ),
      );
  }
  return null;
}

function translateNode(root: Node, en: boolean) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n: Node | null = walker.currentNode.nodeType === 3 ? walker.currentNode : walker.nextNode();
  while (n) {
    const parent = n.parentElement;
    if (
      parent &&
      !["SCRIPT", "STYLE", "TEXTAREA"].includes(parent.tagName) &&
      !parent.isContentEditable
    ) {
      const cur = n.nodeValue ?? "";
      if (en) {
        const orig = ORIGINAL.get(n);
        const base = orig !== undefined && tr(orig) !== null && cur === tr(orig) ? orig : cur;
        const out = tr(base);
        if (out && out !== cur) {
          ORIGINAL.set(n, base);
          n.nodeValue = out;
        }
      } else {
        const orig = ORIGINAL.get(n);
        if (orig !== undefined && cur === tr(orig)) n.nodeValue = orig;
      }
    }
    n = walker.nextNode();
  }
  if (root instanceof Element || root instanceof Document) {
    const els = (root as Element).querySelectorAll?.("[placeholder],[title],[aria-label]") ?? [];
    els.forEach((el) => {
      ATTRS.forEach((a) => {
        const v = el.getAttribute(a);
        if (v == null) return;
        const dk = `data-orig-${a}`;
        if (en) {
          const out = tr(v);
          if (out) {
            el.setAttribute(dk, v);
            el.setAttribute(a, out);
          }
        } else {
          const o = el.getAttribute(dk);
          if (o != null) {
            el.setAttribute(a, o);
            el.removeAttribute(dk);
          }
        }
      });
    });
  }
}

export function AutoTranslate() {
  const { lang } = useT();
  useEffect(() => {
    const en = lang === "en";
    translateNode(document.body, en);
    if (!en) return;
    let busy = false;
    const obs = new MutationObserver((muts) => {
      if (busy) return;
      busy = true;
      for (const m of muts) {
        if (m.type === "characterData") translateNode(m.target, true);
        m.addedNodes.forEach((a) => translateNode(a, true));
      }
      obs.takeRecords();
      busy = false;
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => obs.disconnect();
  }, [lang]);
  return null;
}
