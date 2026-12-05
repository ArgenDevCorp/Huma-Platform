/**
 * Client IP for audit rows and rate limits (design 3.1). `cf-connecting-ip` is set by
 * Cloudflare and cannot be forged by the client when the Worker sits behind it. Without it
 * (local dev) the socket address is used; `X-Forwarded-For` is never trusted, since any
 * client can send it.
 */
import { getRequestHeader, getRequestIP } from "@tanstack/react-start/server";

const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const IPV6 = /^(?=.*:)[0-9a-fA-F:.]{2,45}$/;

/** Pure part, unit tested: keeps only values Postgres accepts as `inet`. */
export function pickClientIp(
  cfConnectingIp: string | null | undefined,
  socketIp: string | null | undefined,
): string | null {
  for (const raw of [cfConnectingIp, socketIp]) {
    const ip = raw?.trim();
    if (ip && (IPV4.test(ip) || IPV6.test(ip))) return ip;
  }
  return null;
}

export function clientIp(): string | null {
  let header: string | undefined;
  let socket: string | undefined;
  try {
    header = getRequestHeader("cf-connecting-ip");
  } catch {
    header = undefined;
  }
  try {
    socket = getRequestIP();
  } catch {
    socket = undefined;
  }
  return pickClientIp(header, socket);
}
