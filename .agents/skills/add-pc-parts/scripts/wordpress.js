// For a wp-admin tab that is already signed in. `parts.mjs serve <port> <drafts.json>` gives the line that loads it.
const local = new URL("./", import.meta.url);
const page = async (url) => new DOMParser().parseFromString(await (await fetch(url, { credentials: "include", cache: "no-store" })).text(), "text/html");
const rows = async (query) => [...(await page(`/wp-admin/edit.php?post_type=component&${query}`)).querySelectorAll("#the-list tr[id^=post-]")];
const sheet = (id) => page(`/wp-admin/post.php?post=${id}&action=edit`);
const nonce = async () => (await (await fetch("/wp-admin/admin-ajax.php?action=rest-nonce", { credentials: "include" })).text()).trim();
async function idOf(slug) {
  const [row] = await rows(`name=${encodeURIComponent(slug)}`);
  if (!row) throw new Error(`Aucune fiche ${slug}`);
  return row.id.replace("post-", "");
}
async function save(form, values) {
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  await fetch("/wp-admin/post.php", { method: "POST", credentials: "include", body: form });
  return sheet(form.get("post_ID"));
}
const DRAFT = { post_status: "draft", save: "Enregistrer le brouillon", _acf_changed: "1" };

/* ACF keeps a hidden copy of the fields of repeated rows. */
const fieldsOf = (doc) => new Map([...doc.querySelectorAll("#post .acf-field[data-name]")]
  .filter((field) => field.dataset.name && !field.closest(".acf-clone")).map((field) => [field.dataset.name, field]));
const inputsOf = (field) => [...field.querySelectorAll('input[name^="acf["],select[name^="acf["],textarea[name^="acf["]')]
  .filter((input) => input.closest(".acf-field") === field);
const isBox = (input) => ["checkbox", "radio"].includes(input.type);
const choicesOf = (field) => (field.dataset.type === "true_false" ? [] : inputsOf(field)
  .flatMap((input) => (input.tagName === "SELECT" ? [...input.options].map(({ value }) => value) : isBox(input) ? [input.value] : [])).filter(Boolean));
function valueOf(field) {
  const inputs = inputsOf(field);
  if (field.dataset.type === "true_false") return inputs.some((input) => isBox(input) && input.checked);
  const values = inputs.flatMap((input) => (input.tagName === "SELECT"
    ? [...input.options].filter((option) => option.hasAttribute("selected")).map(({ value }) => value)
    : isBox(input) && !input.checked ? [] : [input.value]));
  return values.filter(Boolean).join("|").replace(/\r/g, "");
}
const stateOf = (doc) => ({
  title: doc.querySelector("#title")?.value, slug: doc.querySelector("#post_name")?.value, status: doc.querySelector("#hidden_post_status")?.value,
});
function describe(doc) {
  const values = {}, empty = [], choices = {};
  for (const [name, field] of fieldsOf(doc)) {
    if (!inputsOf(field).length) continue;
    const value = valueOf(field), list = choicesOf(field);
    if (value === "" || value === false) empty.push(name); else values[name] = value;
    if (list.length) choices[name] = list;
  }
  return { ...stateOf(doc), values, empty, choices };
}

/** A sheet as WordPress keeps it: filled fields, names of the empty ones, and the choices of each list. */
export const read = async (slug) => describe(await sheet(await idOf(slug)));

/** The number of a category or a brand, from its name or its slug. */
async function term(taxonomy, label) {
  const doc = await page(`/wp-admin/edit-tags.php?taxonomy=${taxonomy}&post_type=component&s=${encodeURIComponent(label)}`);
  const row = [...doc.querySelectorAll("#the-list tr[id^=tag-]")]
    .find((one) => [".row-title", ".column-slug"].some((cell) => one.querySelector(cell)?.textContent.trim() === label));
  if (!row) throw new Error(`${label} n'existe pas dans ${taxonomy}`);
  return row.id.replace("tag-", "");
}

/** A new draft, then what `read` says about it. The technical fields come with the category. */
export async function create(slug, title, category, brand) {
  const named = (await rows(`s=${encodeURIComponent(title)}`)).filter((row) => row.querySelector(".row-title")?.textContent === title);
  const [twin] = [...await rows(`name=${encodeURIComponent(slug)}`), ...named];
  if (twin) throw new Error(`${title} existe déjà : ${twin.querySelector(".post_name")?.textContent}`);
  const choices = { component_category_selection: await term("component_category", category), manufacturer: await term("component_brand", brand) };
  const doc = await page("/wp-admin/post-new.php?post_type=component"), form = new FormData(doc.querySelector("#post")), fields = fieldsOf(doc);
  if (form.get("post_type") !== "component" || form.get("original_post_status") !== "auto-draft") throw new Error("Formulaire inattendu");
  for (const [name, value] of Object.entries(choices)) form.set(inputsOf(fields.get(name)).at(-1).name, value);
  const saved = describe(await save(form, { ...DRAFT, post_title: title, post_name: slug }));
  if (saved.status !== "draft" || saved.values.manufacturer !== choices.manufacturer) {
    throw new Error(`${title} mal enregistré : ${brand} a-t-elle ${category} dans ses catégories compatibles ?`);
  }
  return saved;
}

