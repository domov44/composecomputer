#!/usr/bin/env node
// Points d'ancrage des GLB de pièces PC. Sans dépendance. Toutes les distances affichées ou saisies sont en mm.
import fs from "node:fs";
import path from "node:path";

const H = Math.SQRT1_2;
/** Noms admis par type. Un emplacement en plusieurs exemplaires porte un numéro, à partir de 1. */
const TYPES = {
  case: /^slot_(motherboard|psu(_\d+)?|gpu_\d+|pcie-switch)$/,
  motherboard: /^(plug|slot_cpu(_\d+)?(_pin_1)?|slot_ram_\d+|slot_gpu(_\d+)?)$/,
  cpu: /^plug(_pin_1)?$/, ram: /^plug$/, gpu: /^plug$/, psu: /^plug$/, "pcie-switch": /^plug$/,
};
/** Au moins un nom par ligne doit être présent. */
const REQUIRED = {
  case: [["slot_motherboard"], ["slot_psu", "slot_psu_1"]],
  motherboard: [["plug"], ["slot_cpu", "slot_cpu_1"], ["slot_ram_1"], ["slot_ram_2"]],
  cpu: [["plug"], ["plug_pin_1"]], ram: [["plug"]], gpu: [["plug"]], psu: [["plug"]], "pcie-switch": [["plug"]],
};
const ROTATIONS = { slot_motherboard: [0.5, -0.5, 0.5, 0.5], slot_psu: [0, 0, 1, 0], slot_cpu: [-H, 0, 0, H], slot_ram: [0, -H, 0, H] };
const rotationOf = (name) => (name.endsWith("_pin_1") ? undefined : ROTATIONS[name.replace(/_\d+$/, "")]);
const isAnchor = (name) => Object.values(TYPES).some((pattern) => pattern.test(name ?? ""));
/** Un serveur a sa carte mère à plat : les rotations de la convention des tours ne s'y appliquent pas. */
const isServer = (names) => names.some((name) => ["slot_cpu_1", "slot_gpu_1", "slot_psu_1", "slot_pcie-switch"].includes(name));
const ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

const fail = (text) => { console.error(`ERREUR : ${text}`); process.exit(1); };
const show = (v) => v.map((n) => +n.toFixed(1)).join(", ");

function read(file) {
  const data = fs.readFileSync(file);
  if (data.length < 20 || data.toString("latin1", 0, 4) !== "glTF" || data.readUInt32LE(4) !== 2) fail(`${file} n'est pas un GLB 2.0`);
  const end = 20 + data.readUInt32LE(12);
  const json = JSON.parse(data.subarray(20, end));
  json.nodes ??= [];
  return { json, head: data.subarray(0, 20), rest: data.subarray(end), bin: data.subarray(end + 8), scene: json.scenes[json.scene ?? 0] };
}

function multiply(a, b) {
  const out = Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

function local({ matrix, translation: t = [0, 0, 0], rotation: [x, y, z, w] = [0, 0, 0, 1], scale: s = [1, 1, 1] }) {
  return matrix ?? [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    ...t, 1];
}

/** Inverse d'une matrice sans échelle. */
function invert(m) {
  const r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0];
  const t = [0, 1, 2].map((i) => -(r[i] * m[12] + r[4 + i] * m[13] + r[8 + i] * m[14]));
  return [...r, ...t, 1];
}

const apply = (m, v) => [0, 1, 2].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r]);

const FORMATS = { 5120: [1, "readInt8", 127], 5121: [1, "readUInt8", 255], 5122: [2, "readInt16LE", 32767], 5123: [2, "readUInt16LE", 65535], 5125: [4, "readUInt32LE", 1], 5126: [4, "readFloatLE", 1] };
function values(glb, index, width) {
  const a = glb.json.accessors[index];
  const view = glb.json.bufferViews?.[a.bufferView];
  if (!view || a.sparse || view.extensions?.EXT_meshopt_compression || view.extensions?.KHR_meshopt_compression) fail("géométrie compressée : mesure le GLB avant compression (Draco, meshopt)");
  const [size, method, max] = FORMATS[a.componentType];
  const stride = view.byteStride ?? size * width;
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return Array.from({ length: a.count }, (_, i) => Array.from({ length: width }, (_, k) => {
    const value = glb.bin[method](start + i * stride + k * size);
    return a.normalized ? Math.max(value / max, -1) : value;
  }));
}

/** Toutes les primitives de la scène : sommets en mm dans les axes du modèle, noms du nœud et du matériau. */
function meshes(glb) {
  const out = [];
  const visit = (index, parent) => {
    const node = glb.json.nodes[index];
    const matrix = multiply(parent, local(node));
    for (const p of node.mesh === undefined ? [] : glb.json.meshes[node.mesh].primitives) {
      if (p.extensions?.KHR_draco_mesh_compression) fail("géométrie compressée : mesure le GLB avant compression (Draco, meshopt)");
      const points = values(glb, p.attributes.POSITION, 3).map((v) => apply(matrix, v).map((n) => n * 1000));
      const index = p.indices === undefined ? points.map((_, i) => i) : values(glb, p.indices, 1).flat();
      out.push({ points, index, mode: p.mode ?? 4, node: node.name ?? "", material: glb.json.materials?.[p.material]?.name ?? "" });
    }
    for (const child of node.children ?? []) visit(child, matrix);
  };
  for (const root of glb.scene.nodes) visit(root, ONE);
  return out;
}

