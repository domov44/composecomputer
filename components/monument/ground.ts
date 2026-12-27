import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

// Draw a seamless, irregular salt crust using distances to the two closest cells.
export function saltTexture() {
  const canvas = document.createElement("canvas");
  const size = 512;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const pixels = ctx.createImageData(size, size);
  const cells = 12;
  const points = Array.from({ length: cells * cells }, () => [Math.random(), Math.random()]);
  for (let i = 0; i < size * size; i++) {
    const x = (i % size) * cells / size;
    const y = Math.floor(i / size) * cells / size;
    let first = Infinity, second = Infinity;
    for (let row = Math.floor(y) - 1; row <= Math.floor(y) + 1; row++) {
      for (let col = Math.floor(x) - 1; col <= Math.floor(x) + 1; col++) {
        const point = points[((row + cells) % cells) * cells + (col + cells) % cells];
        const d = (col + point[0] - x) ** 2 + (row + point[1] - y) ** 2;
        if (d < first) {
          second = first;
          first = d;
        } else if (d < second) second = d;
      }
    }
    const edge = Math.exp(-32 * (Math.sqrt(second) - Math.sqrt(first)));
    const value = 242 - 42 * edge - 10 * Math.random();
    pixels.data.set([value, value - 9, value - 14, 255], i * 4);
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(28, 28);
  texture.anisotropy = 4;
  return texture;
}