/** Fills a draft: { field_name: value or list of values }. Saves nothing if a field or a choice does not exist. */
export async function fill(slug, values) {
  const doc = await sheet(await idOf(slug)), fields = fieldsOf(doc), form = new FormData(doc.querySelector("#post"));
  if (stateOf(doc).status !== "draft") throw new Error(`${slug} n'est pas un brouillon`);
  for (const [name, value] of Object.entries(values)) {
    const field = fields.get(name);
    if (!field) throw new Error(`Champ inconnu : ${name}`);
    const list = [value].flat(), choices = choicesOf(field), wrong = choices.length ? list.filter((one) => !choices.includes(String(one))) : [];
    if (wrong.length) throw new Error(`${name} : ${wrong.join(", ")} n'est pas parmi ${choices.join(", ")}`);
    const key = inputsOf(field).at(-1).name;
    form.delete(key);
    for (const one of list) form.append(key, typeof one === "boolean" ? String(Number(one)) : String(one));
  }
  const saved = await save(form, DRAFT), after = fieldsOf(saved);
  const wrong = Object.entries(values)
    .map(([name, value]) => ({ name, sent: typeof value === "boolean" ? value : [value].flat().join("|"), kept: valueOf(after.get(name)) }))
    .filter(({ sent, kept }) => sent !== kept);
  return { ...stateOf(saved), saved: Object.keys(values).length - wrong.length, wrong };
}

/** Sends a finished model of model3d/ once, checks the file online, and links it to its draft. */
export async function model(slug, name = `${slug}-anchors.glb`) {
  const local3d = await fetch(new URL(name, local)), headers = { "X-WP-Nonce": await nonce() };
  if (!local3d.ok) throw new Error(`${name} n'est pas dans model3d/`);
  const body = await local3d.arrayBuffer();
  const search = `/wp-json/wp/v2/media?per_page=100&_fields=id,source_url&search=${encodeURIComponent(name.replace(/\.glb$/, ""))}`;
  let file = (await (await fetch(search, { credentials: "include", headers })).json()).find(({ source_url }) => source_url.endsWith(`/${name}`));
  if (!file) {
    const sent = await fetch("/wp-json/wp/v2/media", {
      method: "POST", credentials: "include", body,
      headers: { ...headers, "Content-Type": "model/gltf-binary", "Content-Disposition": `attachment; filename="${name}"` },
    });
    file = await sent.json();
    if (!sent.ok) throw new Error(file.message);
  }
  const hash = async (data) => String(new Uint8Array(await crypto.subtle.digest("SHA-256", data)));
  const online = await (await fetch(file.source_url, { cache: "no-store" })).arrayBuffer();
  if (await hash(online) !== await hash(body)) throw new Error(`Un autre ${name} est déjà en ligne : donne un nouveau nom à ce modèle`);
  return { url: file.source_url, ...await fill(slug, { model_3d_glb: file.id }) };
}

/** Reads every draft with the query of the site, and saves them in the file given to `serve`. */
export async function drafts() {
  const { path, query } = await (await fetch(new URL("query", local))).json();
  const { data, errors } = await (await fetch(path, {
    method: "POST", credentials: "include", headers: { "Content-Type": "application/json", "X-WP-Nonce": await nonce() },
    body: JSON.stringify({ query: query.replace("after: $after", "after: $after, where: { status: DRAFT }") }),
  })).json();
  if (errors) throw new Error(errors.map(({ message }) => message).join(" "));
  const { nodes } = data.components;
  await fetch(local, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(nodes) });
  return nodes.map(({ slug, componentGeneral: general }) => ({ slug, price: general?.currentPrice ?? general?.msrp, model: general?.model3dGlb?.node?.mediaItemUrl }));
}

/** Puts drafts online, one after the other: the last one comes first in its list on the site. */
export async function publish(...slugs) {
  const online = [];
  for (const slug of slugs) {
    const doc = await sheet(await idOf(slug)), form = new FormData(doc.querySelector("#post"));
    if (stateOf(doc).status !== "draft") throw new Error(`${slug} n'est pas un brouillon. Déjà publiés : ${online.map((one) => one.slug).join(", ") || "aucun"}`);
    form.delete("save");
    online.push(stateOf(await save(form, { post_status: "publish", visibility: "public", publish: "Publier" })));
    // Two sheets published in the same second have no order.
    await new Promise((next) => setTimeout(next, 1300));
  }
  return online;
}
