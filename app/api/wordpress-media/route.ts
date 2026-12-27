import { NextRequest } from "next/server";

const WORDPRESS_ORIGIN = process.env.NEXT_PUBLIC_WORDPRESS_API_URL
  ? new URL(process.env.NEXT_PUBLIC_WORDPRESS_API_URL).origin
  : null;

export async function GET(request: NextRequest) {
  const source = request.nextUrl.searchParams.get("url");
  if (!source || !WORDPRESS_ORIGIN) {
    return new Response("Missing media URL", { status: 400 });
  }

  let mediaUrl: URL;
  try {
    mediaUrl = new URL(source);
  } catch {
    return new Response("Invalid media URL", { status: 400 });
  }

  const wordpressHostname = new URL(WORDPRESS_ORIGIN).hostname.replace(/^www\./, "");
  const matchesWordPressHost =
    mediaUrl.protocol === "https:" &&
    mediaUrl.hostname.replace(/^www\./, "") === wordpressHostname;

  if (
    !matchesWordPressHost ||
    !mediaUrl.pathname.startsWith("/wp-content/uploads/") ||
    !mediaUrl.pathname.toLowerCase().endsWith(".glb")
  ) {
    return new Response("Unsupported media URL", { status: 400 });
  }

  const upstream = await fetch(mediaUrl, { next: { revalidate: 3600 } });
  if (!upstream.ok || !upstream.body) {
    return new Response("Unable to load 3D model", { status: upstream.status || 502 });
  }

  return new Response(upstream.body, {
    headers: {
      "Content-Type": upstream.headers.get("content-type") || "model/gltf-binary",
      "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
