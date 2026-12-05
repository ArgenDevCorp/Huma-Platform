import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start/server", () => ({ setResponseStatus: vi.fn() }));
vi.mock("../supabase", () => ({ createAdminClient: vi.fn() }));

const { mapAdminDbError } = await import("./errors");
const { isOwnLogoPath, logoObjectPath, validateLogo } = await import("./branding");

const ORG = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function file(bytes: number[] | Uint8Array, name: string): File {
  return new File([new Uint8Array(bytes)], name);
}

describe("mapAdminDbError", () => {
  it("follows the B2/B3 conventions", () => {
    expect(mapAdminDbError({ code: "42501" })).toBe("forbidden");
    expect(mapAdminDbError({ code: "P0002" })).toBe("not_found");
    expect(mapAdminDbError({ code: "22023" })).toBe("invalid");
    expect(mapAdminDbError({ code: "23514" })).toBe("invalid");
    expect(mapAdminDbError({ code: "23505" })).toBe("duplicate_name");
    expect(mapAdminDbError({ code: "XX000" })).toBe("failed");
    expect(mapAdminDbError(null)).toBe("failed");
  });
});

describe("logo paths", () => {
  it("builds {org}/logo-{uuid}.{ext} from uuids only", () => {
    const path = logoObjectPath(ORG.toUpperCase(), "png", OTHER);
    expect(path).toBe(`${ORG}/logo-${OTHER}.png`);
    expect(() => logoObjectPath("../x", "png")).toThrow("invalid");
    expect(() => logoObjectPath(ORG, "svg")).toThrow("invalid");
  });
  it("only accepts deletes under the organization prefix", () => {
    expect(isOwnLogoPath(ORG, `${ORG}/logo-${OTHER}.webp`)).toBe(true);
    expect(isOwnLogoPath(ORG, `${OTHER}/logo-${ORG}.webp`)).toBe(false);
    expect(isOwnLogoPath(ORG, `${ORG}/../${OTHER}/logo-${ORG}.png`)).toBe(false);
    expect(isOwnLogoPath(ORG, `${ORG}/employees/x`)).toBe(false);
    expect(isOwnLogoPath(ORG, null)).toBe(false);
  });
});

describe("validateLogo", () => {
  it("accepts a PNG by its bytes", async () => {
    const logo = await validateLogo(file([...PNG, 0, 0, 0, 0], "logo.png"));
    expect(logo.mime).toBe("image/png");
    expect(logo.ext).toBe("png");
  });
  it("rejects SVG, PDF and mismatched extensions", async () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    await expect(validateLogo(file(svg, "logo.svg"))).rejects.toThrow("unsupported_type");
    await expect(validateLogo(file(svg, "logo.png"))).rejects.toThrow("unsupported_type");
    const pdf = new TextEncoder().encode("%PDF-1.7 x");
    await expect(validateLogo(file(pdf, "logo.pdf"))).rejects.toThrow("unsupported_type");
    await expect(validateLogo(file([...PNG, 0], "logo.jpg"))).rejects.toThrow("type_mismatch");
  });
  it("rejects empty and oversized files", async () => {
    await expect(validateLogo(file([], "logo.png"))).rejects.toThrow("invalid");
    const big = new Uint8Array(512 * 1024 + 1);
    big.set(PNG);
    await expect(validateLogo(file(big, "logo.png"))).rejects.toThrow("too_large");
  });
});
