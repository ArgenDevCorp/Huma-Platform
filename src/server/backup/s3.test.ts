import { describe, expect, it, vi } from "vitest";
import { EMPTY_SHA256, parseListV2, s3Client, signV4, uriEncode } from "./s3";

const AWS = {
  accessKeyId: "AKIAIOSFODNN7EXAMPLE",
  secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
  region: "us-east-1",
  now: new Date("2013-05-24T00:00:00Z"),
};

describe("signV4", () => {
  // Published example of the AWS S3 docs ("Example: GET Object").
  it("matches the AWS GET Object example signature", async () => {
    const headers = await signV4({
      ...AWS,
      method: "GET",
      url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"),
      headers: { Range: "bytes=0-9" },
      payloadHash: EMPTY_SHA256,
    });
    expect(headers.authorization).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, " +
        "SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, " +
        "Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
    );
    expect(headers.host).toBeUndefined();
  });

  // Published example of the AWS S3 docs ("Example: GET Bucket (List Objects)").
  it("matches the AWS list objects example signature (sorted query)", async () => {
    const headers = await signV4({
      ...AWS,
      method: "GET",
      url: new URL("https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J"),
      headers: {},
      payloadHash: EMPTY_SHA256,
    });
    expect(headers.authorization).toMatch(
      /Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7$/,
    );
  });
});

describe("uriEncode", () => {
  it("encodes reserved characters as S3 expects", () => {
    expect(uriEncode("a b*(c)!'~")).toBe("a%20b%2A%28c%29%21%27~");
  });
});

describe("parseListV2", () => {
  it("reads keys, sizes, dates and the continuation token", () => {
    const xml = `<ListBucketResult><IsTruncated>true</IsTruncated>
      <Contents><Key>a/b&amp;c</Key><LastModified>2026-12-01T00:00:00.000Z</LastModified><Size>12</Size></Contents>
      <Contents><Key>d</Key><LastModified>2026-12-02T00:00:00.000Z</LastModified><Size>0</Size></Contents>
      <NextContinuationToken>tok==</NextContinuationToken></ListBucketResult>`;
    const page = parseListV2(xml);
    expect(page.objects).toEqual([
      { key: "a/b&c", size: 12, lastModified: new Date("2026-12-01T00:00:00Z") },
      { key: "d", size: 0, lastModified: new Date("2026-12-02T00:00:00Z") },
    ]);
    expect(page.next).toBe("tok==");
    expect(parseListV2("<IsTruncated>false</IsTruncated>").next).toBeUndefined();
  });
});

describe("s3Client", () => {
  it("builds path-style URLs under the endpoint path and follows pagination", async () => {
    const pages = [
      "<IsTruncated>true</IsTruncated><Contents><Key>x</Key><Size>1</Size></Contents><NextContinuationToken>t2</NextContinuationToken>",
      "<IsTruncated>false</IsTruncated><Contents><Key>y</Key><Size>2</Size></Contents>",
    ];
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: URL | RequestInfo) => {
      urls.push(String(url));
      return new Response(pages.shift());
    });
    const client = s3Client(
      {
        endpoint: "http://127.0.0.1:54321/storage/v1/s3/",
        region: "local",
        bucket: "org-files",
        accessKeyId: "k",
        secretAccessKey: "s",
      },
      fetchImpl as unknown as typeof fetch,
    );
    const objects = await client.list("p/");
    expect(objects.map((o) => o.key)).toEqual(["x", "y"]);
    expect(urls[0]).toBe("http://127.0.0.1:54321/storage/v1/s3/org-files?list-type=2&prefix=p%2F");
    expect(urls[1]).toContain("continuation-token=t2");
  });

  it("throws S3Error on failures and returns null on HEAD 404", async () => {
    const fetchImpl = vi.fn(async (_: unknown, init?: RequestInit) =>
      init?.method === "HEAD"
        ? new Response(null, { status: 404 })
        : new Response("no", { status: 403 }),
    );
    const client = s3Client(
      {
        endpoint: "https://r2.example",
        region: "auto",
        bucket: "b",
        accessKeyId: "k",
        secretAccessKey: "s",
      },
      fetchImpl as unknown as typeof fetch,
    );
    expect(await client.head("a/b")).toBeNull();
    await expect(client.get("a/b")).rejects.toMatchObject({ op: "get", status: 403 });
  });
});
