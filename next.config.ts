import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdfkit reads its .afm font metrics from disk at runtime; webpack's
  // server bundle doesn't carry those non-JS assets along, so it must be
  // excluded from bundling and resolved directly from node_modules.
  serverExternalPackages: ["pdfkit"],
  output: "standalone",
};

export default nextConfig;
