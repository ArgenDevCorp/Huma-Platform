/**
 * Message catalogs.
 *
 * Each feature owns one namespace file per language:
 *   src/locales/es/<namespace>.ts  (source language, required)
 *   src/locales/en/<namespace>.ts  (same keys as the Spanish file)
 *
 * A namespace file default-exports a flat or nested object of strings.
 * Keys are addressed as "<namespace>.<path>", e.g. t("records.title").
 * Files are discovered automatically, so adding a namespace needs no registration.
 *
 * Interpolation: "Hola {name}" + { name: "Ana" }.
 * Plurals: define "<key>_one" and "<key>_other" and pass { count }.
 */

export type Lang = "es" | "en";
export type MessageTree = { [key: string]: string | MessageTree };

type Module = { default: MessageTree };

const esModules = import.meta.glob<Module>("./es/*.ts", { eager: true });
const enModules = import.meta.glob<Module>("./en/*.ts", { eager: true });

function flatten(tree: MessageTree, prefix: string, out: Record<string, string>) {
  for (const [k, v] of Object.entries(tree)) {
    const key = `${prefix}.${k}`;
    if (typeof v === "string") out[key] = v;
    else flatten(v, key, out);
  }
  return out;
}

function build(modules: Record<string, Module>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [path, mod] of Object.entries(modules)) {
    const ns = path.replace(/^.*\/([^/]+)\.ts$/, "$1");
    flatten(mod.default, ns, out);
  }
  return out;
}

export const catalogs: Record<Lang, Record<string, string>> = {
  es: build(esModules),
  en: build(enModules),
};
