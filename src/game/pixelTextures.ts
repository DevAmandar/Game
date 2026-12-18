import * as THREE from 'three';
import {
  WORLD_SIZE,
  WORLD_HALF,
  groundHeightAt,
  hash2,
  mulberry32,
  pathSignedDistance,
  pondNormalizedDist,
} from './worldData';

function makePixelCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function finalizePixelTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeat = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = anisotropy;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

export interface PixelTexturePack {
  terrain: THREE.CanvasTexture;
  oakBark: THREE.CanvasTexture;
  birchBark: THREE.CanvasTexture;
  leavesOak: THREE.CanvasTexture;
  leavesBirch: THREE.CanvasTexture;
  leavesWarm: THREE.CanvasTexture;
  stone: THREE.CanvasTexture;
  lilyPad: THREE.CanvasTexture;
  heroWingFore: THREE.CanvasTexture;
  heroWingHind: THREE.CanvasTexture;
  aiWingMaps: THREE.CanvasTexture[];
  flowerMaps: THREE.CanvasTexture[];
  fernMap: THREE.CanvasTexture;
  reedMap: THREE.CanvasTexture;
  waterMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createPixelTexturePack(maxAnisotropy: number): PixelTexturePack {
  const allTextures: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    allTextures.push(t);
    return t;
  };

  // 1. Crisp 512x512 world ground map (grass dither, winding dirt path, pond sand, mossy bank)
  const T_RES = 512;
  const [tCanvas, tCtx] = makePixelCanvas(T_RES, T_RES);
  const img = tCtx.createImageData(T_RES, T_RES);
  const data = img.data;
  const grassCols = [
    [56, 98, 49],
    [68, 114, 54],
    [82, 131, 61],
    [98, 146, 68],
    [114, 158, 76],
  ];
  const dirtCols = [
    [112, 84, 55],
    [136, 104, 68],
    [158, 125, 84],
    [176, 145, 101],
  ];
  const sandCols = [
    [146, 133, 101],
    [172, 156, 116],
    [196, 178, 134],
  ];

  let idx = 0;
  for (let py = 0; py < T_RES; py++) {
    const wz = (py / (T_RES - 1) - 0.5) * WORLD_SIZE;
    for (let px = 0; px < T_RES; px++, idx += 4) {
      const wx = (px / (T_RES - 1) - 0.5) * WORLD_SIZE;
      const h = hash2(px, py);
      const pondN = pondNormalizedDist(wx, wz);
      const pDist = pathSignedDistance(wx, wz) + (h - 0.5) * 0.65;
      const elev = groundHeightAt(wx, wz);

      let col: number[];
      if (pondN < 1.0) {
        // Sandy/muddy pond bed
        const n = hash2(px >> 1, py >> 1);
        col = n > 0.55 ? [58, 92, 86] : [44, 74, 72];
      } else if (pondN < 1.12 + (h - 0.5) * 0.04) {
        const si = h > 0.68 ? 2 : h > 0.34 ? 1 : 0;
        col = sandCols[si];
      } else if (pDist < 0) {
        const patch =
          Math.sin(wx * 0.35) * Math.cos(wz * 0.35) * 0.5 + 0.5;
        const val = patch * 0.65 + h * 0.35;
        const di = val > 0.72 ? 3 : val > 0.48 ? 2 : val > 0.25 ? 1 : 0;
        col = dirtCols[di];
        if (pDist > -0.35) {
          col = [col[0] - 12, col[1] - 10, col[2] - 8];
        }
      } else {
        const patch =
          Math.sin(wx * 0.14) * Math.cos(wz * 0.14) * 0.3 +
          Math.sin((wx - wz) * 0.32) * 0.2 +
          0.5;
        const val = patch * 0.68 + h * 0.32 + Math.min(0.12, elev * 0.03);
        const gi =
          val > 0.74 ? 4 : val > 0.58 ? 3 : val > 0.42 ? 2 : val > 0.24 ? 1 : 0;
        col = grassCols[gi];
      }

      data[idx] = Math.max(0, Math.min(255, col[0]));
      data[idx + 1] = Math.max(0, Math.min(255, col[1]));
      data[idx + 2] = Math.max(0, Math.min(255, col[2]));
      data[idx + 3] = 255;
    }
  }
  tCtx.putImageData(img, 0, 0);

