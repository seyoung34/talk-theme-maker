import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import sharp from "sharp";
import { bubble, check, digest, domain } from "./core.mjs";

export async function preparePatch(o) {
  if (o.command === "preview" && o.file === undefined) return [];
  const { role, platform, image, color } = o;
  const doc =
    o.file !== undefined
      ? JSON.parse(readFileSync(o.file, "utf8"))
      : { version: 1, changes: [{ role, platform, image, color }] };
  check(
    doc?.version === 1 &&
      Object.keys(doc).length === 2 &&
      Array.isArray(doc.changes) &&
      doc.changes.length,
    "invalid patch v1",
  );
  const changes = [];
  for (const c of doc.changes) {
    check(
      c &&
        Object.keys(c).every((k) =>
          [
            "role",
            "platform",
            "image",
            "color",
            "geometry",
            "markers",
            "insets",
            "stretch",
          ].includes(k),
        ),
      "unknown patch field",
    );
    const { role, platform, image, color } = c;
    check(domain.isCanonicalRole(role), "unknown role");
    check(
      platform === undefined || ["android", "ios"].includes(platform),
      "invalid platform",
    );
    check(
      (image === undefined) !== (color === undefined),
      "choose image or color",
    );
    const isBubble = domain.isBubbleRole(role);
    check(
      isBubble ||
        !["geometry", "markers", "insets", "stretch"].some((k) => k in c),
      "unexpected bubble data",
    );
    if (color !== undefined) {
      check(
        typeof color === "string" &&
          (color === "auto" || /^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(color)),
        "invalid color",
      );
      changes.push({ role, platform, color });
      continue;
    }
    check(typeof image === "string" && image.trim(), "invalid image");
    const data = readFileSync(
      path.resolve(o.file ? path.dirname(o.file) : ".", image),
    );
    const { format, width, height } = await sharp(data).metadata();
    check(format === "png", "PNG required");
    await sharp(data).stats();
    let geometry;
    if (isBubble) {
      check(platform, "bubble requires platform");
      const border = /\.9\.png$/i.test(image) ? 2 : 0;
      const w = width - border,
        h = height - border;
      if (c.geometry) geometry = domain.parseBubbleGeometry(c.geometry);
      else {
        bubble(c, w, h);
        geometry =
          platform === "android"
            ? domain.androidMarkersToBubbleGeometry(c.markers, w, h)
            : { contentInsets: c.insets, stretch: c.stretch };
      }
      check(
        geometry &&
          w > 0 &&
          h > 0 &&
          isDeepStrictEqual(
            domain.normalizeBubbleGeometry(geometry, w, h),
            geometry,
          ),
        "invalid geometry",
      );
    }
    changes.push({
      role,
      platform,
      name: path.basename(image),
      sha: digest(data),
      base64: data.toString("base64"),
      geometry,
    });
  }
  return changes;
}

const canonical = (value) =>
  Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === "object"
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((k) => [k, canonical(value[k])]),
        )
      : value;

export async function executePatch(o, changes, current, call, ref, start) {
  const out = o.out ?? o.preview;
  const { screens, plan, error } = await call("planPatch", {
    current,
    changes,
    render: !!out,
  });
  check(!error, error);
  const variants = [...current.variants].sort((a, b) =>
    a.id.localeCompare(b.id),
  );
  const planHash = digest(
    JSON.stringify(
      canonical({
        ref,
        bundle: current.bundle,
        variants,
        changes: changes.map(({ base64, ...rest }) => rest),
        plan,
      }),
    ),
  );
  if (o.apply)
    check(planHash === o.plan, "planHash mismatch; repeat dry-run", 3);
  if (out) await writePreview(out, screens, plan, changes);
  if (!o.apply) return { planHash, plan };
  start();
  const saved = await call("commitPatch");
  check(saved.ok, "partial save; inspect backup", 2);
  return { planHash, plan, saved };
}

async function writePreview(dir, screens, plan, changes) {
  mkdirSync(dir, { recursive: true });
  for (const [platform, pair] of Object.entries(screens)) {
    const tiles = [];
    for (const [column, side] of ["before", "after"].entries()) {
      for (const [i, id] of [
        "friends",
        "chats",
        "chatroom",
        "profile",
      ].entries()) {
        const input = Buffer.from(pair[side][id], "base64");
        await sharp(input)
          .png()
          .toFile(path.join(dir, platform + "-" + side + "-" + id + ".png"));
        tiles.push({
          input: await sharp(input)
            .resize(320, 640, { fit: "contain", background: "#fff" })
            .png()
            .toBuffer(),
          left: column * 320,
          top: i * 640,
        });
      }
    }
    let top = 2560;
    for (const item of plan.filter(
      (x) => x.platform === platform && x.warning && x.sha,
    )) {
      const input = Buffer.from(
        changes.find((c) => c.sha === item.sha).base64,
        "base64",
      );
      writeFileSync(
        path.join(dir, platform + "-" + item.role + "-original.png"),
        input,
      );
      tiles.push({
        input: await sharp(input)
          .resize(640, 320, { fit: "contain", background: "#eee" })
          .png()
          .toBuffer(),
        left: 0,
        top,
      });
      top += 320;
    }
    await sharp({
      create: { width: 640, height: top, channels: 3, background: "#fff" },
    })
      .composite(tiles)
      .png()
      .toFile(path.join(dir, platform + "-compare.png"));
  }
}
