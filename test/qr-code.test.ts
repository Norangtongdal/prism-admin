import QRCode from "qrcode";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { issueEntryUrl, parseIssueId } from "../src/client/qr-code";

describe("issue QR entry links", () => {
  it("creates the exact web entry URL for issue 7632", () => {
    expect(issueEntryUrl(7632)).toBe("https://wprism.bdev.io/?issue=7632");
  });

  it("accepts only positive safe decimal integer IDs", () => {
    expect(parseIssueId("7632")).toBe(7632);
    for (const invalid of ["", "0", "-2", "1.5", "1e2", "12abc", "9007199254740992"]) {
      expect(parseIssueId(invalid)).toBeNull();
    }
    expect(issueEntryUrl(0)).toBeNull();
    expect(issueEntryUrl(Number.MAX_SAFE_INTEGER + 1)).toBeNull();
  });

  it("generates a PNG QR code that decodes to the exact link", async () => {
    const expected = "https://wprism.bdev.io/?issue=7632";
    const png = await QRCode.toBuffer(expected, {
      errorCorrectionLevel: "M",
      margin: 4,
      width: 512,
      type: "png",
    });
    const image = PNG.sync.read(png);
    const decoded = jsQR(new Uint8ClampedArray(image.data), image.width, image.height);

    expect(decoded?.data).toBe(expected);
  });
});
