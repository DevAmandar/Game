import * as THREE from 'three';
import type { PixelTexturePack } from './pixelTextures';

export interface ButterflyRig {
  group: THREE.Group;
  leftFore: THREE.Group;
  rightFore: THREE.Group;
  leftHind: THREE.Group;
  rightHind: THREE.Group;
  auraLight?: THREE.PointLight;
}

export function createHeroButterflyModel(textures: PixelTexturePack): ButterflyRig {
  const root = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x35142d,
    roughness: 0.58,
    metalness: 0.12,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffcf56,
    roughness: 0.32,
    metalness: 0.45,
    emissive: 0x3a2400,
    emissiveIntensity: 0.35,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c8,
    roughness: 0.25,
    metalness: 0.1,
  });

  // Thorax (primary body core)
  const thorax = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.44), bodyMat);
  thorax.position.set(0, 0, -0.02);
  thorax.castShadow = true;
  root.add(thorax);

  // Head + eyes
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.22), bodyMat);
  head.position.set(0, 0.03, -0.34);
  root.add(head);

  for (const sgn of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.07), eyeMat);
    eye.position.set(sgn * 0.1, 0.06, -0.38);
    root.add(eye);

    // Segmented pixel antenna + golden club tip
    const antStem = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.46), bodyMat);
    antStem.position.set(sgn * 0.11, 0.16, -0.58);
    antStem.rotation.y = -sgn * 0.26;
    antStem.rotation.x = 0.28;
    root.add(antStem);

    const antTip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06), goldMat);
    antTip.position.set(sgn * 0.18, 0.23, -0.78);
    root.add(antTip);
  }

  // Segmented tapered abdomen with gold bands (visible from behind in 3rd-person view!)
  const segSpecs = [
    { z: 0.3, w: 0.22, h: 0.2, len: 0.22, band: true },
    { z: 0.52, w: 0.17, h: 0.16, len: 0.22, band: true },
    { z: 0.72, w: 0.12, h: 0.12, len: 0.2, band: false },
  ];
  for (const s of segSpecs) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, s.len), bodyMat);
    seg.position.set(0, -0.02, s.z);
    seg.castShadow = true;
    root.add(seg);

    if (s.band) {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(s.w + 0.02, s.h * 0.35, 0.05),
        goldMat
      );
      stripe.position.set(0, 0.04, s.z + 0.04);
      root.add(stripe);
    }
  }

  // 4 Articulated Pixel-Art Wings
  const foreGeo = new THREE.PlaneGeometry(1.18, 0.92);
  const foreMat = new THREE.MeshStandardMaterial({
    map: textures.heroWingFore,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    roughness: 0.48,
    metalness: 0.08,
  });

  const hindGeo = new THREE.PlaneGeometry(0.96, 0.82);
  const hindMat = new THREE.MeshStandardMaterial({
    map: textures.heroWingHind,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    roughness: 0.52,
    metalness: 0.08,
  });

  const leftFore = new THREE.Group();
  leftFore.position.set(-0.1, 0.06, -0.06);
  const lfMesh = new THREE.Mesh(foreGeo, foreMat);
  lfMesh.rotation.x = -Math.PI / 2;
  lfMesh.scale.x = -1;
  lfMesh.position.set(-0.56, 0, -0.16);
  lfMesh.castShadow = true;
  leftFore.add(lfMesh);
  root.add(leftFore);

  const rightFore = new THREE.Group();
  rightFore.position.set(0.1, 0.06, -0.06);
  const rfMesh = new THREE.Mesh(foreGeo, foreMat);
  rfMesh.rotation.x = -Math.PI / 2;
  rfMesh.position.set(0.56, 0, -0.16);
  rfMesh.castShadow = true;
  rightFore.add(rfMesh);
  root.add(rightFore);

  const leftHind = new THREE.Group();
  leftHind.position.set(-0.08, 0.03, 0.14);
  const lhMesh = new THREE.Mesh(hindGeo, hindMat);
  lhMesh.rotation.x = -Math.PI / 2;
  lhMesh.scale.x = -1;
  lhMesh.position.set(-0.44, 0, 0.2);
  lhMesh.castShadow = true;
  leftHind.add(lhMesh);
  root.add(leftHind);

  const rightHind = new THREE.Group();
  rightHind.position.set(0.08, 0.03, 0.14);
  const rhMesh = new THREE.Mesh(hindGeo, hindMat);
  rhMesh.rotation.x = -Math.PI / 2;
  rhMesh.position.set(0.44, 0, 0.2);
  rhMesh.castShadow = true;
  rightHind.add(rhMesh);
  root.add(rightHind);

  const auraLight = new THREE.PointLight(0xffc966, 0.7, 7, 1.8);
  auraLight.position.set(0, 0.35, 0.1);
  root.add(auraLight);

  return { group: root, leftFore, rightFore, leftHind, rightHind, auraLight };
}

