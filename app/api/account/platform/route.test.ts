import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it, vi } from "vitest";
import { GET, PATCH } from "./route";

vi.mock("@/lib/billing/credits", () => ({ getCurrentUserOrNull: () => ({ id: "test" }) }));
const from = vi.hoisted(() => vi.fn());
it.each([["42703", 200], ["PGRST204", 200], ["42501", 500]] as const)("GET handles %s", async (code, status) => {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ error: { code } }) };
  from.mockReturnValueOnce(query);
  const response = await GET();
  expect(response.status).toBe(status);
  if (response.ok) expect(await response.json()).toEqual({ platform: null });
});

vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ from }) }));

it("protects a learned preference until explicitly replaced", async () => {
  const db = new PGlite();
  try {
    await db.exec("create table profiles(user_id text primary key); insert into profiles values ('test');");
    await db.exec(readFileSync("supabase/migrations/20261227010000_preferred_platform.sql", "utf8"));
    await expect(db.exec("update profiles set preferred_platform = 'bad'")).rejects.toThrow();
    from.mockImplementation(() => {
      let value: string | undefined;
      let onlyNull = false;
      const query = {
        update(input: { preferred_platform: string }) { value = input.preferred_platform; return query; },
        is(column: string, match: null) {
          expect([column, match]).toEqual(["preferred_platform", null]);
          onlyNull = true;
          return query;
        },
        select() { return query; },
        eq(column: string, id: string) {
          expect([column, id]).toEqual(["user_id", "test"]);
          return query;
        },
        async maybeSingle() {
          if (!value) return { data: (await db.query("select * from profiles")).rows[0] };
          const sql = "update profiles set preferred_platform = $1" + (onlyNull ? " where preferred_platform is null" : "");
          return { data: (await db.query(sql + " returning *", [value])).rows[0] };
        },
      };
      return query;
    });
    const patch = async (platform: string, if_null: boolean) => (await PATCH(new Request("http://localhost", {
      method: "PATCH", body: JSON.stringify({ platform, if_null }),
    }))).json();
    expect(await (await GET()).json()).toEqual({ platform: null });
    expect(await patch("ios", true)).toEqual({ platform: "ios" });
    expect(await patch("android", true)).toEqual({ platform: "ios" });
    expect(await patch("android", false)).toEqual({ platform: "android" });
    expect(await patch("ios", true)).toEqual({ platform: "android" });
    await db.exec("delete from profiles");
    expect(await (await GET()).json()).toEqual({ platform: null });
  } finally {
    await db.close();
  }
}, 20000);
