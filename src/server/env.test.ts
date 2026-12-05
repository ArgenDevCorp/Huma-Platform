import { describe, expect, it } from "vitest";
import { normalizeSupabaseUrl } from "./env";

describe("normalizeSupabaseUrl", () => {
  it.each([
    ["https://abc.supabase.co", "https://abc.supabase.co"],
    ["https://abc.supabase.co/", "https://abc.supabase.co"],
    ["https://abc.supabase.co/rest/v1/", "https://abc.supabase.co"],
    ["https://abc.supabase.co/rest/v1", "https://abc.supabase.co"],
    [" https://abc.supabase.co/auth/v1 ", "https://abc.supabase.co"],
    ["http://127.0.0.1:44321", "http://127.0.0.1:44321"],
  ])("%s -> %s", (raw, expected) => {
    expect(normalizeSupabaseUrl(raw)).toBe(expected);
  });
});
