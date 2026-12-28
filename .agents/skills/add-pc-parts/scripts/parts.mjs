#!/usr/bin/env node
// node parts.mjs list [drafts.json]          every part, what goes with it, and the parts no whole PC can use
// node parts.mjs serve <port> <drafts.json>  gives wordpress.js and the GLB files of model3d/ to a wp-admin tab, and saves the drafts it sends back
import fs from "node:fs";
import http from "node:http";
import { registerHooks } from "node:module";
import path from "node:path";

const root = new URL("../../../../", import.meta.url);
process.loadEnvFile(new URL(".env.local", root));
const wordpress = process.env.NEXT_PUBLIC_WORDPRESS_API_URL;
// The TypeScript files of the site import each other without an extension, and package.json does not say they are modules.
registerHooks({
  resolve(name, context, next) {
    const found = next(/^\.\.?\//.test(name) && !path.extname(name) ? `${name}.ts` : name, context);
    return found.url.endsWith(".ts") ? { ...found, format: "module-typescript" } : found;
  },
});
const { getBuildComponents } = await import(new URL("lib/requests/component.ts", root));

async function list(file) {
  const { toSteps, formatPrice } = await import(new URL("lib/configurator.ts", root));
  const { findIssues } = await import(new URL("lib/compatibility.ts", root));
  const published = await getBuildComponents(), online = new Set(published.map(({ slug }) => slug));
  const drafts = file ? JSON.parse(fs.readFileSync(file, "utf8")).filter(({ slug }) => !online.has(slug)) : [];
  const steps = toSteps([...drafts, ...published]), required = steps.filter(({ optional }) => !optional);
  const facts = (part) => ({ ...part.facts, count: 1 });
  const works = (build, id) => findIssues(build, id).every(({ level }) => level !== "blocking");
  const whole = (build) => {
    const step = required.find(({ id }) => !build[id]);
    return !step || step.parts.some((part) => {
      const next = { ...build, [step.id]: facts(part) };
      return works(next, step.id) && whole(next);
    });
  };
  const alone = [];
  for (const step of steps) {
    console.log(`\n${step.label} (${step.id})`);
    for (const part of step.parts) {
      const build = { [step.id]: facts(part) };
      const partners = steps.flatMap(({ id, parts, optional }) => {
        const good = id === step.id ? parts : parts.filter((other) => works({ ...build, [id]: facts(other) }, id));
        if (good.length === parts.length || (optional && !good.length)) return [];
        return `${id} : ${good.length > 3 ? `${good.length} sur ${parts.length}` : good.map(({ name }) => name).join(", ") || "AUCUN"}`;
      });
      console.log(`  ${part.slug}${online.has(part.slug) ? "" : " (brouillon)"} | ${part.name} | ${part.price ? formatPrice(part.price) : "sans prix"}${part.model ? "" : " | sans GLB"} | ${part.specs.join(", ")}`);
      if (partners.length) console.log(`      ${partners.join(" ; ")}`);
      if (!whole(build)) alone.push(part.slug);
    }
  }
  console.log(`\n${alone.length ? `Aucun PC complet avec : ${alone.join(", ")}` : "Chaque pièce entre dans au moins un PC complet."}`);
}

async function serve(port, file) {
  let query;
  globalThis.fetch = async (_, { body }) => { ({ query } = JSON.parse(body)); return Response.json({ data: null }); };
  await getBuildComponents();
  // wp-admin may live on www.
  const host = (url) => new URL(url).host.replace(/^www\./, "");
  http.createServer((request, response) => {
    const { origin } = request.headers, ours = URL.canParse(origin) && host(origin) === host(wordpress);
    const name = path.basename(new URL(request.url, "http://local").pathname);
    const send = (type, body) => response.writeHead(200, { "content-type": type }).end(body);
    if (ours) response.setHeader("access-control-allow-origin", origin);
    response.setHeader("access-control-allow-headers", "content-type");
    response.setHeader("access-control-allow-private-network", "true");
    if (request.method === "OPTIONS") return response.writeHead(204).end();
    if (request.method === "POST" && ours) {
      let body = "";
      return request.setEncoding("utf8").on("data", (part) => (body += part)).on("end", () => { fs.writeFileSync(file, body); send("text/plain", "ok"); });
    }
    const model = new URL(`model3d/${name}`, root);
    if (name === "wordpress.js") return send("text/javascript", fs.readFileSync(new URL(name, import.meta.url)));
    if (name === "query") return send("application/json", JSON.stringify({ path: new URL(wordpress).pathname, query }));
    if (/^[\w.-]+\.glb$/.test(name) && fs.existsSync(model)) return send("model/gltf-binary", fs.readFileSync(model));
    response.writeHead(404).end();
  }).listen(port, "127.0.0.1", () => console.log(`Dans l'onglet wp-admin : const wp = await import("http://127.0.0.1:${port}/wordpress.js")`));
}

const [command, ...args] = process.argv.slice(2);
if (command === "list") await list(...args);
else if (command === "serve" && args.length === 2) await serve(...args);
else { console.error("Usage : parts.mjs list [drafts.json] | parts.mjs serve <port> <drafts.json>"); process.exitCode = 1; }
