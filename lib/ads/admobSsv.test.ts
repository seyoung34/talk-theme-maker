// @vitest-environment node
import { createSign, KeyObject } from "node:crypto";
import { expect, it, vi, afterEach } from "vitest";
import { verifyAdmobSsv } from "./admobSsv";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("verifies DER signatures over exact query bytes, rotates keys and rejects malformed or stale rewards", async () => {
  const now = Date.now();
  const query = `ad_unit=42&custom_data=${crypto.randomUUID()}&reward_amount=1&reward_item=a%20b&timestamp=${now}&transaction_id=tx`;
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
    fetchKeys.mockResolvedValueOnce(
      Response.json({ keys: [{ keyId, base64 }] }),
    );
    const sign = (input: string) =>
      input +
      "&signature=" +
      createSign("SHA256")
        .update(input)
        .sign(privateKey, keyId === 1 ? "base64url" : "base64") +
      "&key_id=" +
      keyId;
    const signed = sign(query);
    expect(await verifyAdmobSsv(signed, "42", now)).toMatchObject({
      transactionId: "tx",
    });
    for (const invalid of [
      signed.replace("%20", "+"),
      sign(query + "&ad_unit=42"),
      sign(query.replace("amount=1", "amount=0")),
      signed + "&extra=1",
    ]) {
      expect(await verifyAdmobSsv(invalid, "42", now)).toBeNull();
    }
    expect(await verifyAdmobSsv(signed, "42", now + 900001)).toBeNull();
    expect(await verifyAdmobSsv(signed, "43", now)).toBeNull();
  }
  expect(fetchKeys).toHaveBeenCalledTimes(2);
});