function box(points) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of points) for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p[i]); max[i] = Math.max(max[i], p[i]); }
  return { min, max, size: max.map((v, i) => v - min[i]) };
}

/** Sépare une primitive en morceaux qui ne se touchent pas. */
function pieces({ points, index, mode }) {
  if (mode !== 4) return [points];
  const ids = new Map(), parent = [];
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const id = points.map((p) => {
    const key = p.map((n) => Math.round(n * 100)).join();
    if (!ids.has(key)) { ids.set(key, parent.length); parent.push(parent.length); }
    return ids.get(key);
  });
  for (let i = 0; i + 2 < index.length; i += 3) for (const k of [1, 2]) parent[find(id[index[i + k]])] = find(id[index[i]]);
  const groups = new Map();
  for (const i of new Set(index)) {
    const key = find(id[i]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(points[i]);
  }
  return [...groups.values()];
}

const anchorsOf = (glb) => glb.json.nodes.map((node, index) => ({ node, index })).filter(({ node }) => isAnchor(node.name));

function measure(file, words) {
  const glb = read(file), list = meshes(glb), all = box(list.flatMap((m) => m.points));
  console.log(`modèle | taille ${show(all.size)} | min ${show(all.min)} | max ${show(all.max)}`);
  for (const { node } of anchorsOf(glb)) console.log(`${node.name} | ${show((node.translation ?? [0, 0, 0]).map((n) => n * 1000))} | rotation ${(node.rotation ?? [0, 0, 0, 1]).map((n) => +n.toFixed(4)).join(", ")}`);
  const filter = words && new RegExp(words, "i");
  for (const mesh of list) {
    if (filter && !filter.test(`${mesh.node} ${mesh.material}`)) continue;
    const parts = filter ? pieces(mesh).map(box) : [box(mesh.points)];
    parts.sort((a, b) => Math.hypot(...b.size) - Math.hypot(...a.size));
    for (const b of parts.slice(0, 60)) console.log(`${mesh.node} / ${mesh.material} | taille ${show(b.size)} | min ${show(b.min)} | max ${show(b.max)}`);
    if (parts.length > 60) console.log(`… ${parts.length - 60} morceaux plus petits`);
  }
}

function add(input, output, type, entries) {
  if (path.resolve(input) === path.resolve(output)) fail("écris dans un nouveau fichier, garde l'original");
  const glb = read(input);
  for (const entry of entries) {
    const [name, value = ""] = entry.split("=");
    const [text, turn] = value.split("@");
    const rotation = turn ? turn.split(",").map(Number) : rotationOf(name);
    const at = text.split(",").map(Number);
    if (!TYPES[type].test(name)) fail(`${name} n'existe pas pour ${type} (attendu : ${TYPES[type].source})`);
    if (at.length !== 3 || text.split(",").some((n) => !n.trim()) || !at.every(Number.isFinite)) fail(`${entry} : écris ${name}=x,y,z en mm`);
    if (rotation && (rotation.length !== 4 || Math.abs(Math.hypot(...rotation) - 1) > 0.001)) fail(`${entry} : la rotation est un quaternion unitaire, @x,y,z,w`);
    const same = glb.json.nodes.filter((node) => node.name === name);
    if (same.length > 1 || same.some((node) => node.mesh !== undefined || node.children?.length)) fail(`le nom ${name} est déjà pris par un objet du modèle, renomme cet objet`);
    if (same.length && !glb.scene.nodes.includes(glb.json.nodes.indexOf(same[0]))) fail(`${name} existe déjà, mais sous un parent : retire-le de l'export`);
    const node = same[0] ?? {};
    if (!same.length) glb.scene.nodes.push(glb.json.nodes.push(node) - 1);
    delete node.matrix; delete node.scale; delete node.rotation;
    Object.assign(node, { name, translation: at.map((n) => +(n / 1000).toFixed(6)) }, rotation && { rotation });
  }
  let json = Buffer.from(JSON.stringify(glb.json));
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
  const head = Buffer.from(glb.head);
  head.writeUInt32LE(20 + json.length + glb.rest.length, 8);
  head.writeUInt32LE(json.length, 12);
  fs.writeFileSync(output, Buffer.concat([head, json, glb.rest]));
  check(output, type);
}

function check(file, type) {
  const glb = read(file), found = anchorsOf(glb), errors = [];
  const names = found.map(({ node }) => node.name), server = isServer(names);
  for (const any of REQUIRED[type]) if (!any.some((name) => names.includes(name))) errors.push(`${any.join(" ou ")} : absent`);
  for (const { node, index } of found) {
    const { name } = node;
    if (!TYPES[type].test(name)) { errors.push(`${name} : en trop pour ${type}`); continue; }
    if (names.indexOf(name) !== names.lastIndexOf(name)) errors.push(`${name} : en double`);
    if (!glb.scene.nodes.includes(index)) errors.push(`${name} : doit être à la racine de la scène, sans parent`);
    if (node.mesh !== undefined) errors.push(`${name} : doit être un objet vide`);
    const number = /^slot_[a-z]+_(\d+)$/.exec(name);
    if (number && +number[1] > 1 && ![+number[1] - 1, ...(number[1] === "2" ? [""] : [])].some((n) => names.includes(name.replace(/_\d+$/, n === "" ? "" : `_${n}`)))) errors.push(`${name} : il manque le numéro d'avant`);
    if (/^slot_cpu(_\d+)?$/.test(name) && !names.includes(`${name}_pin_1`)) errors.push(`${name}_pin_1 : absent`);
    const m = local(node), want = local(server ? { rotation: node.rotation } : { rotation: rotationOf(name) });
    if ([0, 1, 2, 4, 5, 6, 8, 9, 10].some((i) => Math.abs(m[i] - want[i]) > 0.001)) errors.push(`${name} : rotation ou échelle différente de la convention`);
  }
  for (const name of type === "cpu" ? ["plug"] : names.filter((name) => /^slot_cpu(_\d+)?$/.test(name))) {
    const pin = pinOf(glb, name);
    if (pin && Math.min(...pin.map(Math.abs)) < 10) errors.push(`${name} : détrompeur à ${show(pin)} mm du centre, il doit être dans un coin`);
    else if (pin) console.log(`${name} : détrompeur ${cornerOf(pin)}`);
  }
  if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
  console.log(`OK : ${path.basename(file)} (${type}) a ses ancrages : ${names.join(", ")}`);
}

const atOf = (glb, name) => anchorsOf(glb).find(({ node }) => node.name === name)?.node.translation;

/** Position du détrompeur autour de son ancrage, vue de face : [vers la droite, vers le haut], en mm. */
function pinOf(glb, anchor) {
  const [center, pin] = [anchor, `${anchor}_pin_1`].map((name) => atOf(glb, name));
  if (!center || !pin) return null;
  const [x, y, z] = pin.map((n, i) => (n - center[i]) * 1000);
  return anchor === "plug" ? [x, y] : [x, -z];
}

const cornerOf = ([x, y]) => `${y > 0 ? "en haut" : "en bas"} à ${x > 0 ? "droite" : "gauche"}`;

/** Position de la pièce une fois branchée, dans les axes du modèle qui la reçoit. */
function join(host, part, name) {
  const receiver = read(host), piece = read(part);
  const slot = anchorsOf(receiver).find(({ node }) => node.name === name), plug = anchorsOf(piece).find(({ node }) => node.name === "plug");
  if (!name?.startsWith("slot_") || !slot) fail(`${name} absent de ${host}`);
  if (!plug) fail(`plug absent de ${part}`);
  let turn = 0;
  if (/^slot_cpu(_\d+)?$/.test(name)) {
    const to = pinOf(receiver, name), from = pinOf(piece, "plug");
    if (!to || !from) fail("détrompeur du socket ou du processeur absent : le sens du processeur est inconnu");
    turn = Math.round((Math.atan2(to[1], to[0]) - Math.atan2(from[1], from[0])) / (Math.PI / 2));
    console.log(`détrompeur ${cornerOf(from)} sur le processeur, ${cornerOf(to)} sur le socket : tourné de ${((turn * 90 + 540) % 360) - 180}° (positif = sens antihoraire)`);
  }
  const spin = local({ rotation: [0, 0, Math.sin(turn * Math.PI / 4), Math.cos(turn * Math.PI / 4)] });
  const seat = multiply(multiply(local(slot.node), spin), invert(local(plug.node)));
  const placed = box(meshes(piece).flatMap((m) => m.points.map((p) => apply(seat, p.map((n) => n / 1000)).map((n) => n * 1000))));
  const around = box(meshes(receiver).flatMap((m) => m.points));
  console.log(`pièce branchée | min ${show(placed.min)} | max ${show(placed.max)}`);
  console.log(`${path.basename(host)} | min ${show(around.min)} | max ${show(around.max)}`);
}

const [command, ...args] = process.argv.slice(2);
const typed = (type) => (TYPES[type] ? type : fail(`type inconnu : ${type} (attendu : ${Object.keys(TYPES).join(", ")})`));
if (command === "measure" && args[0]) measure(args[0], args[1]);
else if (command === "add" && args.length > 3) add(args[0], args[1], typed(args[2]), args.slice(3));
else if (command === "check" && args.length === 2) check(args[0], typed(args[1]));
else if (command === "join" && args.length === 3) join(...args);
else fail("usage :\n  measure <glb> [filtre nœud ou matériau]\n  add <entrée.glb> <sortie.glb> <type> nom=x,y,z[@qx,qy,qz,qw] …\n  check <glb> <type>\n  join <receveur.glb> <pièce.glb> <slot_…>");
