import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/** A part as a line drawing. The faces hide the lines behind them. */
export type Drawing = { faces: T.BufferGeometry; edges: T.BufferGeometry };
export type Model = { scene: T.Group; box: T.Box3; drawing: Drawing | null; /** Turn around their Z axis. */ fans?: T.Object3D[] };

/** Edges flatter than this are not drawn, in degrees. */
const CREASE = 28;

function trace(scene: T.Object3D): Drawing {
  const points: number[] = [], index: number[] = [], strokes: number[] = [];
  const vertex = new T.Vector3();
  const copy = (from: T.BufferGeometry, matrix: T.Matrix4, to: number[]) => {
    const { position } = from.attributes;
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(matrix);
      to.push(vertex.x, vertex.y, vertex.z);
    }
  };
  scene.updateMatrixWorld(true);
  scene.traverse((node) => {
    /* without its glass, a case shows what is inside */
    if (!(node instanceof T.Mesh) || /glass/i.test(node.name)) return;
    const geometry: T.BufferGeometry = node.geometry, first = points.length / 3;
    copy(geometry, node.matrixWorld, points);
    const count = geometry.index?.count ?? geometry.attributes.position.count;
    for (let i = 0; i < count; i++) index.push(first + (geometry.index?.getX(i) ?? i));
    const edges = new T.EdgesGeometry(geometry, CREASE);
    copy(edges, node.matrixWorld, strokes);
    edges.dispose();
  });
  const faces = new T.BufferGeometry(), edges = new T.BufferGeometry();
  faces.setAttribute("position", new T.Float32BufferAttribute(points, 3)).setIndex(index);
  edges.setAttribute("position", new T.Float32BufferAttribute(strokes, 3));
  return { faces, edges };
}

export const drawingOf = (model: Model) => (model.drawing ??= trace(model.scene));

export function dispose(root: T.Object3D) {
  root.traverse((node) => {
    const { geometry, material } = node as T.Mesh;
    geometry?.dispose();
    for (const item of material ? [material].flat() : []) {
      for (const value of Object.values(item)) if (value instanceof T.Texture) value.dispose();
      item.dispose();
    }
  });
}

/** GLB files by address. Every copy of a part shares the same model, until the last one is released. */
export function createLibrary() {
  const loader = new GLTFLoader();
  const shelf = new Map<string, { model: Promise<Model>; users: number }>();

  async function load(src: string): Promise<Model> {
    const { scene } = await loader.loadAsync(src);
    scene.traverse((node) => {
      if (!(node instanceof T.Mesh)) return;
      /* the glass must let the key light in */
      node.castShadow = !/glass|mesh|grille/i.test(node.name);
      node.receiveShadow = true;
    });
    return { scene, box: new T.Box3().setFromObject(scene), drawing: null };
  }

  return {
    acquire(src: string) {
      const item = shelf.get(src) ?? { model: load(src), users: 0 };
      shelf.set(src, item);
      item.users++;
      return item.model;
    },
    release(src: string) {
      const item = shelf.get(src);
      if (!item || --item.users) return;
      shelf.delete(src);
      void item.model.then(({ scene, drawing }) => {
        dispose(scene);
        drawing?.faces.dispose();
        drawing?.edges.dispose();
      }, () => {});
    },
  };
}

export type Library = ReturnType<typeof createLibrary>;