  // Add subtle pixel pebbles & leaf flecks onto the terrain canvas
  const rng = mulberry32(42077);
  for (let i = 0; i < 2400; i++) {
    const px = Math.floor(rng() * T_RES);
    const py = Math.floor(rng() * T_RES);
    const wx = (px / (T_RES - 1) - 0.5) * WORLD_SIZE;
    const wz = (py / (T_RES - 1) - 0.5) * WORLD_SIZE;
    if (pondNormalizedDist(wx, wz) < 1.08) continue;
    const onPath = pathSignedDistance(wx, wz) < -0.3;
    tCtx.fillStyle = onPath
      ? rng() > 0.5
        ? '#9d9382'
        : '#765839'
      : rng() > 0.55
        ? '#8ac266'
        : '#3c6b3b';
    tCtx.fillRect(px, py, rng() > 0.7 ? 2 : 1, 1);
  }
  const terrain = track(finalizePixelTexture(tCanvas, maxAnisotropy));

  // 2. Oak bark 16x16
  const [oakC, oakCtx] = makePixelCanvas(16, 16);
  const oakShades = ['#473020', '#5b3e28', '#6f4c31', '#825b3b'];
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const furrow = (x % 4 === 0 && hash2(x, y) > 0.25) || hash2(x + 9, y * 2) > 0.85;
      const hi = x % 4 === 2 && hash2(x * 3, y) > 0.5;
      oakCtx.fillStyle = furrow ? oakShades[0] : hi ? oakShades[3] : hash2(x, y) > 0.4 ? oakShades[2] : oakShades[1];
      oakCtx.fillRect(x, y, 1, 1);
    }
  }
  const oakBark = track(finalizePixelTexture(oakC, maxAnisotropy, true));

  // 3. Birch bark 16x16 (white with horizontal dark lenticels like the image!)
  const [birchC, birchCtx] = makePixelCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const n = hash2(x, y);
      birchCtx.fillStyle = n > 0.72 ? '#efeae0' : n > 0.25 ? '#ded8ca' : '#c6bfb0';
      birchCtx.fillRect(x, y, 1, 1);
    }
  }
  const birchMarks = [
    [1, 2, 5, 1],
    [9, 4, 4, 2],
    [3, 8, 6, 1],
    [10, 11, 5, 1],
    [0, 13, 4, 2],
    [6, 14, 3, 1],
  ];
  for (const [mx, my, mw, mh] of birchMarks) {
    birchCtx.fillStyle = '#33302c';
    birchCtx.fillRect(mx, my, mw, mh);
    birchCtx.fillStyle = '#6d685e';
    birchCtx.fillRect(mx, my + mh, mw, 1);
  }
  const birchBark = track(finalizePixelTexture(birchC, maxAnisotropy, true));

  // 4. Voxel leaf textures (Oak deep green, Birch fresh green, Sunlit warm green)
  function makeLeafTex(pal: string[]): THREE.CanvasTexture {
    const [c, ctx] = makePixelCanvas(16, 16);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const n = hash2(x * 3, y * 5);
        const cluster = ((x >> 1) + (y >> 1)) % 3;
        const ci = n > 0.78 ? 3 : n > 0.45 ? 2 : cluster === 0 ? 0 : 1;
        ctx.fillStyle = pal[ci];
        ctx.fillRect(x, y, 1, 1);
      }
    }
    return track(finalizePixelTexture(c, maxAnisotropy, true));
  }
  const leavesOak = makeLeafTex(['#2a5733', '#396f3d', '#4c8848', '#68a656']);
  const leavesBirch = makeLeafTex(['#3b6e39', '#508944', '#69a652', '#89c466']);
  const leavesWarm = makeLeafTex(['#436e31', '#5c8d3b', '#79ab4a', '#9fc75c']);

  // 5. Mossy voxel stone texture
  const [stC, stCtx] = makePixelCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const n = hash2(x + 31, y + 17);
      if (y < 4 && n > 0.35) {
        stCtx.fillStyle = n > 0.7 ? '#6ea657' : '#4f8248';
      } else {
        stCtx.fillStyle = n > 0.75 ? '#9ba39e' : n > 0.4 ? '#7c8580' : '#5e6663';
      }
      stCtx.fillRect(x, y, 1, 1);
    }
  }
  const stone = track(finalizePixelTexture(stC, maxAnisotropy, true));

  // 6. Water pixel caustic texture (tileable 32x32)
  const [wC, wCtx] = makePixelCanvas(32, 32);
  wCtx.fillStyle = '#3b96a6';
  wCtx.fillRect(0, 0, 32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const wave = Math.sin(x * 0.4 + y * 0.25) + Math.cos(y * 0.45 - x * 0.2);
      if (wave > 1.25) wCtx.fillStyle = '#7bd3cf';
      else if (wave > 0.55) wCtx.fillStyle = '#4fb2bc';
      else if (wave < -1.1) wCtx.fillStyle = '#2d7a8c';
      else continue;
      wCtx.fillRect(x, y, 1, 1);
    }
  }
  const waterMap = track(finalizePixelTexture(wC, maxAnisotropy, true));
  waterMap.repeat.set(4, 4);

  // 7. Lily pad pixel texture (16x16 with notch)
  const [lpC, lpCtx] = makePixelCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const dx = x - 7.5;
      const dy = y - 7.5;
      const r = Math.hypot(dx, dy);
      if (r > 7.2) continue;
      if (dx > 0 && Math.abs(dy) < 1.3 && r > 1.5) continue; // classic notch
      if (r > 6.2) lpCtx.fillStyle = '#1f5e42';
      else if (dx + dy < -2) lpCtx.fillStyle = '#6ec271';
      else lpCtx.fillStyle = '#429b58';
      lpCtx.fillRect(x, y, 1, 1);
    }
  }
  const lilyPad = track(finalizePixelTexture(lpC, maxAnisotropy));

  // 8. Hero Butterfly Pixel Wing Textures (Matching screenshot: crisp dark outline, magenta-pink, fiery orange-gold eye spots & dark veins)
  function buildHeroWingPair(): [THREE.CanvasTexture, THREE.CanvasTexture] {
    // Forewing (32x24, hinge on left x=0)
    const [fc, fCtx] = makePixelCanvas(32, 24);
    const fMask = new Uint8Array(32 * 24);
    for (let y = 0; y < 24; y++) {
      for (let x = 0; x < 32; x++) {
        // Wing silhouette anchored on left edge x=0..2, fanning out right
        const nx = x / 31;
        const ny = (y - 11.5) / 11.5;
        const upperSlope = -0.82 + 0.15 * nx;
        const lowerSlope = 0.72 - 0.35 * nx;
        const outerCurve = ((nx - 0.42) / 0.58) ** 2 + ((ny + 0.05) / 0.92) ** 2;
        if (
          (nx < 0.25 && ny >= -0.38 && ny <= 0.42) ||
          (outerCurve <= 1.0 && ny >= upperSlope - (1 - nx) * 0.25 && ny <= lowerSlope + (1 - nx) * 0.15)
        ) {
          fMask[y * 32 + x] = 1;
        }
      }
    }
    for (let y = 0; y < 24; y++) {
      for (let x = 0; x < 32; x++) {
        if (!fMask[y * 32 + x]) continue;
        const edge =
          x === 0 ||
          y === 0 ||
          x === 31 ||
          y === 23 ||
          !fMask[y * 32 + x - 1] ||
          !fMask[y * 32 + x + 1] ||
          !fMask[(y - 1) * 32 + x] ||
          !fMask[(y + 1) * 32 + x];
        const border2 =
          !edge &&
          (x < 2 ||
            !fMask[y * 32 + x - 2] ||
            !fMask[y * 32 + x + 2] ||
            (y > 1 && !fMask[(y - 2) * 32 + x]) ||
            (y < 22 && !fMask[(y + 2) * 32 + x]));

        let col = '#f44785';
        if (edge) {
          col = '#2a0d22';
        } else if (border2) {
          col = (x + y) % 4 === 0 ? '#ffd778' : '#431233';
        } else {
          // Veins & warm inner gradient
          const dSpot1 = Math.hypot(x - 21, y - 9);
          const dSpot2 = Math.hypot(x - 15, y - 16);
          const vein =
            Math.abs((y - 12) - (x - 2) * -0.38) < 0.7 ||
            Math.abs((y - 12) - (x - 2) * 0.12) < 0.65 ||
            Math.abs((y - 12) - (x - 2) * 0.44) < 0.65;

          if (dSpot1 < 4.1) {
            col = dSpot1 < 2.0 ? '#fff5be' : dSpot1 < 3.2 ? '#ffc83b' : '#451435';
          } else if (dSpot2 < 2.4) {
            col = dSpot2 < 1.3 ? '#ffd95e' : '#ff7b54';
          } else if (vein && x > 4) {
            col = '#451435';
          } else if (x < 8) {
            col = '#9d1d55';
          } else if (x > 20) {
            col = '#ff7259';
          } else {
            col = '#f64684';
          }
        }
        fCtx.fillStyle = col;
        fCtx.fillRect(x, y, 1, 1);
      }
    }

    // Hindwing (26x22, hinge on left x=0)
    const [hc, hCtx] = makePixelCanvas(26, 22);
    const hMask = new Uint8Array(26 * 22);
    for (let y = 0; y < 22; y++) {
      for (let x = 0; x < 26; x++) {
        const nx = (x - 1) / 23;
        const ny = (y - 10) / 10;
        const d = ((nx - 0.36) / 0.64) ** 2 + ((ny - 0.05) / 0.92) ** 2;
        if (d <= 1.0 && x >= 0) {
          hMask[y * 26 + x] = 1;
        }
      }
    }
    for (let y = 0; y < 22; y++) {
      for (let x = 0; x < 26; x++) {
        if (!hMask[y * 26 + x]) continue;
        const edge =
          x === 0 ||
          y === 0 ||
          x === 25 ||
          y === 21 ||
          !hMask[y * 26 + x - 1] ||
          !hMask[y * 26 + x + 1] ||
          !hMask[(y - 1) * 26 + x] ||
          !hMask[(y + 1) * 26 + x];
        let col = '#ee437f';
        if (edge) {
          col = '#2a0d22';
        } else {
          const dSpot = Math.hypot(x - 13, y - 12);
          const vein =
            Math.abs((y - 7) - x * 0.25) < 0.6 ||
            Math.abs((y - 7) - x * 0.6) < 0.6;
          if (dSpot < 3.6) {
            col = dSpot < 1.6 ? '#fff6c9' : dSpot < 2.8 ? '#ffc53b' : '#451435';
          } else if (vein && x > 3) {
            col = '#451435';
          } else if (x < 6) {
            col = '#9c1c53';
          } else if (x > 16) {
            col = '#ff7d56';
          }
        }
        hCtx.fillStyle = col;
        hCtx.fillRect(x, y, 1, 1);
      }
    }

    return [
      track(finalizePixelTexture(fc, maxAnisotropy)),
      track(finalizePixelTexture(hc, maxAnisotropy)),
    ];
  }
  const [heroWingFore, heroWingHind] = buildHeroWingPair();

  // 9. AI Butterfly Wing Textures (6 vibrant palettes)
  const aiPalettes = [
    ['#152a4a', '#49b6ff', '#a8ecff'],
    ['#43250f', '#ffc53a', '#fff0b5'],
    ['#2a1947', '#b184ff', '#f1e4ff'],
    ['#0f3834', '#57e0bd', '#e4fff4'],
    ['#42201b', '#ff895c', '#ffe7c2'],
    ['#3c2b35', '#fff0de', '#ffd0ca'],
  ];
  const aiWingMaps = aiPalettes.map(([out, main, spot]) => {
    const [c, ctx] = makePixelCanvas(16, 16);
    const mask = new Uint8Array(16 * 16);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const fore = ((x - 7) / 7) ** 2 + ((y - 5.5) / 4.8) ** 2 <= 1;
        const hind = ((x - 5.5) / 5) ** 2 + ((y - 11.5) / 3.8) ** 2 <= 1;
        if (fore || hind) mask[y * 16 + x] = 1;
      }
    }
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        if (!mask[y * 16 + x]) continue;
        const edge =
          x === 0 ||
          y === 0 ||
          x === 15 ||
          y === 15 ||
          !mask[y * 16 + x - 1] ||
          !mask[y * 16 + x + 1] ||
          !mask[(y - 1) * 16 + x] ||
          !mask[(y + 1) * 16 + x];
        if (edge) ctx.fillStyle = out;
        else if (Math.hypot(x - 9, y - 5) < 2.2) ctx.fillStyle = spot;
        else ctx.fillStyle = main;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    return track(finalizePixelTexture(c, maxAnisotropy));
  });

  // 10. Pixel Flower Sprites (16x24 transparent cutout textures)
  const flowerColors = [
    ['#b32e58', '#ff6d9a', '#ffc9da'], // Pink
    ['#2b64a6', '#5fb8ff', '#cce9ff'], // Sky blue
    ['#b57219', '#ffd149', '#fff4ba'], // Gold
    ['#633ea8', '#b18eff', '#e5d4ff'], // Lavender
    ['#b54524', '#ff7f4d', '#ffd0b0'], // Coral
  ];
  const flowerMaps = flowerColors.map(([dark, petal, hi]) => {
    const [c, ctx] = makePixelCanvas(16, 22);
    // Stem
    ctx.fillStyle = '#2d6b38';
    ctx.fillRect(7, 10, 2, 12);
    ctx.fillStyle = '#479447';
    ctx.fillRect(7, 10, 1, 11);
    // Leaves
    ctx.fillStyle = '#33753d';
    ctx.fillRect(4, 15, 3, 2);
    ctx.fillRect(9, 14, 3, 2);
    ctx.fillStyle = '#65b557';
    ctx.fillRect(4, 15, 2, 1);
    ctx.fillRect(10, 14, 2, 1);
    // Petals (pixel ring)
    const pts = [
      [8, 3],
      [12, 6],
      [10, 10],
      [6, 10],
      [4, 6],
    ];
    for (const [px, py] of pts) {
      ctx.fillStyle = dark;
      ctx.fillRect(px - 2, py - 2, 4, 4);
      ctx.fillStyle = petal;
      ctx.fillRect(px - 1, py - 1, 3, 3);
      ctx.fillStyle = hi;
      ctx.fillRect(px - 1, py - 1, 1, 1);
    }
    // Center
    ctx.fillStyle = '#b87616';
    ctx.fillRect(6, 5, 4, 4);
    ctx.fillStyle = '#ffe15e';
    ctx.fillRect(7, 6, 2, 2);
    return track(finalizePixelTexture(c, maxAnisotropy));
  });

  // 11. Pixel Fern Sprite (24x20)
  const [fnC, fnCtx] = makePixelCanvas(24, 20);
  const fernShades = ['#1f4d2c', '#2e6b38', '#458e47', '#6cb658', '#8fd16f'];
  for (let i = 0; i < 6; i++) {
    const dir = i % 2 === 0 ? -1 : 1;
    const ang = -Math.PI / 2 + dir * (0.28 + Math.floor(i / 2) * 0.34);
    const len = 13 + (i % 3) * 2;
    let fx = 12;
    let fy = 19;
    for (let s = 1; s <= len; s++) {
      const t = s / len;
      const a = ang + dir * 0.42 * t * t;
      fx += Math.cos(a);
      fy += Math.sin(a);
      const col = fernShades[Math.min(4, 1 + Math.floor(t * 3.5))];
      fnCtx.fillStyle = col;
      fnCtx.fillRect(Math.round(fx), Math.round(fy), 1, 1);
      if (s > 2 && s % 2 === 0) {
        fnCtx.fillRect(Math.round(fx - 1), Math.round(fy), 1, 1);
        fnCtx.fillRect(Math.round(fx + 1), Math.round(fy), 1, 1);
      }
    }
  }
  const fernMap = track(finalizePixelTexture(fnC, maxAnisotropy));

  // 12. Pond Reed Sprite (16x24)
  const [rdC, rdCtx] = makePixelCanvas(16, 24);
  const reedStalks = [
    [4, 23, 15, 0],
    [8, 23, 21, 1],
    [11, 23, 17, -1],
  ];
  for (const [rx, ry, rh, lean] of reedStalks) {
    for (let k = 0; k < rh; k++) {
      const x = Math.round(rx + (lean * k) / rh);
      rdCtx.fillStyle = k > rh * 0.6 ? '#67a657' : '#356d3d';
      rdCtx.fillRect(x, ry - k, 1, 1);
    }
    if (rh > 18) {
      rdCtx.fillStyle = '#6f482b';
      rdCtx.fillRect(rx + lean - 1, ry - rh + 2, 2, 4);
    }
  }
  const reedMap = track(finalizePixelTexture(rdC, maxAnisotropy));

  // Unused WORLD_HALF import guard
  void WORLD_HALF;

  return {
    terrain,
    oakBark,
    birchBark,
    leavesOak,
    leavesBirch,
    leavesWarm,
    stone,
    lilyPad,
    heroWingFore,
    heroWingHind,
    aiWingMaps,
    flowerMaps,
    fernMap,
    reedMap,
    waterMap,
    dispose: () => {
      allTextures.forEach((t) => t.dispose());
    },
  };
}
