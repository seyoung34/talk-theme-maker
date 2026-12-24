// @vitest-environment node
import { createSign, KeyObject } from "node:crypto";
import { expect, it, vi, afterEach } from "vitest";
import { verifyAdmobSsv } from "./admobSsv";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("verifies DER signatures over decoded UTF-8 bytes, rotates keys and rejects malformed or stale rewards", async () => {
  const now = Date.now();
  const query = `ad_unit=42&custom_data=${crypto.randomUUID()}&reward_amount=1&reward_item=%ED%81%AC%EB%A0%88%EB%94%A7%20a+b&user_id=user%40gmail.com&timestamp=${now}&transaction_id=tx`;
  const fetchKeys = vi.fn();
  vi.stubGlobal("fetch", fetchKeys);
  for (const keyId of [1, 2]) {
    const keys = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"],
    );
    const privateKey = KeyObject.from(keys.privateKey);
    const base64 = Buffer.from(
      await crypto.subtle.exportKey("spki", keys.publicKey),
    ).toString("base64");
    let cancel!: (reason: Error) => void;
    if (keyId === 1) {
      fetchKeys.mockReturnValueOnce(
        new Promise((_, reject) => {
          cancel = reject;
        }),
      );
    }
    fetchKeys.mockResolvedValueOnce(
      Response.json({ keys: [{ keyId, base64 }] }),
    );
    const sign = (input: string) =>
      input +
      "&signature=" +
      createSign("SHA256")
        .update(decodeURIComponent(input))
        .sign(privateKey, keyId === 1 ? "base64url" : "base64") +
      "&key_id=" +
      keyId;
    const signed = sign(query);
    if (keyId === 1) {
      // A stalled invocation must not own another invocation's key fetch.
      const stalled = verifyAdmobSsv(signed, "42", now);
      const independent = verifyAdmobSsv(signed, "42", now);
      cancel(new Error("request cancelled"));
      await expect(stalled).rejects.toThrow("request cancelled");
      await expect(independent).resolves.toMatchObject({ transactionId: "tx" });
    }
    expect(await verifyAdmobSsv(signed, "42", now)).toMatchObject({
      transactionId: "tx",
    });
    for (const invalid of [
      signed.replace("%20", "+"),
      sign(query.replace("a+b", "a%26b")),
      sign(query.replace("a+b", "a%3Db")),
      sign(query.replace("a+b", "a%25b")),
      signed.replace("%20", "%FF"),
      sign(query + "&ad_unit=42"),
      sign(query.replace("amount=1", "amount=0")),
      signed + "&extra=1",
    ]) {
      expect(await verifyAdmobSsv(invalid, "42", now)).toBeNull();
    }
    expect(await verifyAdmobSsv(signed, "42", now + 900001)).toBeNull();
    expect(await verifyAdmobSsv(signed, "43", now)).toBeNull();
  }
  expect(fetchKeys).toHaveBeenCalledTimes(3);
});
