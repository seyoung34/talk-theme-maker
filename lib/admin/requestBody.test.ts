import { expect, it, vi } from "vitest";
import { BodyTooLargeError, readLimitedJson } from "./requestBody";
const post = (body: BodyInit, headers?: HeadersInit) => new Request("http://localhost", { method: "POST", body, headers, duplex: "half" } as RequestInit);

it("counts UTF-8 bytes and accepts a body exactly at the limit", async () => {
  const body = JSON.stringify("가나");
  expect(await readLimitedJson(post(body), 8)).toBe("가나");
  await expect(readLimitedJson(post(body), 7)).rejects.toBeInstanceOf(BodyTooLargeError);
});
it("stops a stream without a length as soon as it passes the limit", async () => {
  const cancel = vi.fn();
  let sent = 0;
  const stream = new ReadableStream<Uint8Array>({ pull(controller) { sent += 1; controller.enqueue(new Uint8Array(10).fill(32)); }, cancel });
  await expect(readLimitedJson(post(stream), 25)).rejects.toBeInstanceOf(BodyTooLargeError);
  expect(cancel).toHaveBeenCalled();
  expect(sent).toBeLessThan(6);
});
it("refuses a declared oversize and returns null for broken or missing JSON", async () => {
  await expect(readLimitedJson(post("{}", { "content-length": "999" }), 100)).rejects.toBeInstanceOf(BodyTooLargeError);
  expect(await readLimitedJson(post("{"), 100)).toBeNull();
  expect(await readLimitedJson(new Request("http://localhost", { method: "POST" }), 100)).toBeNull();
});
