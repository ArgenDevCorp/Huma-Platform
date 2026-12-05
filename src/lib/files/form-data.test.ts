import { describe, expect, it } from "vitest";
import { z } from "zod";
import { formDataValidator } from "./form-data";
import { toFormData } from "./to-form-data";

const schema = z.object({ name: z.string().min(1), size: z.coerce.number().optional() });
const file = () => new File([new Uint8Array([1, 2, 3])], "a.pdf");

describe("formDataValidator", () => {
  it("parses text fields and returns the file", async () => {
    const out = await formDataValidator(
      schema,
      "required",
    )(toFormData({ name: "x", size: 3 }, file()));
    expect(out.name).toBe("x");
    expect(out.size).toBe(3);
    expect(out.file).toBeInstanceOf(File);
  });

  it("ignores unknown text fields", async () => {
    const f = toFormData({ name: "x", extra: "y" }, file());
    expect(await formDataValidator(schema, "required")(f)).not.toHaveProperty("extra");
  });

  it("allows a missing optional file", async () => {
    const out = await formDataValidator(schema, "optional")(toFormData({ name: "x" }));
    expect(out.file).toBeUndefined();
  });

  it.each([
    ["not FormData", { name: "x" } as unknown as FormData, "required"],
    ["missing required file", toFormData({ name: "x" }), "required"],
    ["schema failure", toFormData({ name: "" }, file()), "required"],
    [
      "two files",
      (() => {
        const f = toFormData({ name: "x" }, file());
        f.append("file", file());
        return f;
      })(),
      "required",
    ],
    [
      "file under another key",
      (() => {
        const f = toFormData({ name: "x" });
        f.append("other", file());
        return f;
      })(),
      "optional",
    ],
  ] as const)("rejects %s as invalid", async (_label, data, rule) => {
    await expect(formDataValidator(schema, rule)(data)).rejects.toThrow("invalid");
  });
});

describe("toFormData", () => {
  it("skips undefined and null", () => {
    const f = toFormData({ a: "1", b: undefined, c: null, d: 2 });
    expect([...f.keys()]).toEqual(["a", "d"]);
  });
});
