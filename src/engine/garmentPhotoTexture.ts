import * as THREE from 'three';

function colorDistance(data: Uint8ClampedArray, offset: number, color: [number, number, number]) {
  const dr = data[offset] - color[0];
  const dg = data[offset + 1] - color[1];
  const db = data[offset + 2] - color[2];
  return Math.sqrt((dr * dr + dg * dg + db * db) / 3);
}

function sampleBackground(
  data: Uint8ClampedArray,
  width: number,
  height: number
): [number, number, number] {
  const points = [
    [0.02, 0.02],
    [0.98, 0.02],
    [0.02, 0.98],
    [0.98, 0.98],
  ];
  const samples = points.map(([x, y]) => {
    const offset = (Math.round(y * (height - 1)) * width + Math.round(x * (width - 1))) * 4;
    return [data[offset], data[offset + 1], data[offset + 2]] as [number, number, number];
  });
  return [0, 1, 2].map((channel) =>
    samples.reduce((sum, sample) => sum + sample[channel], 0) / samples.length
  ) as [number, number, number];
}

function clearConnectedBackground(
  imageData: ImageData,
  tolerance: number
): void {
  const { data, width, height } = imageData;
  const background = sampleBackground(data, width, height);
  const pixelCount = width * height;
  const visited = new Uint8Array(pixelCount);
  const backgroundMask = new Uint8Array(pixelCount);
  const queue = new Uint32Array(pixelCount);
  let read = 0;
  let write = 0;

  const enqueue = (pixel: number) => {
    if (visited[pixel]) return;
    visited[pixel] = 1;
    queue[write++] = pixel;
  };

  for (let x = 0; x < width; x++) {
    enqueue(x);
    enqueue((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    enqueue(y * width);
    enqueue(y * width + width - 1);
  }

  while (read < write) {
    const pixel = queue[read++];
    const offset = pixel * 4;
    if (
      data[offset + 3] === 0 ||
      colorDistance(data, offset, background) > tolerance
    ) {
      continue;
    }

    data[offset + 3] = 0;
    backgroundMask[pixel] = 1;
    const x = pixel % width;
    const y = Math.floor(pixel / width);
    if (x > 0) enqueue(pixel - 1);
    if (x + 1 < width) enqueue(pixel + 1);
    if (y > 0) enqueue(pixel - width);
    if (y + 1 < height) enqueue(pixel + width);
  }

  for (let pixel = 0; pixel < pixelCount; pixel++) {
    if (backgroundMask[pixel]) continue;
    const x = pixel % width;
    const y = Math.floor(pixel / width);
    const touchesBackground =
      (x > 0 && backgroundMask[pixel - 1] === 1) ||
      (x + 1 < width && backgroundMask[pixel + 1] === 1) ||
      (y > 0 && backgroundMask[pixel - width] === 1) ||
      (y + 1 < height && backgroundMask[pixel + width] === 1);
    if (touchesBackground) {
      const offset = pixel * 4;
      const distance = colorDistance(data, offset, background);
      const feather = Math.max(1, tolerance * 0.32);
      const amount = Math.max(0, Math.min(1, (distance - tolerance * 0.68) / feather));
      data[offset + 3] = Math.round(data[offset + 3] * amount);
    }
  }
}

export function loadGarmentPhotoTexture(
  url: string,
  removeBackground: boolean,
  tolerance: number
): Promise<THREE.CanvasTexture> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1400 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d', { willReadFrequently: removeBackground });
      if (!context) {
        reject(new Error('无法生成衣服纹理'));
        return;
      }

      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      if (removeBackground) {
        const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
        clearConnectedBackground(imageData, tolerance);
        context.putImageData(imageData, 0, 0);
      }

      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.anisotropy = 8;
      texture.needsUpdate = true;
      resolve(texture);
    };
    image.onerror = () => reject(new Error('无法读取这张衣服照片'));
    image.src = url;
  });
}
