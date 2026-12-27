import {
  CapsuleGeometry, Color, InstancedMesh, MathUtils, MeshStandardMaterial, Object3D,
} from "three";

export function createCrowd() {
  const people = Array.from({ length: 34 }, (_, index) => {
    const angle = index * 2.4;
    const spread = 1.45 + (index * 17 % 31) / 12;
    return {
      angle,
      x: Math.cos(angle) * spread,
      z: Math.sin(angle) * spread * 0.75 + 0.75,
      size: 0.15 + (index % 5) * 0.008,
      distance: 0,
      steps: 0,
    };
  });

  // One draw call for the silhouettes, including independently posed limbs.
  const mesh = new InstancedMesh(new CapsuleGeometry(0.5, 1, 3, 6),
    new MeshStandardMaterial({ roughness: 0.9 }), people.length * 6);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  const part = new Object3D();
  const colors = [0x142330, 0x443335, 0x212932, 0x30232a, 0x8c4229];
  people.forEach((_, i) => {
    for (let j = 0; j < 6; j++) mesh.setColorAt(i * 6 + j, new Color(j === 1 ? colors[i % 5] : 0x211c23));
  });

  function update(lift: number, dt: number) {
    let index = 0;
    let walking = false;
    for (const person of people) {
      const { x, z, angle, size } = person;
      const previous = person.distance;
      const retreat = MathUtils.smoothstep(lift, 0.04, 0.58);
      const goal = retreat * (0.65 + 0.3 * Math.cos(angle));
      person.distance = MathUtils.damp(previous, goal, 3.6, dt);
      if (Math.abs(goal - person.distance) > 0.0001) walking = true;
      const speed = Math.min(1, Math.abs(person.distance - previous) / Math.max(dt, 0.001) * 3);
      person.steps += Math.abs(person.distance - previous) * 36;
      const stride = Math.sin(person.steps) * speed;
      const px = x + person.distance * Math.cos(angle);
      const pz = z + person.distance * Math.sin(angle);
      const bounce = Math.abs(stride) * 0.035;

      const pose = (dx: number, dy: number, w: number, h: number, tilt = 0) => {
        part.position.set(px + dx * size, (dy + bounce) * size, pz);
        part.scale.set(w * size, h * size * 0.5, w * size);
        part.rotation.z = tilt;
        part.updateMatrix();
        mesh.setMatrixAt(index++, part.matrix);
      };

      pose(0, 0.91, 0.165, 0.19);
      pose(0, 0.605, 0.24, 0.46);
      for (const side of [-1, 1]) {
        const arm = 0.15 + retreat * 2.15 + side * stride * 0.4;
        pose(side * (0.126 + Math.sin(arm) * 0.18), 0.74 - Math.cos(arm) * 0.18, 0.073, 0.39, side * arm);
        const leg = side * (0.06 + stride * 0.51);
        pose(side * 0.06 + Math.sin(leg) * 0.2, 0.22, 0.088, 0.45, leg);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    return walking;
  }

  return { mesh, update };
}
