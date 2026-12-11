import { ImageResponse } from "next/og";
import { IconArt } from "@/lib/iconArt";

// /pwa-icon/192, /pwa-icon/512 y /pwa-icon/maskable
export async function GET(_req: Request, ctx: { params: Promise<{ variant: string }> }) {
  const { variant } = await ctx.params;
  const size = variant === "192" ? 192 : 512;
  const pad = variant === "maskable" ? Math.round(size * 0.1) : 0;
  return new ImageResponse(<IconArt size={size} pad={pad} />, {
    width: size,
    height: size,
    headers: { "Cache-Control": "public, max-age=86400" },
  });
}

export function generateStaticParams() {
  return [{ variant: "192" }, { variant: "512" }, { variant: "maskable" }];
}
