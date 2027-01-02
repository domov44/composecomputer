import { unstable_cache } from "next/cache";

const API_URL = process.env.NEXT_PUBLIC_WORDPRESS_API_URL;

/** Seconds before WordPress is asked again. */
const REVALIDATE = 300;

/** On every answer of WordPress: app/api/revalidate refreshes them all at once. */
export const WORDPRESS_TAG = "wordpress";

async function request(query: string, variables?: Record<string, unknown>) {
    if (!API_URL) throw new Error("NEXT_PUBLIC_WORDPRESS_API_URL is not configured");
    const headers: Record<string, string> = { "Content-Type": "application/json" };

    if (process.env.WORDPRESS_AUTH_REFRESH_TOKEN) {
        headers["Authorization"] =
            `Bearer ${process.env.WORDPRESS_AUTH_REFRESH_TOKEN}`;
    }

    // WPGraphQL Plugin must be enabled
    const res = await fetch(API_URL, {
        headers,
        method: "POST",
        body: JSON.stringify({
            query,
            variables,
        }),
    });

    if (!res.ok) throw new Error(`WordPress answered ${res.status}`);
    const json = await res.json();
    if (json.errors) {
        console.error(json.errors);
        throw new Error("Failed to fetch API");
    }
    return json.data;
}

/* not the cache of fetch: GraphQL errors come with a 200, so it would keep them.
   Here an error is never stored, and the last good answer is served instead. */
const cached = unstable_cache(request, [WORDPRESS_TAG], { revalidate: REVALIDATE, tags: [WORDPRESS_TAG] });

export async function fetchAPI(query: string = "", { variables }: { variables?: Record<string, unknown> } = {}) {
    return cached(query, variables);
}
