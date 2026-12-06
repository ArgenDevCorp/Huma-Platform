/**
 * B21 T3: a short "browser on system" label from a User-Agent, without dependencies. Unknown or
 * server-side agents (the Worker's own fetch, sessions from before B21) give null, which the
 * screen shows as "Dispositivo desconocido".
 */
export type DeviceLabel = { browser: string; os: string | null };

const BROWSERS: [RegExp, string][] = [
  [/Edg(?:A|iOS)?\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/SamsungBrowser\//, "Samsung Internet"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Version\/[\d.]+.*Safari\//, "Safari"],
];

const SYSTEMS: [RegExp, string][] = [
  [/iPhone|iPad|iPod/, "iOS"],
  [/Android/, "Android"],
  [/Windows NT/, "Windows"],
  [/CrOS/, "ChromeOS"],
  [/Mac OS X|Macintosh/, "macOS"],
  [/Linux/, "Linux"],
];

export function describeUserAgent(ua: string | null | undefined): DeviceLabel | null {
  if (!ua || !/^Mozilla\//.test(ua)) return null;
  const browser = BROWSERS.find(([re]) => re.test(ua))?.[1];
  if (!browser) return null;
  return { browser, os: SYSTEMS.find(([re]) => re.test(ua))?.[1] ?? null };
}
