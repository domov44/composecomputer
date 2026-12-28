// Test only: adds the drafts saved by `parts.mjs serve` to what WordPress gives to a copy of the site.
// DRAFTS=<drafts.json> NODE_OPTIONS="--import <this file>" npx next start -p <port>
import fs from "node:fs";

const drafts = JSON.parse(fs.readFileSync(process.env.DRAFTS, "utf8"));
const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const response = await real(input, init);
  if (typeof init?.body !== "string" || !init.body.includes("GetBuildComponents") || JSON.parse(init.body).variables?.after) return response;
  const json = await response.json(), { nodes } = json.data.components;
  nodes.unshift(...drafts.filter(({ slug }) => !nodes.some((node) => node.slug === slug)));
  return Response.json(json);
};