export function createAiButterflyModel(wingTex: THREE.CanvasTexture): {
  group: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
} {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.1, 0.44),
    new THREE.MeshStandardMaterial({ color: 0x241826, roughness: 0.65 })
  );
  group.add(body);

  const wingMat = new THREE.MeshStandardMaterial({
    map: wingTex,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    roughness: 0.5,
  });
  const wGeo = new THREE.PlaneGeometry(0.55, 0.55);

  const leftWing = new THREE.Group();
  leftWing.position.set(-0.04, 0.02, 0);
  const lm = new THREE.Mesh(wGeo, wingMat);
  lm.rotation.x = -Math.PI / 2;
  lm.scale.x = -1;
  lm.position.set(-0.27, 0, 0);
  leftWing.add(lm);
  group.add(leftWing);

  const rightWing = new THREE.Group();
  rightWing.position.set(0.04, 0.02, 0);
  const rm = new THREE.Mesh(wGeo, wingMat);
  rm.rotation.x = -Math.PI / 2;
  rm.position.set(0.27, 0, 0);
  rightWing.add(rm);
  group.add(rightWing);

  return { group, leftWing, rightWing };
}

export interface FrogRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  throat: THREE.Mesh;
  tongue: THREE.Mesh;
  leftEye: THREE.Mesh;
  rightEye: THREE.Mesh;
}

export function createPondStoneModel(textures: PixelTexturePack): THREE.Group {
  const stoneGroup = new THREE.Group();
  const rockMat = new THREE.MeshStandardMaterial({
    map: textures.stone,
    roughness: 0.88,
    metalness: 0.04,
  });

  const rockSub = new THREE.Mesh(new THREE.BoxGeometry(4.1, 1.4, 3.7), rockMat);
  rockSub.position.y = -0.68;
  rockSub.receiveShadow = true;
  stoneGroup.add(rockSub);

  const rockBase = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.7, 3.2), rockMat);
  rockBase.position.y = 0.35;
  rockBase.castShadow = true;
  rockBase.receiveShadow = true;
  stoneGroup.add(rockBase);

  const rockMid = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.52, 2.5), rockMat);
  rockMid.position.set(0.08, 0.84, -0.04);
  rockMid.castShadow = true;
  rockMid.receiveShadow = true;
  stoneGroup.add(rockMid);

  const rockTop = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.32, 1.95), rockMat);
  rockTop.position.set(0.04, 1.2, 0);
  rockTop.receiveShadow = true;
  stoneGroup.add(rockTop);

  return stoneGroup;
}

