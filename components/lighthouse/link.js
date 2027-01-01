import * as T from "three";

/**
 * What the hero shows, for the water under it: both scenes have the same units, and the surface is y = 0.
 * night: 0 to 1, x: camera, hulls: the boats and the colour of their hull.
 * @type {{night: number, x: number, hulls: {boat: T.Object3D, color: number, sails: boolean}[]}}
 */
export const link = {night:0, x:0, hulls:[]};

/** Camera of the hero. cx: tower position (share of width), z: distance, narrow: how much further it is on a phone */
export const LENS = {fov:34, cx:.28, z:9, narrow:1.32};

/* x, y, z, size on each axis, colour, shape */
export const ROCKS = [[0,-.06,0,1.55,.72,1.2,0x7d7468,1.0], [-1.35,-.1,.35,.6,.42,.5,0x6d655b,2.4], [1.25,-.16,-.1,.55,.5,.55,0x857b6d,3.1], [.95,-.1,.85,.42,.28,.36,0x6d655b,4.4]];
/** @param {number} k shape, also its turn around y */
export function rockShape(k) {
  const g = new T.IcosahedronGeometry(1,3), q = g.attributes.position, v = new T.Vector3();
  for (let i = 0; i < q.count; i++) { v.fromBufferAttribute(q, i); const n = 1+.2*Math.sin(v.x*4+k)*Math.sin(v.y*5+k*2)+.12*Math.sin(v.z*11+k)*Math.cos(v.x*9); v.multiplyScalar(n); if (k < 2 && v.y > .72) v.y = .72+(v.y-.72)*.15; q.setXYZ(i,v.x,v.y,v.z); }
  g.computeVertexNormals(); return g;
}

/** Posts of the pier: x, z */
export const POSTS = Array.from({length:6}, (_, i) => [-.14,.14].map(s => [.46+i*.055+s, 1.1+i*.44])).flat();
