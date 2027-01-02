import { createHash, timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { WORDPRESS_TAG } from "@/lib/fetchAPI";

const hash = (text: string) => createHash("sha256").update(text).digest();

/** WordPress calls it when its content changes. */
export async function POST(request: Request) {
  const expected = process.env.REVALIDATE_SECRET;
  if (!expected) return Response.json({ message: "REVALIDATE_SECRET is not configured" }, { status: 503 });

  const received = request.headers.get("x-revalidate-secret") ?? "";
  if (!timingSafeEqual(hash(received), hash(expected))) {
    return Response.json({ message: "Unauthorized" }, { status: 401 });
  }

  // "max" still serves the old answer while the new one loads, so the site survives if WordPress is down.
  revalidateTag(WORDPRESS_TAG, "max");
  return Response.json({ revalidated: true });
}