export function createFrogModel(colorVariant = 0): FrogRig {
  const root = new THREE.Group();

  // Frog body group (pivots at y=0 bottom-center so it sits flush on stones or lily pads)
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const mainHex =
    colorVariant === 2
      ? 0x52a346
      : colorVariant === 3
        ? 0x7c8f3b
        : colorVariant % 2 === 0
          ? 0x458b3c
          : 0x3b7d4e;
  const darkHex =
    colorVariant === 2
      ? 0x2b6830
      : colorVariant === 3
        ? 0x4b5722
        : colorVariant % 2 === 0
          ? 0x26592c
          : 0x204d31;

  const frogGreen = new THREE.MeshStandardMaterial({
    color: mainHex,
    roughness: 0.6,
    metalness: 0.05,
  });
  const frogDark = new THREE.MeshStandardMaterial({
    color: darkHex,
    roughness: 0.68,
  });
  const throatMat = new THREE.MeshStandardMaterial({
    color: 0xc2d878,
    roughness: 0.55,
  });
  const eyeYellow = new THREE.MeshStandardMaterial({
    color: 0xffe45c,
    roughness: 0.3,
  });
  const pupilMat = new THREE.MeshStandardMaterial({
    color: 0x111a14,
    roughness: 0.2,
  });

  // Main voxel torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.68, 1.3), frogGreen);
  torso.position.set(0, 0.36, 0);
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Back spots (or golden dorsal crest for playable frog)
  if (colorVariant === 2) {
    const crestMat = new THREE.MeshStandardMaterial({
      color: 0xffd35c,
      roughness: 0.4,
      emissive: 0x3b2800,
      emissiveIntensity: 0.25,
    });
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.96), crestMat);
    crest.position.set(0, 0.72, 0.04);
    bodyGroup.add(crest);
  } else {
    for (const [sx, sz] of [
      [-0.28, 0.22],
      [0.24, 0.1],
      [-0.1, -0.2],
    ]) {
      const spot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.22), frogDark);
      spot.position.set(sx, 0.71, sz);
      bodyGroup.add(spot);
    }
  }

  // Puffing throat sac
  const throat = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.32, 0.5), throatMat);
  throat.position.set(0, 0.25, -0.46);
  bodyGroup.add(throat);

  // Hind legs & front legs
  for (const sgn of [-1, 1]) {
    const hind = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.72), frogDark);
    hind.position.set(sgn * 0.72, 0.24, 0.32);
    hind.castShadow = true;
    bodyGroup.add(hind);

    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.45), frogGreen);
    foot.position.set(sgn * 0.74, 0.06, 0.04);
    bodyGroup.add(foot);

    const frontLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.45, 0.26), frogGreen);
    frontLeg.position.set(sgn * 0.52, 0.22, -0.5);
    bodyGroup.add(frontLeg);
  }

  // Head
  const head = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.42, 0.75), frogGreen);
  head.position.set(0, 0.72, -0.35);
  head.castShadow = true;
  bodyGroup.add(head);

  // Bulging pixel eyes
  const makeEye = (sgn: number): THREE.Mesh => {
    const socket = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), frogDark);
    socket.position.set(sgn * 0.38, 1.02, -0.48);
    bodyGroup.add(socket);

    const iris = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.26), eyeYellow);
    iris.position.set(sgn * 0.38, 1.04, -0.53);
    bodyGroup.add(iris);

    const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.08), pupilMat);
    pupil.position.set(sgn * 0.38, 1.04, -0.64);
    bodyGroup.add(pupil);

    return iris;
  };
  const leftEye = makeEye(-1);
  const rightEye = makeEye(1);

  // Extendable 3D pink pixel tongue (pivoted at mouth, stretches along -Z)
  const tongueGeo = new THREE.BoxGeometry(0.2, 0.14, 1.0);
  tongueGeo.translate(0, 0, -0.5); // anchor at mouth z=0, extends toward -Z
  const tongue = new THREE.Mesh(
    tongueGeo,
    new THREE.MeshStandardMaterial({
      color: 0xff6e97,
      roughness: 0.35,
      emissive: 0x3b0817,
      emissiveIntensity: 0.25,
    })
  );
  tongue.position.set(0, 0.56, -0.72);
  tongue.visible = false;
  bodyGroup.add(tongue);

  return { group: root, bodyGroup, throat, tongue, leftEye, rightEye };
}

export function createMossyLog(textures: PixelTexturePack): THREE.Group {
  const g = new THREE.Group();
  const barkMat = new THREE.MeshStandardMaterial({
    map: textures.oakBark,
    roughness: 0.88,
  });
  const mossMat = new THREE.MeshStandardMaterial({
    map: textures.leavesBirch,
    roughness: 0.9,
  });
  const mushMat = new THREE.MeshStandardMaterial({
    color: 0xf4e3c1,
    roughness: 0.65,
  });

  const trunk = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.95, 1.0), barkMat);
  trunk.position.y = 0.48;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  const moss1 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.2, 0.92), mossMat);
  moss1.position.set(-0.9, 0.98, 0.02);
  moss1.receiveShadow = true;
  g.add(moss1);

  const moss2 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.18, 0.85), mossMat);
  moss2.position.set(1.5, 0.97, -0.04);
  g.add(moss2);

  const mushCap = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.16, 0.35), mushMat);
  mushCap.position.set(-0.2, 1.15, 0.15);
  g.add(mushCap);

  return g;
}

export function createCrossedPlantGeometry(w: number, h: number): THREE.BufferGeometry {
  const p1 = new THREE.PlaneGeometry(w, h);
  p1.translate(0, h / 2, 0);
  const p2 = new THREE.PlaneGeometry(w, h);
  p2.rotateY(Math.PI / 2);
  p2.translate(0, h / 2, 0);

  // Merge two crossed planes cleanly
  const pos1 = p1.attributes.position.array as Float32Array;
  const pos2 = p2.attributes.position.array as Float32Array;
  const uv1 = p1.attributes.uv.array as Float32Array;
  const uv2 = p2.attributes.uv.array as Float32Array;
  const norm1 = p1.attributes.normal.array as Float32Array;
  const norm2 = p2.attributes.normal.array as Float32Array;

  const positions = new Float32Array(pos1.length + pos2.length);
  positions.set(pos1, 0);
  positions.set(pos2, pos1.length);

  const uvs = new Float32Array(uv1.length + uv2.length);
  uvs.set(uv1, 0);
  uvs.set(uv2, uv1.length);

  const normals = new Float32Array(norm1.length + norm2.length);
  normals.set(norm1, 0);
  normals.set(norm2, norm1.length);

  const idx1 = Array.from(p1.index!.array);
  const idx2 = Array.from(p2.index!.array).map((v) => v + 4);
  const indices = new Uint16Array([...idx1, ...idx2]);

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));

  p1.dispose();
  p2.dispose();
  return merged;
}

