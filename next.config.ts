import type { NextConfig } from "next";

// Only the Playwright webServer build sets this (see playwright.config.ts). `verify` already runs
// tsc and eslint, so the e2e build skips its duplicate checks. Never set it for normal/production builds.
const skipBuildChecks = process.env.E2E_SKIP_BUILD_CHECKS === "1";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(skipBuildChecks
    ? { typescript: { ignoreBuildErrors: true }, eslint: { ignoreDuringBuilds: true } }
    : {}),
  // Inline the e2e-only editor debug flag as a literal ("1" only for the Playwright build) so a normal
  // build constant-folds the `window.__editorDebug` branch away instead of shipping it behind a runtime check.
  env: {
    NEXT_PUBLIC_E2E_EDITOR_DEBUG: process.env.NEXT_PUBLIC_E2E_EDITOR_DEBUG === "1" ? "1" : "0",
  },
  experimental: {
    // Theme exports contain multiple image files and commonly exceed the
    // middleware's 10MB default. Keep a finite ceiling to bound per-request memory.
    middlewareClientMaxBodySize: "50mb",
  },
  webpack: (config, { webpack }) => {
    // Offline capture only; normal application builds retain the real repository.
    if (process.env.TALKTHEME_CAPTURE_FIXTURES === "1") {
      config.plugins.push(new webpack.NormalModuleReplacementPlugin(
        /systemTemplates\/supabaseRepository$/,
        `${process.cwd()}/scripts/capture/fixtureRepository.ts`,
      ));
    }
    // Some modules under `lib/theme` are compiled twice: by this bundler, and by
    // `services/android-builder/tsconfig.json` for the Cloud Run builder. That config uses
    // `moduleResolution: NodeNext`, which requires an explicit `.js` extension on relative
    // imports; webpack resolves `.ts` by default and fails on the same specifier. Mapping
    // the extension lets one source file satisfy both resolvers.
    //
    // Builder-only files (`catalogSource.ts`, `buildCore.ts`) already used `.js` specifiers
    // without trouble because webpack never reaches them. `catalogTransform.ts` is the one
    // shared module, so it is the one that needs this.
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      ".js": [".ts", ".tsx", ".js"],
    };
    return config;
  },
};

export default nextConfig;
