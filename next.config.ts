import type { NextConfig } from "next";

const nextConfig: NextConfig = process.env.WEDDING_TEST_TSCONFIG
  ? {
      distDir: process.env.WEDDING_TEST_BUILD_DIR,
      typescript: { tsconfigPath: process.env.WEDDING_TEST_TSCONFIG },
    }
  : {};

export default nextConfig;