export interface SnakeRig {
  group: THREE.Group;
  headGroup: THREE.Group;
  tongue: THREE.Group;
  segments: THREE.Group[];
}

export function createSnakeModel(isWild = false): SnakeRig {
  const root = new THREE.Group();

  const scaleEmerald = new THREE.MeshStandardMaterial({
    color: isWild ? 0x5f6b33 : 0x2d8a4e,
    roughness: 0.48,
    metalness: 0.08,
  });
  const scaleDark = new THREE.MeshStandardMaterial({
    color: isWild ? 0x383d1b : 0x184f30,
    roughness: 0.58,
    metalness: 0.05,
  });
  const bellyGold = new THREE.MeshStandardMaterial({
    color: isWild ? 0xd49a4a : 0xe6d378,
    roughness: 0.55,
  });
  const eyeAmber = new THREE.MeshStandardMaterial({
    color: 0xffc83b,
    roughness: 0.25,
    emissive: 0x452800,
    emissiveIntensity: 0.35,
  });
  const pupilMat = new THREE.MeshStandardMaterial({
    color: 0x101812,
    roughness: 0.2,
  });
  const tongueMat = new THREE.MeshStandardMaterial({
    color: 0xff4d73,
    roughness: 0.35,
  });

  // Sculpted Voxel Snake Head (faces -Z)
  const headGroup = new THREE.Group();
  root.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.78), scaleEmerald);
  cranium.position.set(0, 0.22, -0.05);
  cranium.castShadow = true;
  headGroup.add(cranium);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.26, 0.34), scaleEmerald);
  snout.position.set(0, 0.17, -0.52);
  snout.castShadow = true;
  headGroup.add(snout);

  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.74), bellyGold);
  jaw.position.set(0, 0.06, -0.2);
  headGroup.add(jaw);

  // Brow ridges + amber slit eyes
  for (const sgn of [-1, 1]) {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.28), scaleDark);
    brow.position.set(sgn * 0.26, 0.38, -0.22);
    headGroup.add(brow);

    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.16), eyeAmber);
    eye.position.set(sgn * 0.28, 0.27, -0.24);
    headGroup.add(eye);

    const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.11, 0.06), pupilMat);
    pupil.position.set(sgn * 0.33, 0.27, -0.24);
    headGroup.add(pupil);
  }

  // Flicking Forked Tongue
  const tongue = new THREE.Group();
  tongue.position.set(0, 0.14, -0.68);
  const tStem = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.32), tongueMat);
  tStem.position.set(0, 0, -0.15);
  tongue.add(tStem);
  for (const sgn of [-1, 1]) {
    const fork = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.15), tongueMat);
    fork.position.set(sgn * 0.06, 0, -0.34);
    fork.rotation.y = -sgn * 0.4;
    tongue.add(fork);
  }
  headGroup.add(tongue);

  // 9 Articulated Voxel Body Segments (each positioned independently in world space)
  const segments: THREE.Group[] = [];
  const segCount = 9;
  for (let i = 0; i < segCount; i++) {
    const segGroup = new THREE.Group();
    const taper = 1 - (i / segCount) * 0.72;
    const w = 0.54 * taper;
    const h = 0.34 * taper;
    const len = 0.62 * (1 - (i / segCount) * 0.25);

    const bodyBox = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, len),
      i % 2 === 0 ? scaleEmerald : scaleDark
    );
    bodyBox.position.y = h / 2 + 0.03;
    bodyBox.castShadow = true;
    segGroup.add(bodyBox);

    const belly = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.78, h * 0.26, len * 0.92),
      bellyGold
    );
    belly.position.y = h * 0.16;
    segGroup.add(belly);

    if (i % 2 === 0 && i < segCount - 2) {
      const diamond = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.45, 0.06, len * 0.45),
        bellyGold
      );
      diamond.position.y = h + 0.04;
      segGroup.add(diamond);
    }

    root.add(segGroup);
    segments.push(segGroup);
  }

  return { group: root, headGroup, tongue, segments };
}

