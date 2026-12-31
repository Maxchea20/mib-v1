import type { NextConfig } from "next";

// Every route that edits pictures needs these files, or it fails on Vercel with "Could not load the sharp module".
const SHARP_FILES = [
  "./node_modules/@img/sharp-linux-x64/**/*",
  "./node_modules/@img/sharp-libvips-linux-x64/**/*",
];

const nextConfig: NextConfig = {
  reactCompiler: true,

  allowedDevOrigins: [
    "172.20.10.4",
  ],

  // FFmpeg is a ready-made program file: it must be used from node_modules as it is,
  // not rewritten by the bundler (which breaks its path).
  serverExternalPackages: ["ffmpeg-static"],

  outputFileTracingIncludes: {
    "/api/walkthrough/join": ["./node_modules/ffmpeg-static/ffmpeg"],
    "/api/walkthrough/clip": SHARP_FILES,
    "/api/photos/*": SHARP_FILES,
    "/api/intake/phone/*": SHARP_FILES,
    "/api/video/quick": [
      "./node_modules/ffmpeg-static/ffmpeg",
      ...SHARP_FILES,
    ],
  },
};

export default nextConfig;