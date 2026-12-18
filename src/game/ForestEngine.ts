import * as THREE from 'three';
import { ForestAudio } from './audio';
import { createPixelTexturePack, type PixelTexturePack } from './pixelTextures';
import type { AnimalForm, ClearingInfo, FlightMode, GameSnapshot, TimePreset } from './types';
import {
  createAiButterflyModel,
  createCrossedPlantGeometry,
  createFrogModel,
  createHeroButterflyModel,
  createMossyLog,
  createPondStoneModel,
  createSnakeModel,
  type ButterflyRig,
  type FrogRig,
  type SnakeRig,
} from './voxelModels';
import {
  INITIAL_CLEARINGS,
  POND_CENTER,
  START_POS,
  START_YAW,
  WORLD_SIZE,
  groundHeightAt,
  mulberry32,
  pathSignedDistance,
  pondEdgeFactor,
  pondNormalizedDist,
} from './worldData';

interface PerchSpot {
  x: number;
  y: number;
  z: number;
  kind: 'flower' | 'branch';
}

interface PondPlatform {
  id: number;
  kind: 'stone' | 'lily';
  x: number;
  baseY: number;
  z: number;
  lilyMesh?: THREE.Mesh;
  lilyPhase?: number;
  dip: number;
  occupiedBy: number | null;
}

interface TreeCollider {
  x: number;
  z: number;
  baseY: number;
  trunkR: number;
  trunkH: number;
  crownR: number;
  crownBottomY: number;
  crownTopY: number;
}

interface PondFrog {
  id: number;
  isLand: boolean;
  alive: boolean;
  respawnTimer: number;
  homeX: number;
  homeZ: number;
  rig: FrogRig;
  pos: THREE.Vector3;
  yaw: number;
  state: 'idle' | 'hop' | 'telegraph' | 'strike' | 'cooldown';
  timer: number;
  platformId: number;
  hopFrom: THREE.Vector3;
  hopTo: THREE.Vector3;
  hopDuration: number;
  targetPlatformId: number;
  aimYaw: number;
  hitDone: boolean;
  scanYawOffset: number;
}

interface WildSnake {
  id: number;
  rig: SnakeRig;
  spine: THREE.Vector3[];
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  state: 'patrol' | 'telegraph' | 'lunge' | 'cooldown';
  timer: number;
  targetPos: THREE.Vector3;
  hitDone: boolean;
}

interface NectarRing {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  collected: boolean;
  phase: number;
}

interface AiButterfly {
  rig: {
    group: THREE.Group;
    leftWing: THREE.Group;
    rightWing: THREE.Group;
  };
  x: number;
  y: number;
  z: number;
  yaw: number;
  phase: number;
  targetYaw: number;
  speed: number;
  alive: boolean;
  respawnTimer: number;
}

interface ParticleItem {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
  size: number;
}

// Reusable scratch math objects (zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _col = new THREE.Color();

export class ForestEngine {
  private container: HTMLElement;
  private onSnapshot: (snap: GameSnapshot) => void;
  private onRequestMorph?: () => void;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private textures!: PixelTexturePack;
  private audio = new ForestAudio();
  private isSoftwareGl = false;
  private contextLost = false;
  private frameId = 0;
  private destroyed = false;

  // Lighting & Atmosphere
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private fillLight!: THREE.DirectionalLight;
  private sunShafts: { mesh: THREE.Mesh; baseOpacity: number }[] = [];
  private pondGlow!: THREE.PointLight;
  private timePreset: TimePreset = 'morning';

  // Water & Pond Platforms
  private waterMesh!: THREE.Mesh;
  private platforms: PondPlatform[] = [];
  private leapTargetRing!: THREE.Mesh;
  private focusedPlatform: PondPlatform | null = null;
  private treeColliders: TreeCollider[] = [];
  private dustPoints!: THREE.Points;
  private dustHome: { x: number; y: number; z: number; phase: number; speed: number }[] = [];

  // Actors & Collectibles
  private heroRig!: ButterflyRig;
  private snakeRig!: SnakeRig;
  private playerFrogRig!: FrogRig;
  private snakeSpine: THREE.Vector3[] = [];
  private frogTongueTimer = 0;
  private frogTongueHitIds = new Set<number>();
  private snakeBiteTimer = 0;
  private snakeBiteHitIds = new Set<number>();
  private climbingTree: TreeCollider | null = null;
  private snakeClimbCooldown = 0;
  private autoLeapTimer = 0;
  private frogs: PondFrog[] = [];
  private wildSnakes: WildSnake[] = [];
  private ais: AiButterfly[] = [];
  private perches: PerchSpot[] = [];
  private rings: NectarRing[] = [];
  private clearings: ClearingInfo[] = [];

  // Trail / Sparkle Particle Pool
  private particleMesh!: THREE.InstancedMesh;
  private particles: ParticleItem[] = [];
  private particleCursor = 0;

  // Player Physics State (3D shooter-style yaw + pitch flight / ground morphs)
  private animal: AnimalForm = 'butterfly';
  private playerPos = new THREE.Vector3(START_POS.x, 2.5, START_POS.z);
  private playerVel = new THREE.Vector3(0, 0, -4.5);
  private playerYaw = START_YAW;
  private playerAimPitch = 0; // -0.82 rad (down) .. +0.82 rad (up)
  private playerBank = 0;
  private playerPitchVis = 0;
  private flapPhase = 0;
  private mode: FlightMode = 'fly';
  private energy = 0.92;
  private wingHealth = 1.0;
  private waterBreath = 1.0;
  private inWater = false;
  private waterWarnCooldown = 0;
  private dashTimer = 0;
  private dashCooldown = 0;
  private invulnTimer = 0;
  private flutterBurstTimer = 0;
  private trailTimer = 0;
  private activePerch: PerchSpot | null = null;
  private nectarCount = 0;
  private snakeScore = 0;
  private frogScore = 0;
  private toastMessage: string | null = null;
  private toastTimer = 0;
  private downGraceTimer = 0;

  // Camera & Mouse Look State
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private shakeStrength = 0;
  private pointerLocked = false;
  private mouseAimActive = false;
  private isPointerDown = false;
  private hasLastPointer = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Input State
  private keys = new Set<string>();
  private lastTime = performance.now();
  private simTime = 0;
  private lastHudPush = 0;

  // Bound event listeners
  private handleResizeBound: () => void;
  private handleKeyDownBound: (e: KeyboardEvent) => void;
  private handleKeyUpBound: (e: KeyboardEvent) => void;
  private handleBlurBound: () => void;
  private handlePointerDownBound: (e: PointerEvent) => void;
  private handlePointerMoveBound: (e: PointerEvent) => void;
  private handlePointerUpBound: () => void;
  private handlePointerLockChangeBound: () => void;
  private handleContextLostBound: (e: Event) => void;
  private handleContextRestoredBound: () => void;

  // Disposables registry
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  constructor(
    container: HTMLElement,
    onSnapshot: (snap: GameSnapshot) => void,
    onRequestMorph?: () => void
  ) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.onRequestMorph = onRequestMorph;

    this.handleResizeBound = this.onResize.bind(this);
    this.handleKeyDownBound = this.onKeyDown.bind(this);
    this.handleKeyUpBound = this.onKeyUp.bind(this);
    this.handleBlurBound = () => {
      this.keys.clear();
      this.isPointerDown = false;
      this.hasLastPointer = false;
    };
    this.handlePointerDownBound = this.onPointerDown.bind(this);
    this.handlePointerMoveBound = this.onPointerMove.bind(this);
    this.handlePointerUpBound = () => {
      this.isPointerDown = false;
    };
    this.handlePointerLockChangeBound = () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
      if (this.pointerLocked) {
        this.mouseAimActive = true;
      }
      this.hasLastPointer = false;
      this.pushSnapshot(true);
    };
    this.handleContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
    };
    this.handleContextRestoredBound = () => {
      this.contextLost = false;
      this.lastTime = performance.now();
      this.startLoop();
    };

    this.initRendererAndScene();
    this.buildEnvironment();
    this.buildTerrainAndPond();
    this.buildVoxelForest();
    this.buildFloraAndLogs();
    this.buildCollectibleRings();
    this.buildActors();
    this.buildVolumetricSunbeams();
    this.buildParticles();
    this.applyTimePreset('morning');
    this.resetPlayerState();
    this.bindEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.pushSnapshot(true);
    this.startLoop();
  }

  private initRendererAndScene(): void {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
      preserveDrawingBuffer: false,
    });
    const gl = this.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    this.isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.setClearColor(0x95cbe6, 1);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.backgroundColor = '#0d1914';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x95cbe6);
    this.scene.fog = new THREE.FogExp2(0xb6d8ba, 0.0145);

    this.camera = new THREE.PerspectiveCamera(56, w / h, 0.2, 220);

    const maxAniso = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.textures = createPixelTexturePack(maxAniso);
  }

  private buildEnvironment(): void {
    this.hemiLight = new THREE.HemisphereLight(0xaad9f5, 0x3b5f35, 0.85);
    this.hemiLight.position.set(0, 50, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0c9, 1.48);
    this.sunLight.position.set(-34, 48, -22);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    const d = 46;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 140;
    this.sunLight.shadow.bias = -0.0006;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight(0x8ec8e8, 0.4);
    this.fillLight.position.set(30, 18, 25);
    this.scene.add(this.fillLight);

    this.pondGlow = new THREE.PointLight(0x52dfd5, 0.0, 26, 1.6);
    this.pondGlow.position.set(POND_CENTER.x, 1.2, POND_CENTER.z);
    this.scene.add(this.pondGlow);
  }

  private buildTerrainAndPond(): void {
    const segs = 128;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, groundHeightAt(x, z));
    }
    geo.computeVertexNormals();
    this.geometries.push(geo);

    const terrainMat = new THREE.MeshStandardMaterial({
      map: this.textures.terrain,
      roughness: 0.94,
      metalness: 0.02,
    });
    this.materials.push(terrainMat);

    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.receiveShadow = true;
    this.scene.add(terrainMesh);

    // Pond Water Plane
    const waterGeo = new THREE.CircleGeometry(21, 36);
    waterGeo.rotateX(-Math.PI / 2);
    waterGeo.scale(1.0, 1.0, 0.82);
    this.geometries.push(waterGeo);

    const waterMat = new THREE.MeshStandardMaterial({
      map: this.textures.waterMap,
      color: 0x5cc4c9,
      roughness: 0.24,
      metalness: 0.12,
      transparent: true,
      opacity: 0.82,
    });
    this.materials.push(waterMat);

    this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.waterMesh.position.set(POND_CENTER.x, -0.34, POND_CENTER.z);
    this.waterMesh.receiveShadow = true;
    this.scene.add(this.waterMesh);

    // 4 Mossy Voxel Pond Stones (Frog perches!)
    const stoneCoords: Array<[number, number, number]> = [
      [-5.8, -2.5, 0.3],   // Hero foreground pond stone (matches screenshot!)
      [-15.2, -5.0, 1.4],
      [-11.5, -14.2, -0.8],
      [-19.2, -10.4, 2.1],
    ];
    stoneCoords.forEach(([sx, sz, rot], idx) => {
      const stone = createPondStoneModel(this.textures);
      stone.position.set(sx, -0.76, sz);
      stone.rotation.y = rot;
      this.scene.add(stone);
      this.platforms.push({
        id: this.platforms.length,
        kind: 'stone',
        x: sx + 0.04,
        baseY: 0.6,
        z: sz,
        dip: 0,
        occupiedBy: idx < 2 ? idx : null,
      });
    });

    // Floating Voxel Lily Pads + Pink Lotus Blossoms (Frog hopping pads!)
    const padGeo = new THREE.BoxGeometry(1.85, 0.1, 1.85);
    this.geometries.push(padGeo);
    const padMat = new THREE.MeshStandardMaterial({
      map: this.textures.lilyPad,
      alphaTest: 0.4,
      roughness: 0.68,
    });
    this.materials.push(padMat);

    const lotusMat = new THREE.MeshStandardMaterial({
      color: 0xff89b5,
      roughness: 0.45,
      emissive: 0x3b1020,
      emissiveIntensity: 0.18,
    });
    const lotusCenterMat = new THREE.MeshStandardMaterial({
      color: 0xffe066,
      roughness: 0.35,
    });
    this.materials.push(lotusMat, lotusCenterMat);

    const rng = mulberry32(31904);
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2 + (rng() - 0.5) * 0.25;
      const rad = 0.24 + rng() * 0.6;
      const e = pondEdgeFactor(ang) * rad;
      const lx = POND_CENTER.x + 17 * e * Math.cos(ang);
      const lz = POND_CENTER.z + 13.5 * e * Math.sin(ang);

      let nearStone = false;
      for (const p of this.platforms) {
        if ((p.x - lx) ** 2 + (p.z - lz) ** 2 < 3.4 * 3.4) {
          nearStone = true;
          break;
        }
      }
      if (nearStone) continue;

      const pad = new THREE.Mesh(padGeo, padMat);
      const sc = 0.95 + rng() * 0.45;
      pad.scale.set(sc, 1, sc);
      pad.rotation.y = rng() * Math.PI * 2;
      pad.position.set(lx, -0.28, lz);
      pad.receiveShadow = true;
      this.scene.add(pad);

      if (i % 5 === 0) {
        const lotusGeo = new THREE.BoxGeometry(0.5, 0.24, 0.5);
        const centerGeo = new THREE.BoxGeometry(0.22, 0.2, 0.22);
        this.geometries.push(lotusGeo, centerGeo);
        const lotus = new THREE.Mesh(lotusGeo, lotusMat);
        lotus.position.set(0.35, 0.14, 0.25);
        const center = new THREE.Mesh(centerGeo, lotusCenterMat);
        center.position.set(0.35, 0.25, 0.25);
        pad.add(lotus);
        pad.add(center);
      }

      this.platforms.push({
        id: this.platforms.length,
        kind: 'lily',
        x: lx,
        baseY: -0.23,
        z: lz,
        lilyMesh: pad,
        lilyPhase: rng() * Math.PI * 2,
        dip: 0,
        occupiedBy: null,
      });
    }

    // Highlight ring for Frog's focused stone / lily pad precision leap
    const targetGeo = new THREE.RingGeometry(0.95, 1.28, 24);
    targetGeo.rotateX(-Math.PI / 2);
    const targetMat = new THREE.MeshBasicMaterial({
      color: 0xffe46b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.geometries.push(targetGeo);
    this.materials.push(targetMat);
    this.leapTargetRing = new THREE.Mesh(targetGeo, targetMat);
    this.leapTargetRing.visible = false;
    this.scene.add(this.leapTargetRing);
  }

  private buildVoxelForest(): void {
    const rng = mulberry32(77123);

    interface TreePlacement {
      x: number;
      y: number;
      z: number;
      scale: number;
      yaw: number;
      kind: 'oak' | 'birch';
      tint: number;
    }

    const placements: TreePlacement[] = [];
    const heroTrees: Array<[number, number, 'oak' | 'birch', number]> = [
      [-10, 14, 'oak', 1.15],
      [11, 13, 'oak', 1.2],
      [-17, 6, 'birch', 1.0],
      [13, 2, 'oak', 1.1],
      [18, 8, 'birch', 0.95],
      [-26, -16, 'oak', 1.18],
      [-21, -24, 'birch', 1.05],
      [14, -15, 'oak', 1.15],
      [22, -26, 'birch', 1.0],
      [-8, -28, 'oak', 1.22],
      [12, -32, 'oak', 1.12],
    ];
    for (const [tx, tz, kind, sc] of heroTrees) {
      placements.push({
        x: tx,
        y: groundHeightAt(tx, tz),
        z: tz,
        scale: sc,
        yaw: rng() * Math.PI * 2,
        kind,
        tint: 0.92 + rng() * 0.16,
      });
    }

    let attempts = 0;
    while (placements.length < 155 && attempts++ < 8000) {
      const isOuter = placements.length > 90;
      const ang = rng() * Math.PI * 2;
      const dist = isOuter ? 48 + rng() * 58 : 14 + rng() * 44;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;

      if (pondNormalizedDist(x, z) < 1.28) continue;
      if (pathSignedDistance(x, z) < 2.9) continue;
      if (Math.hypot(x - START_POS.x, z - START_POS.z) < 8.5) continue;

      let tooClose = false;
      for (const p of placements) {
        if ((p.x - x) ** 2 + (p.z - z) ** 2 < 46) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const kind = rng() < 0.32 ? 'birch' : 'oak';
      placements.push({
        x,
        y: groundHeightAt(x, z),
        z,
        scale: 0.86 + rng() * 0.42,
        yaw: rng() * Math.PI * 2,
        kind,
        tint: 0.86 + rng() * 0.28,
      });
    }

    const oakTrees = placements.filter((t) => t.kind === 'oak');
    const birchTrees = placements.filter((t) => t.kind === 'birch');

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.geometries.push(boxGeo);

    const oakBarkMat = new THREE.MeshStandardMaterial({
      map: this.textures.oakBark,
      roughness: 0.9,
      metalness: 0.02,
    });
    const birchBarkMat = new THREE.MeshStandardMaterial({
      map: this.textures.birchBark,
      roughness: 0.78,
      metalness: 0.02,
    });
    const oakLeafMat = new THREE.MeshStandardMaterial({
      map: this.textures.leavesOak,
      roughness: 0.84,
      metalness: 0.02,
    });
    const birchLeafMat = new THREE.MeshStandardMaterial({
      map: this.textures.leavesBirch,
      roughness: 0.82,
      metalness: 0.02,
    });
    const warmLeafMat = new THREE.MeshStandardMaterial({
      map: this.textures.leavesWarm,
      roughness: 0.8,
      metalness: 0.02,
    });
    this.materials.push(oakBarkMat, birchBarkMat, oakLeafMat, birchLeafMat, warmLeafMat);

    const oakTrunkMesh = new THREE.InstancedMesh(boxGeo, oakBarkMat, oakTrees.length * 4);
    oakTrunkMesh.castShadow = true;
    oakTrunkMesh.receiveShadow = true;

    const birchTrunkMesh = new THREE.InstancedMesh(boxGeo, birchBarkMat, birchTrees.length * 2);
    birchTrunkMesh.castShadow = true;
    birchTrunkMesh.receiveShadow = true;

    const oakCanopyMesh = new THREE.InstancedMesh(boxGeo, oakLeafMat, oakTrees.length * 4);
    oakCanopyMesh.castShadow = true;
    oakCanopyMesh.receiveShadow = true;

    const birchCanopyMesh = new THREE.InstancedMesh(boxGeo, birchLeafMat, birchTrees.length * 3);
    birchCanopyMesh.castShadow = true;
    birchCanopyMesh.receiveShadow = true;

    const warmCapMesh = new THREE.InstancedMesh(boxGeo, warmLeafMat, placements.length);
    warmCapMesh.castShadow = true;
    warmCapMesh.receiveShadow = true;

    let oi = 0;
    let oci = 0;
    let wi = 0;

    for (const t of oakTrees) {
      const s = t.scale;
      const trunkH = 7.4 * s;
      const trunkW = 1.45 * s;

      this.treeColliders.push({
        x: t.x,
        z: t.z,
        baseY: t.y,
        trunkR: trunkW * 0.56,
        trunkH,
        crownR: 2.95 * s,
        crownBottomY: t.y + trunkH - 0.5 * s,
        crownTopY: t.y + trunkH + 3.8 * s,
      });

      _euler.set(0, t.yaw, 0);
      _quat.setFromEuler(_euler);
      _v1.set(t.x, t.y + trunkH / 2 - 0.15, t.z);
      _scale.set(trunkW, trunkH, trunkW);
      _mat4.compose(_v1, _quat, _scale);
      oakTrunkMesh.setMatrixAt(oi++, _mat4);

      _v1.set(t.x + Math.cos(t.yaw) * 0.7 * s, t.y + 0.45 * s, t.z + Math.sin(t.yaw) * 0.7 * s);
      _scale.set(0.95 * s, 1.1 * s, 0.95 * s);
      _mat4.compose(_v1, _quat, _scale);
      oakTrunkMesh.setMatrixAt(oi++, _mat4);

      _v1.set(t.x - Math.cos(t.yaw) * 0.7 * s, t.y + 0.38 * s, t.z - Math.sin(t.yaw) * 0.7 * s);
      _scale.set(0.85 * s, 0.95 * s, 0.85 * s);
      _mat4.compose(_v1, _quat, _scale);
      oakTrunkMesh.setMatrixAt(oi++, _mat4);

      const bx = t.x + Math.cos(t.yaw + 1.1) * 1.35 * s;
      const bz = t.z + Math.sin(t.yaw + 1.1) * 1.35 * s;
      const by = t.y + 3.1 * s;
      _v1.set(bx, by, bz);
      _scale.set(1.4 * s, 0.42 * s, 0.45 * s);
      _mat4.compose(_v1, _quat, _scale);
      oakTrunkMesh.setMatrixAt(oi++, _mat4);

      this.perches.push({ x: bx, y: by + 0.3, z: bz, kind: 'branch' });

      const crownY = t.y + trunkH + 1.1 * s;
      const blocks: Array<[number, number, number, number, number, number]> = [
        [0, crownY, 0, 5.6 * s, 3.4 * s, 5.6 * s],
        [-1.6 * s, crownY - 0.6 * s, 1.1 * s, 3.8 * s, 2.8 * s, 3.8 * s],
        [1.7 * s, crownY - 0.5 * s, -1.0 * s, 3.9 * s, 2.9 * s, 3.8 * s],
        [0.4 * s, crownY + 1.7 * s, 0.3 * s, 4.1 * s, 2.2 * s, 4.1 * s],
      ];
      _col.setRGB(t.tint, t.tint, t.tint);
      for (const [ox, cy, oz, bw, bh, bd] of blocks) {
        _v1.set(t.x + ox, cy, t.z + oz);
        _scale.set(bw, bh, bd);
        _mat4.compose(_v1, _quat, _scale);
        oakCanopyMesh.setMatrixAt(oci, _mat4);
        oakCanopyMesh.setColorAt(oci, _col);
        oci++;
      }

      _v1.set(t.x - 0.3 * s, crownY + 2.6 * s, t.z - 0.3 * s);
      _scale.set(3.2 * s, 1.2 * s, 3.2 * s);
      _mat4.compose(_v1, _quat, _scale);
      warmCapMesh.setMatrixAt(wi, _mat4);
      warmCapMesh.setColorAt(wi, _col);
      wi++;
    }

    let bi = 0;
    let bci = 0;
    for (const t of birchTrees) {
      const s = t.scale;
      const trunkH = 8.4 * s;
      const trunkW = 0.85 * s;

      this.treeColliders.push({
        x: t.x,
        z: t.z,
        baseY: t.y,
        trunkR: trunkW * 0.62,
        trunkH,
        crownR: 2.35 * s,
        crownBottomY: t.y + trunkH - 0.8 * s,
        crownTopY: t.y + trunkH + 2.5 * s,
      });

      _euler.set(0, t.yaw, 0);
      _quat.setFromEuler(_euler);
      _v1.set(t.x, t.y + trunkH / 2 - 0.15, t.z);
      _scale.set(trunkW, trunkH, trunkW);
      _mat4.compose(_v1, _quat, _scale);
      birchTrunkMesh.setMatrixAt(bi++, _mat4);

      _v1.set(t.x, t.y + 0.35 * s, t.z);
      _scale.set(1.25 * s, 0.7 * s, 1.25 * s);
      _mat4.compose(_v1, _quat, _scale);
      birchTrunkMesh.setMatrixAt(bi++, _mat4);

      const crownY = t.y + trunkH + 0.6 * s;
      const blocks: Array<[number, number, number, number, number, number]> = [
        [0, crownY, 0, 4.4 * s, 2.8 * s, 4.4 * s],
        [-1.1 * s, crownY + 0.8 * s, 0.8 * s, 3.0 * s, 2.2 * s, 3.0 * s],
        [1.1 * s, crownY - 0.4 * s, -0.8 * s, 3.2 * s, 2.2 * s, 3.2 * s],
      ];
      _col.setRGB(t.tint, t.tint, t.tint);
      for (const [ox, cy, oz, bw, bh, bd] of blocks) {
        _v1.set(t.x + ox, cy, t.z + oz);
        _scale.set(bw, bh, bd);
        _mat4.compose(_v1, _quat, _scale);
        birchCanopyMesh.setMatrixAt(bci, _mat4);
        birchCanopyMesh.setColorAt(bci, _col);
        bci++;
      }

      _v1.set(t.x, crownY + 1.9 * s, t.z);
      _scale.set(2.6 * s, 1.1 * s, 2.6 * s);
      _mat4.compose(_v1, _quat, _scale);
      warmCapMesh.setMatrixAt(wi, _mat4);
      warmCapMesh.setColorAt(wi, _col);
      wi++;
    }

    for (const im of [
      oakTrunkMesh,
      birchTrunkMesh,
      oakCanopyMesh,
      birchCanopyMesh,
      warmCapMesh,
    ]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      this.scene.add(im);
    }
  }

  private buildFloraAndLogs(): void {
    const rng = mulberry32(99105);

    const flowerGeo = createCrossedPlantGeometry(1.0, 1.35);
    this.geometries.push(flowerGeo);

    const flowerBuckets: Array<{ x: number; y: number; z: number; yaw: number; sc: number }>[] =
      this.textures.flowerMaps.map(() => []);

    for (let i = 0; i < 340; i++) {
      let x = 0;
      let z = 0;
      if (i < 95) {
        z = -28 + rng() * 54;
        const trailX = Math.sin(z * 0.055) * 4.5 + Math.cos(z * 0.024) * 2.2 + 2.5;
        const side = rng() < 0.5 ? -1 : 1;
        x = trailX + side * (2.5 + rng() * 3.8);
      } else {
        const ang = rng() * Math.PI * 2;
        const r = 10 + rng() * 64;
        x = Math.cos(ang) * r;
        z = Math.sin(ang) * r;
      }

      if (pondNormalizedDist(x, z) < 1.12) continue;
      if (pathSignedDistance(x, z) < -0.3) continue;

      const y = groundHeightAt(x, z);
      const variant = Math.floor(rng() * this.textures.flowerMaps.length);
      const sc = 0.85 + rng() * 0.45;
      flowerBuckets[variant].push({ x, y, z, yaw: rng() * Math.PI, sc });
      this.perches.push({ x, y: y + 1.15 * sc, z, kind: 'flower' });
    }

    flowerBuckets.forEach((list, idx) => {
      if (list.length === 0) return;
      const mat = new THREE.MeshStandardMaterial({
        map: this.textures.flowerMaps[idx],
        alphaTest: 0.45,
        side: THREE.DoubleSide,
        roughness: 0.72,
      });
      this.materials.push(mat);
      const im = new THREE.InstancedMesh(flowerGeo, mat, list.length);
      im.castShadow = true;
      im.receiveShadow = true;
      list.forEach((f, j) => {
        _euler.set(0, f.yaw, 0);
        _quat.setFromEuler(_euler);
        _v1.set(f.x, f.y - 0.04, f.z);
        _scale.set(f.sc, f.sc, f.sc);
        _mat4.compose(_v1, _quat, _scale);
        im.setMatrixAt(j, _mat4);
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      this.scene.add(im);
    });

    const fernGeo = createCrossedPlantGeometry(1.75, 1.35);
    this.geometries.push(fernGeo);
    const fernMat = new THREE.MeshStandardMaterial({
      map: this.textures.fernMap,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.78,
    });
    this.materials.push(fernMat);

    const fernCoords: Array<{ x: number; y: number; z: number; yaw: number; sc: number }> = [];
    for (let i = 0; i < 240; i++) {
      const ang = rng() * Math.PI * 2;
      const r = 8 + rng() * 66;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      if (pondNormalizedDist(x, z) < 1.1) continue;
      if (pathSignedDistance(x, z) < -0.1) continue;
      fernCoords.push({
        x,
        y: groundHeightAt(x, z) - 0.05,
        z,
        yaw: rng() * Math.PI,
        sc: 0.8 + rng() * 0.65,
      });
    }
    const fernIm = new THREE.InstancedMesh(fernGeo, fernMat, fernCoords.length);
    fernIm.castShadow = true;
    fernIm.receiveShadow = true;
    fernCoords.forEach((f, i) => {
      _euler.set(0, f.yaw, 0);
      _quat.setFromEuler(_euler);
      _v1.set(f.x, f.y, f.z);
      _scale.set(f.sc, f.sc, f.sc);
      _mat4.compose(_v1, _quat, _scale);
      fernIm.setMatrixAt(i, _mat4);
    });
    fernIm.instanceMatrix.needsUpdate = true;
    fernIm.computeBoundingSphere();
    this.scene.add(fernIm);

    const reedGeo = createCrossedPlantGeometry(1.1, 1.85);
    this.geometries.push(reedGeo);
    const reedMat = new THREE.MeshStandardMaterial({
      map: this.textures.reedMap,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.8,
    });
    this.materials.push(reedMat);
    const reedCount = 46;
    const reedIm = new THREE.InstancedMesh(reedGeo, reedMat, reedCount);
    for (let i = 0; i < reedCount; i++) {
      const ang = (i / reedCount) * Math.PI * 2 + (rng() - 0.5) * 0.12;
      const e = pondEdgeFactor(ang) * (1.03 + rng() * 0.07);
      const rx = POND_CENTER.x + 19 * e * Math.cos(ang);
      const rz = POND_CENTER.z + 15 * e * Math.sin(ang);
      const ry = groundHeightAt(rx, rz) - 0.06;
      _euler.set(0, rng() * Math.PI, 0);
      _quat.setFromEuler(_euler);
      _v1.set(rx, ry, rz);
      _scale.setScalar(0.85 + rng() * 0.45);
      _mat4.compose(_v1, _quat, _scale);
      reedIm.setMatrixAt(i, _mat4);
    }
    reedIm.instanceMatrix.needsUpdate = true;
    reedIm.computeBoundingSphere();
    this.scene.add(reedIm);

    const rockGeo = new THREE.BoxGeometry(1.6, 1.0, 1.4);
    this.geometries.push(rockGeo);
    const rockMat = new THREE.MeshStandardMaterial({
      map: this.textures.stone,
      roughness: 0.88,
    });
    this.materials.push(rockMat);
    const rockIm = new THREE.InstancedMesh(rockGeo, rockMat, 30);
    rockIm.castShadow = true;
    rockIm.receiveShadow = true;
    for (let i = 0; i < 30; i++) {
      const ang = rng() * Math.PI * 2;
      const r = i < 12 ? 1.06 + rng() * 0.14 : 18 + rng() * 52;
      const rx = i < 12 ? POND_CENTER.x + 19 * pondEdgeFactor(ang) * r * Math.cos(ang) : Math.cos(ang) * r;
      const rz = i < 12 ? POND_CENTER.z + 15 * pondEdgeFactor(ang) * r * Math.sin(ang) : Math.sin(ang) * r;
      const ry = groundHeightAt(rx, rz);
      _euler.set(0, rng() * Math.PI, 0);
      _quat.setFromEuler(_euler);
      _v1.set(rx, ry + 0.35, rz);
      _scale.set(0.8 + rng() * 0.8, 0.65 + rng() * 0.6, 0.8 + rng() * 0.8);
      _mat4.compose(_v1, _quat, _scale);
      rockIm.setMatrixAt(i, _mat4);
    }
    rockIm.instanceMatrix.needsUpdate = true;
    rockIm.computeBoundingSphere();
    this.scene.add(rockIm);

    const logSpots: Array<[number, number, number]> = [
      [14.5, 5.5, 0.35],
      [-22, 22, -0.45],
      [28, -28, 1.1],
      [-32, -24, 0.8],
      [8, -52, -0.2],
    ];
    for (const [lx, lz, rot] of logSpots) {
      const log = createMossyLog(this.textures);
      log.position.set(lx, groundHeightAt(lx, lz) - 0.08, lz);
      log.rotation.y = rot;
      this.scene.add(log);
    }
  }

  private buildCollectibleRings(): void {
    const ringGeo = new THREE.TorusGeometry(0.95, 0.14, 8, 16);
    this.geometries.push(ringGeo);

    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xffe47a,
      emissive: 0xffb830,
      emissiveIntensity: 1.05,
      roughness: 0.25,
      metalness: 0.35,
    });
    this.materials.push(ringMat);

    const rng = mulberry32(55123);
    const ringPositions: Array<[number, number, number]> = [];

    for (let i = 0; i < 8; i++) {
      const z = 11 - i * 4.2;
      const x = Math.sin(z * 0.055) * 4.5 + Math.cos(z * 0.024) * 2.2 + 2.5;
      const y = groundHeightAt(x, z) + 2.25 + Math.sin(i * 0.6) * 0.35;
      ringPositions.push([x, y, z]);
    }

    for (const cl of INITIAL_CLEARINGS) {
      for (let k = 0; k < 4 && ringPositions.length < 50; k++) {
        const a = (k / 4) * Math.PI * 2 + rng() * 0.4;
        const r = 4.5 + rng() * 5.5;
        const x = cl.x + Math.cos(a) * r;
        const z = cl.z + Math.sin(a) * r;
        const y = Math.max(0.2, groundHeightAt(x, z)) + 2.2 + rng() * 1.4;
        ringPositions.push([x, y, z]);
      }
    }
    while (ringPositions.length < 50) {
      const a = rng() * Math.PI * 2;
      const r = 10 + rng() * 54;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = Math.max(0.1, groundHeightAt(x, z)) + 2.2 + rng() * 1.8;
      ringPositions.push([x, y, z]);
    }

    ringPositions.forEach(([x, y, z], idx) => {
      const mesh = new THREE.Mesh(ringGeo, ringMat);
      mesh.position.set(x, y, z);
      mesh.rotation.y = (idx * 0.4) % Math.PI;
      this.scene.add(mesh);
      this.rings.push({
        mesh,
        x,
        y,
        z,
        collected: false,
        phase: idx * 0.7,
      });
    });
  }

  private buildActors(): void {
    // Playable Forms: Hero Butterfly, Emerald Snake, and Playable Pond Frog
    this.heroRig = createHeroButterflyModel(this.textures);
    this.scene.add(this.heroRig.group);

    this.snakeRig = createSnakeModel();
    this.snakeRig.group.visible = false;
    this.scene.add(this.snakeRig.group);

    this.playerFrogRig = createFrogModel(2);
    this.playerFrogRig.group.visible = false;
    this.scene.add(this.playerFrogRig.group);

    // 4 Pond Frogs stationed across pond stones & lily pads
    const initialPlatformIds = [0, 1, 5, 9].map((id) =>
      Math.min(id, Math.max(0, this.platforms.length - 1))
    );
    const rng = mulberry32(8421);
    for (let i = 0; i < 4; i++) {
      const platId = initialPlatformIds[i];
      const plat = this.platforms[platId];
      if (plat) plat.occupiedBy = i;
      const rig = createFrogModel(i % 2);
      const pos = new THREE.Vector3(
        plat ? plat.x : POND_CENTER.x + i * 3,
        plat ? plat.baseY : -0.23,
        plat ? plat.z : POND_CENTER.z
      );
      rig.group.position.copy(pos);
      this.scene.add(rig.group);

      this.frogs.push({
        id: i,
        isLand: false,
        alive: true,
        respawnTimer: 0,
        homeX: pos.x,
        homeZ: pos.z,
        rig,
        pos: pos.clone(),
        yaw: i === 0 ? 0.55 : rng() * Math.PI * 2,
        state: 'idle',
        timer: 1.5 + rng() * 2.5,
        platformId: platId,
        hopFrom: pos.clone(),
        hopTo: pos.clone(),
        hopDuration: 0.62,
        targetPlatformId: platId,
        aimYaw: 0,
        hitDone: false,
        scanYawOffset: 0,
      });
    }

    // 6 Land Frogs roaming grassy pond banks, trails & clearings (Snake prey!)
    const landSpots: Array<[number, number]> = [
      [8.5, 4.5],
      [6.5, -14.0],
      [-2.5, 13.5],
      [24.0, -14.0],
      [-29.0, 11.0],
      [12.0, -34.0],
    ];
    landSpots.forEach(([lx, lz], idx) => {
      const rig = createFrogModel(3);
      const pos = new THREE.Vector3(lx, Math.max(-0.2, groundHeightAt(lx, lz)), lz);
      rig.group.position.copy(pos);
      this.scene.add(rig.group);
      this.frogs.push({
        id: 4 + idx,
        isLand: true,
        alive: true,
        respawnTimer: 0,
        homeX: lx,
        homeZ: lz,
        rig,
        pos: pos.clone(),
        yaw: rng() * Math.PI * 2,
        state: 'idle',
        timer: 1.2 + rng() * 2.0,
        platformId: -1,
        hopFrom: pos.clone(),
        hopTo: pos.clone(),
        hopDuration: 0.55,
        targetPlatformId: -1,
        aimYaw: 0,
        hitDone: false,
        scanYawOffset: 0,
      });
    });

    // 4 Wild Forest Snakes patrolling dry clearings & hunting frogs
    const snakeSpots: Array<[number, number]> = [
      [19.5, -8.5],
      [-26.5, -6.5],
      [16.0, -38.0],
      [-30.0, 22.0],
    ];
    snakeSpots.forEach(([sx, sz], idx) => {
      const rig = createSnakeModel(true);
      const sy = Math.max(-0.2, groundHeightAt(sx, sz));
      const pos = new THREE.Vector3(sx, sy, sz);
      const yaw = rng() * Math.PI * 2;
      const spine: THREE.Vector3[] = [];
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      for (let k = 0; k < 34; k++) {
        const px = sx - fx * k * 0.16;
        const pz = sz - fz * k * 0.16;
        spine.push(new THREE.Vector3(px, Math.max(-0.2, groundHeightAt(px, pz)), pz));
      }
      this.scene.add(rig.group);
      this.wildSnakes.push({
        id: idx,
        rig,
        spine,
        pos,
        vel: new THREE.Vector3(),
        yaw,
        state: 'patrol',
        timer: 1.5 + rng() * 2.5,
        targetPos: new THREE.Vector3(sx + Math.cos(idx) * 8, sy, sz + Math.sin(idx) * 8),
        hitDone: false,
      });
    });

    // 38 Ambient AI Butterflies (ample fluttering prey for Pond Frog!)
    const aiRng = mulberry32(2026);
    for (let i = 0; i < 38; i++) {
      const tex = this.textures.aiWingMaps[i % this.textures.aiWingMaps.length];
      const rig = createAiButterflyModel(tex);
      let x = 0;
      let z = 0;
      if (i < 12) {
        // Near pond edge & clearing so frog sees plenty of butterflies right away
        const a = (i / 12) * Math.PI * 2 + aiRng() * 0.3;
        const r = 10 + aiRng() * 11;
        x = POND_CENTER.x + Math.cos(a) * r;
        z = POND_CENTER.z + Math.sin(a) * r;
      } else {
        const ang = (i / 38) * Math.PI * 2 + aiRng() * 0.4;
        const rad = 8 + aiRng() * 44;
        x = Math.cos(ang) * rad;
        z = Math.sin(ang) * rad;
      }
      const y = Math.max(0.2, groundHeightAt(x, z)) + 1.2 + aiRng() * 2.2;
      rig.group.position.set(x, y, z);
      this.scene.add(rig.group);
      this.ais.push({
        rig,
        x,
        y,
        z,
        yaw: aiRng() * Math.PI * 2,
        phase: aiRng() * Math.PI * 2,
        targetYaw: aiRng() * Math.PI * 2,
        speed: 2.3 + aiRng() * 1.7,
        alive: true,
        respawnTimer: 0,
      });
    }
  }

  private buildVolumetricSunbeams(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, 'rgba(255, 244, 195, 0.22)');
    grad.addColorStop(0.55, 'rgba(255, 234, 170, 0.09)');
    grad.addColorStop(1, 'rgba(255, 230, 150, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 128);

    ctx.globalCompositeOperation = 'destination-in';
    const hGrad = ctx.createLinearGradient(0, 0, 64, 0);
    hGrad.addColorStop(0, 'rgba(255,255,255,0)');
    hGrad.addColorStop(0.35, 'rgba(255,255,255,1)');
    hGrad.addColorStop(0.65, 'rgba(255,255,255,1)');
    hGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, 0, 64, 128);

    const beamTex = new THREE.CanvasTexture(canvas);
    beamTex.colorSpace = THREE.SRGBColorSpace;

    const beamGeo = new THREE.PlaneGeometry(4.2, 24);
    this.geometries.push(beamGeo);

    const beamSpecs: Array<[number, number, number, number]> = [
      [-6, 12, 6, 0.45],
      [-10, 13, -4, 0.42],
      [6, 12.5, -14, 0.48],
      [-2, 13, -24, 0.4],
      [14, 12, -2, 0.44],
    ];

    for (const [bx, by, bz, rotZ] of beamSpecs) {
      const mat = new THREE.MeshBasicMaterial({
        map: beamTex,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
        blending: THREE.NormalBlending,
        side: THREE.DoubleSide,
      });
      this.materials.push(mat);
      const beam = new THREE.Mesh(beamGeo, mat);
      beam.position.set(bx, by, bz);
      beam.rotation.z = -rotZ;
      beam.rotation.y = 0.32;
      this.scene.add(beam);
      this.sunShafts.push({ mesh: beam, baseOpacity: 0.1 });
    }
  }

  private buildParticles(): void {
    const pGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    this.geometries.push(pGeo);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.materials.push(pMat);
    const POOL = 180;
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, POOL);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < POOL; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        color: new THREE.Color(0xffd76b),
        size: 1,
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, this.particles[i].color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);

    const count = 180;
    const rng = mulberry32(6044);
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const r = 4 + rng() * 58;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = Math.max(0.2, groundHeightAt(x, z)) + 0.8 + rng() * 5.2;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      this.dustHome.push({
        x,
        y,
        z,
        phase: rng() * Math.PI * 2,
        speed: 0.4 + rng() * 0.9,
      });
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometries.push(dGeo);
    const dMat = new THREE.PointsMaterial({
      color: 0xffe99a,
      size: 0.18,
      transparent: true,
      opacity: 0.55,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    this.materials.push(dMat);
    this.dustPoints = new THREE.Points(dGeo, dMat);
    this.scene.add(this.dustPoints);
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    hexColor: number,
    life = 0.7,
    size = 1.0
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = life;
    p.maxLife = life;
    p.color.setHex(hexColor);
    p.size = size;
  }

  public setTimePreset(preset: TimePreset): void {
    this.applyTimePreset(preset);
    this.pushSnapshot(true);
  }

  private applyTimePreset(preset: TimePreset): void {
    this.timePreset = preset;
    const dustMat = this.dustPoints.material as THREE.PointsMaterial;

    if (preset === 'morning') {
      this.scene.background = new THREE.Color(0x95cbe6);
      this.renderer.setClearColor(0x95cbe6, 1);
      (this.scene.fog as THREE.FogExp2).color.setHex(0xb6d8ba);
      (this.scene.fog as THREE.FogExp2).density = 0.0145;
      this.sunLight.color.setHex(0xfff0c9);
      this.sunLight.intensity = 1.45;
      this.hemiLight.color.setHex(0xaad9f5);
      this.hemiLight.groundColor.setHex(0x3b5f35);
      this.hemiLight.intensity = 0.85;
      this.fillLight.intensity = 0.4;
      this.pondGlow.intensity = 0.0;
      if (this.heroRig.auraLight) this.heroRig.auraLight.intensity = 0.35;
      this.sunShafts.forEach((s) => (s.baseOpacity = 0.1));
      dustMat.color.setHex(0xffe99a);
      dustMat.size = 0.18;
      dustMat.opacity = 0.55;
    } else if (preset === 'golden') {
      this.scene.background = new THREE.Color(0xe6ac7c);
      this.renderer.setClearColor(0xe6ac7c, 1);
      (this.scene.fog as THREE.FogExp2).color.setHex(0xd99e6c);
      (this.scene.fog as THREE.FogExp2).density = 0.0155;
      this.sunLight.color.setHex(0xffb85c);
      this.sunLight.intensity = 1.65;
      this.hemiLight.color.setHex(0xffd09c);
      this.hemiLight.groundColor.setHex(0x4f3d28);
      this.hemiLight.intensity = 0.78;
      this.fillLight.intensity = 0.32;
      this.pondGlow.intensity = 0.2;
      if (this.heroRig.auraLight) this.heroRig.auraLight.intensity = 0.55;
      this.sunShafts.forEach((s) => (s.baseOpacity = 0.13));
      dustMat.color.setHex(0xffcc66);
      dustMat.size = 0.21;
      dustMat.opacity = 0.65;
    } else {
      this.scene.background = new THREE.Color(0x16243b);
      this.renderer.setClearColor(0x16243b, 1);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x192c38);
      (this.scene.fog as THREE.FogExp2).density = 0.0185;
      this.sunLight.color.setHex(0x88b2ff);
      this.sunLight.intensity = 0.75;
      this.hemiLight.color.setHex(0x49689a);
      this.hemiLight.groundColor.setHex(0x13241d);
      this.hemiLight.intensity = 0.68;
      this.fillLight.intensity = 0.24;
      this.pondGlow.intensity = 1.8;
      if (this.heroRig.auraLight) this.heroRig.auraLight.intensity = 1.4;
      this.sunShafts.forEach((s) => (s.baseOpacity = 0.04));
      dustMat.color.setHex(0xc8ff8c);
      dustMat.size = 0.32;
      dustMat.opacity = 0.85;
    }
  }

  public setMuted(mute: boolean): void {
    this.audio.setMuted(mute);
  }

  public isMuted(): boolean {
    return this.audio.isMuted();
  }

  public toggleMouseAim(): void {
    if (this.pointerLocked && document.exitPointerLock) {
      document.exitPointerLock();
    }
    this.mouseAimActive = !this.mouseAimActive;
    this.hasLastPointer = false;
    this.pushSnapshot(true);
  }

  public releasePointerForMenu(): void {
    if (this.pointerLocked && document.exitPointerLock) {
      document.exitPointerLock();
    }
    this.mouseAimActive = false;
    this.isPointerDown = false;
    this.hasLastPointer = false;
    this.keys.clear();
    this.pushSnapshot(true);
  }

  public cycleAnimalForm(): void {
    if (this.mode === 'down') return;
    const order: AnimalForm[] = ['butterfly', 'snake', 'frog'];
    const next = order[(order.indexOf(this.animal) + 1) % order.length];
    this.setAnimalForm(next);
  }

  public setAnimalForm(nextForm: AnimalForm): void {
    this.audio.unlock();
    if (this.animal === nextForm) return;
    this.animal = nextForm;
    this.activePerch = null;
    this.climbingTree = null;
    this.autoLeapTimer = 0;
    this.frogTongueTimer = 0;
    this.snakeBiteTimer = 0;
    this.inWater = false;
    this.waterBreath = 1.0;
    this.focusedPlatform = null;
    this.leapTargetRing.visible = false;
    this.playerFrogRig.tongue.visible = false;

    if (nextForm === 'snake') {
      // Ensure snake spawns on dry land if morphed over the pond
      this.pushOutOfWater(this.playerPos, this.playerVel, false, 120);
      const dryY = Math.max(-0.28, groundHeightAt(this.playerPos.x, this.playerPos.z));
      this.mode = 'slither';
      this.playerPos.y = dryY;
      this.playerVel.y = 0;
      this.initSnakeSpine();
      this.audio.playSnakeHiss();
    } else if (nextForm === 'butterfly') {
      const floorY = Math.max(-0.32, groundHeightAt(this.playerPos.x, this.playerPos.z));
      this.mode = 'fly';
      this.playerPos.y = Math.max(this.playerPos.y, floorY + 2.2);
      this.playerVel.y = Math.max(this.playerVel.y, 1.5);
    } else {
      const surf = this.getFrogSurfaceAt(this.playerPos.x, this.playerPos.z);
      this.mode = 'hop';
      this.playerPos.y = surf.y;
      this.playerVel.y = 0;
    }

    this.audio.playMorph();
    const burstCols =
      nextForm === 'snake'
        ? [0x3bd16f, 0xffe066, 0x8effa8]
        : nextForm === 'frog'
          ? [0x63cc58, 0xffd56b, 0x82e6d9]
          : [0xff6fa8, 0xffd76b, 0xfff5d6];

    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      this.spawnParticle(
        this.playerPos.x + Math.cos(a) * 0.4,
        this.playerPos.y + 0.6,
        this.playerPos.z + Math.sin(a) * 0.4,
        Math.cos(a) * (2.5 + Math.random() * 2.5),
        1.2 + Math.random() * 3.0,
        Math.sin(a) * (2.5 + Math.random() * 2.5),
        burstCols[i % burstCols.length],
        0.75,
        1.45
      );
    }
    this.pushSnapshot(true);
  }

  private initSnakeSpine(): void {
    this.snakeSpine = [];
    const fwdX = -Math.sin(this.playerYaw);
    const fwdZ = -Math.cos(this.playerYaw);
    for (let i = 0; i < 36; i++) {
      const px = this.playerPos.x - fwdX * (i * 0.16);
      const pz = this.playerPos.z - fwdZ * (i * 0.16);
      const py = Math.max(-0.28, groundHeightAt(px, pz));
      this.snakeSpine.push(new THREE.Vector3(px, py, pz));
    }
  }

  private pushOutOfWater(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    _notifyPlayer: boolean,
    maxSteps = 14
  ): void {
    if (groundHeightAt(pos.x, pos.z) >= -0.3) return;
    let dx = pos.x - POND_CENTER.x;
    let dz = pos.z - POND_CENTER.z;
    let len = Math.hypot(dx, dz);
    if (len < 0.001) {
      dx = 1;
      dz = 0;
      len = 1;
    }
    const nx = dx / len;
    const nz = dz / len;
    for (let step = 0; step < maxSteps; step++) {
      pos.x += nx * 0.14;
      pos.z += nz * 0.14;
      if (groundHeightAt(pos.x, pos.z) >= -0.28) break;
    }
    const vDot = vel.x * nx + vel.z * nz;
    if (vDot < 0) {
      vel.x -= vDot * nx;
      vel.z -= vDot * nz;
    }
  }

  private resolveTreeCollision(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    radius: number,
    allowCanopyTop: boolean
  ): void {
    for (let i = 0; i < this.treeColliders.length; i++) {
      const t = this.treeColliders[i];
      const dx = pos.x - t.x;
      const dz = pos.z - t.z;
      const maxR = t.crownR + radius + 0.5;
      const d2 = dx * dx + dz * dz;
      if (d2 > maxR * maxR) continue;

      if (pos.y >= t.baseY - 0.5 && pos.y < t.crownBottomY) {
        const minR = t.trunkR + radius;
        if (d2 < minR * minR) {
          const d = Math.sqrt(d2) || 0.001;
          const nx = dx / d;
          const nz = dz / d;
          pos.x = t.x + nx * minR;
          pos.z = t.z + nz * minR;
          const vn = vel.x * nx + vel.z * nz;
          if (vn < 0) {
            vel.x -= vn * nx;
            vel.z -= vn * nz;
          }
        }
      } else if (pos.y >= t.crownBottomY && pos.y <= t.crownTopY) {
        const minR = t.crownR + radius;
        if (d2 < minR * minR) {
          if (allowCanopyTop && pos.y > t.crownTopY - 0.65 && vel.y <= 0.8) {
            pos.y = t.crownTopY;
            vel.y = Math.max(0, vel.y);
          } else {
            const d = Math.sqrt(d2) || 0.001;
            const nx = dx / d;
            const nz = dz / d;
            pos.x = t.x + nx * minR;
            pos.z = t.z + nz * minR;
            const vn = vel.x * nx + vel.z * nz;
            if (vn < 0) {
              vel.x -= vn * nx;
              vel.z -= vn * nz;
            }
          }
        }
      }
    }
  }

  private getFrogSurfaceAt(
    x: number,
    z: number
  ): { y: number; onPlatform: PondPlatform | null; terrainY: number } {
    const terrainY = groundHeightAt(x, z);
    for (let i = 0; i < this.platforms.length; i++) {
      const p = this.platforms[i];
      const rad = p.kind === 'stone' ? 1.6 : 1.08;
      if ((x - p.x) ** 2 + (z - p.z) ** 2 <= rad * rad) {
        return { y: p.baseY - p.dip, onPlatform: p, terrainY };
      }
    }
    return { y: terrainY, onPlatform: null, terrainY };
  }

  private triggerSnakeBite(): void {
    this.audio.unlock();
    if (this.mode === 'down' || this.dashCooldown > 0 || this.energy < 0.08) return;
    if (this.climbingTree) {
      this.climbingTree = null;
    }
    this.snakeClimbCooldown = 0.55;
    this.snakeBiteTimer = 0.28;
    this.snakeBiteHitIds.clear();
    this.dashTimer = 0.16;
    this.dashCooldown = 0.55;
    this.energy = Math.max(0, this.energy - 0.1);

    const fwdX = -Math.sin(this.playerYaw);
    const fwdZ = -Math.cos(this.playerYaw);
    this.playerVel.set(fwdX * 11.2, Math.max(this.playerVel.y, 1.2), fwdZ * 11.2);
    this.audio.playSnakeHiss();

    for (let i = 0; i < 8; i++) {
      this.spawnParticle(
        this.playerPos.x + fwdX * 0.5,
        this.playerPos.y + 0.25,
        this.playerPos.z + fwdZ * 0.5,
        fwdX * 2.5 + (Math.random() - 0.5) * 2.0,
        0.6 + Math.random() * 1.2,
        fwdZ * 2.5 + (Math.random() - 0.5) * 2.0,
        i % 2 === 0 ? 0xffe066 : 0x52d67a,
        0.42,
        1.05
      );
    }
  }

  private triggerFrogTongueAttack(): void {
    this.audio.unlock();
    if (this.mode === 'down' || this.dashCooldown > 0 || this.energy < 0.08) return;
    this.frogTongueTimer = 0.34;
    this.frogTongueHitIds.clear();
    this.dashCooldown = 0.52;
    this.energy = Math.max(0, this.energy - 0.09);
    this.audio.playFrogStrike();
  }

  public triggerFlutterBoost(): void {
    this.audio.unlock();
    if (this.mode === 'down') return;

    if (this.animal === 'snake') {
      if (this.climbingTree) {
        const dx = this.playerPos.x - this.climbingTree.x;
        const dz = this.playerPos.z - this.climbingTree.z;
        const d = Math.hypot(dx, dz) || 1;
        this.climbingTree = null;
        this.snakeClimbCooldown = 0.55;
        this.playerVel.set((dx / d) * 6.5, 6.2, (dz / d) * 6.5);
        this.audio.playSnakeHiss();
        return;
      }
      const floorY = Math.max(-0.28, groundHeightAt(this.playerPos.x, this.playerPos.z));
      if (this.playerPos.y <= floorY + 0.35) {
        const fwdX = -Math.sin(this.playerYaw);
        const fwdZ = -Math.cos(this.playerYaw);
        this.playerVel.y = 6.0;
        this.playerVel.x += fwdX * 4.5;
        this.playerVel.z += fwdZ * 4.5;
        this.audio.playSnakeHiss();
      }
      return;
    }

    if (this.animal === 'frog') {
      if (this.energy <= 0.06) return;
      // Focused precision leap right onto the stone or lily pad under the crosshair!
      if (this.focusedPlatform) {
        const plat = this.focusedPlatform;
        const dx = plat.x - this.playerPos.x;
        const dz = plat.z - this.playerPos.z;
        const horizD = Math.hypot(dx, dz);
        const T = THREE.MathUtils.clamp(horizD / 10.2, 0.42, 0.92);
        const vy = (plat.baseY + 0.06 - this.playerPos.y + 0.5 * 22.0 * T * T) / T;
        this.playerVel.set(dx / T, vy, dz / T);
        this.playerYaw = Math.atan2(-dx, -dz);
        this.autoLeapTimer = T;
        this.energy = Math.max(0, this.energy - 0.12);
        this.audio.playFlutter();
        return;
      }

      const surf = this.getFrogSurfaceAt(this.playerPos.x, this.playerPos.z);
      const canJump = this.inWater || this.playerPos.y <= surf.y + 0.45;
      if (canJump) {
        const fwdX = -Math.sin(this.playerYaw);
        const fwdZ = -Math.cos(this.playerYaw);
        this.playerVel.y = 9.4;
        this.playerVel.x = fwdX * 8.6;
        this.playerVel.z = fwdZ * 8.6;
        this.energy = Math.max(0, this.energy - 0.12);
        this.audio.playFlutter();
      }
      return;
    }

    if (this.mode === 'perch') this.takeOff();
    if (this.energy > 0.08) {
      this.flutterBurstTimer = 0.28;
      this.playerVel.y = Math.max(this.playerVel.y, 4.2);
      const fwdX = -Math.sin(this.playerYaw);
      const fwdZ = -Math.cos(this.playerYaw);
      this.playerVel.x += fwdX * 2.4;
      this.playerVel.z += fwdZ * 2.4;
      this.energy = Math.max(0, this.energy - 0.11);
      this.audio.playFlutter();
      for (let i = 0; i < 8; i++) {
        this.spawnParticle(
          this.playerPos.x + (Math.random() - 0.5) * 0.8,
          this.playerPos.y - 0.1,
          this.playerPos.z + (Math.random() - 0.5) * 0.8,
          (Math.random() - 0.5) * 2.5,
          -0.6 - Math.random() * 1.4,
          (Math.random() - 0.5) * 2.5,
          i % 2 === 0 ? 0xffd76b : 0xff8ab8,
          0.65,
          1.2
        );
      }
    }
  }

  public triggerDash(): void {
    this.audio.unlock();
    if (this.mode === 'down') return;

    if (this.animal === 'frog') {
      this.triggerFrogTongueAttack();
      return;
    }

    if (this.animal === 'snake') {
      this.triggerSnakeBite();
      return;
    }

    if (this.dashCooldown > 0 || this.energy < 0.18) return;
    if (this.mode === 'perch') this.takeOff();
    this.dashTimer = 0.34;
    this.dashCooldown = 1.6;
    this.energy = Math.max(0, this.energy - 0.22);

    const cosP = Math.cos(this.playerAimPitch);
    const fwdX = -Math.sin(this.playerYaw) * cosP;
    const fwdY = Math.sin(this.playerAimPitch);
    const fwdZ = -Math.cos(this.playerYaw) * cosP;

    this.playerVel.set(fwdX * 14.5, fwdY * 11.5, fwdZ * 14.5);
    this.audio.playFlutter();
    for (let i = 0; i < 14; i++) {
      this.spawnParticle(
        this.playerPos.x,
        this.playerPos.y,
        this.playerPos.z,
        -fwdX * 3 + (Math.random() - 0.5) * 3.5,
        (Math.random() - 0.5) * 2.5,
        -fwdZ * 3 + (Math.random() - 0.5) * 3.5,
        i % 3 === 0 ? 0xfff5c0 : 0xff9ec2,
        0.75,
        1.4
      );
    }
  }

  public togglePerch(): void {
    this.audio.unlock();
    if (this.mode === 'down') return;
    if (this.animal !== 'butterfly') {
      this.wingHealth = Math.min(1, this.wingHealth + 0.15);
      this.energy = Math.min(1, this.energy + 0.25);
      this.showToast(
        this.animal === 'snake' ? 'Coiled & energized' : 'Croak! Vitality restored'
      );
      if (this.animal === 'snake') this.audio.playSnakeHiss();
      else this.audio.playFrogStrike();
      return;
    }
    if (this.mode === 'perch') {
      this.takeOff();
      return;
    }
    const spot = this.findNearestPerch(4.5);
    if (spot) {
      this.mode = 'perch';
      this.activePerch = spot;
      this.playerPos.set(spot.x, spot.y + 0.15, spot.z);
      this.playerVel.set(0, 0, 0);
      this.playerBank = 0;
      this.playerPitchVis = 0;
      this.showToast('Resting on perch · Energy & Wing restored');
    }
  }

  private takeOff(): void {
    this.mode = 'fly';
    this.activePerch = null;
    this.playerVel.y = 2.6;
    const fwdX = -Math.sin(this.playerYaw);
    const fwdZ = -Math.cos(this.playerYaw);
    this.playerVel.x = fwdX * 4.5;
    this.playerVel.z = fwdZ * 4.5;
    this.audio.playFlutter();
  }

  public resetPlayerState(): void {
    this.clearings = INITIAL_CLEARINGS.map((c) => ({ ...c, discovered: false }));
    this.nectarCount = 0;
    this.snakeScore = 0;
    this.frogScore = 0;
    this.rings.forEach((r) => {
      r.collected = false;
      r.mesh.visible = true;
    });
    this.frogs.forEach((f) => {
      f.alive = true;
      f.respawnTimer = 0;
      f.state = 'idle';
      f.rig.group.visible = true;
    });
    this.ais.forEach((b) => {
      b.alive = true;
      b.respawnTimer = 0;
      b.rig.group.visible = true;
    });

    this.animal = 'butterfly';
    this.snakeRig.group.visible = false;
    this.playerFrogRig.group.visible = false;
    this.playerFrogRig.tongue.visible = false;
    this.leapTargetRing.visible = false;
    this.focusedPlatform = null;
    this.climbingTree = null;
    this.autoLeapTimer = 0;
    this.frogTongueTimer = 0;
    this.snakeBiteTimer = 0;
    this.waterBreath = 1.0;
    this.inWater = false;
    this.heroRig.group.visible = true;

    this.playerPos.set(START_POS.x, groundHeightAt(START_POS.x, START_POS.z) + 2.4, START_POS.z);
    this.playerYaw = START_YAW;
    this.playerAimPitch = -0.04;
    this.playerVel.set(-Math.sin(START_YAW) * 4.8, 0, -Math.cos(START_YAW) * 4.8);
    this.playerBank = 0;
    this.playerPitchVis = 0;
    this.mode = 'fly';
    this.activePerch = null;
    this.energy = 0.92;
    this.wingHealth = 1.0;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.invulnTimer = 0;
    this.downGraceTimer = 0;
    this.toastMessage = null;
    this.initSnakeSpine();

    const fwdX = -Math.sin(this.playerYaw);
    const fwdZ = -Math.cos(this.playerYaw);
    const rightX = Math.cos(this.playerYaw);
    const rightZ = -Math.sin(this.playerYaw);
    this.camPos.set(
      this.playerPos.x - fwdX * 5.2 - rightX * 0.85,
      this.playerPos.y + 1.55,
      this.playerPos.z - fwdZ * 5.2 - rightZ * 0.85
    );
    this.camLook.set(
      this.playerPos.x + fwdX * 7.5 - rightX * 0.65,
      this.playerPos.y + 0.1,
      this.playerPos.z + fwdZ * 7.5 - rightZ * 0.65
    );
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.pushSnapshot(true);
  }

  private findNearestPerch(maxDist: number): PerchSpot | null {
    let best: PerchSpot | null = null;
    let bestD2 = maxDist * maxDist;
    for (let i = 0; i < this.perches.length; i++) {
      const p = this.perches[i];
      const dx = p.x - this.playerPos.x;
      const dy = p.y - this.playerPos.y;
      const dz = p.z - this.playerPos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = p;
      }
    }
    return best;
  }

  private showToast(msg: string): void {
    this.toastMessage = msg;
    this.toastTimer = 3.0;
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResizeBound);
    window.addEventListener('keydown', this.handleKeyDownBound);
    window.addEventListener('keyup', this.handleKeyUpBound);
    window.addEventListener('blur', this.handleBlurBound);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDownBound);
    window.addEventListener('pointermove', this.handlePointerMoveBound);
    window.addEventListener('pointerup', this.handlePointerUpBound);
    document.addEventListener('pointerlockchange', this.handlePointerLockChangeBound);
    dom.addEventListener('webglcontextlost', this.handleContextLostBound);
    dom.addEventListener('webglcontextrestored', this.handleContextRestoredBound);
  }

  private onKeyDown(e: KeyboardEvent): void {
    this.audio.unlock();
    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }
    if (!e.repeat) {
      if (e.code === 'Space') this.triggerFlutterBoost();
      if (e.code === 'KeyQ') this.cycleAnimalForm();
      if (e.code === 'KeyC') this.triggerDash();
      if (e.code === 'KeyE') this.togglePerch();
      if (e.code === 'KeyM') this.toggleMouseAim();
      if (e.code === 'Escape' && this.mouseAimActive && !this.pointerLocked) {
        this.mouseAimActive = false;
        this.hasLastPointer = false;
        this.pushSnapshot(true);
      }
      if (e.code === 'KeyR' && this.mode === 'down' && this.downGraceTimer <= 0) {
        this.resetPlayerState();
      }
    }
    this.keys.add(e.code);
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private onPointerDown(e: PointerEvent): void {
    this.audio.unlock();
    if (e.button === 2) {
      e.preventDefault();
      this.releasePointerForMenu();
      this.onRequestMorph?.();
      return;
    }
    if (e.button !== 0) return;
    this.isPointerDown = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.hasLastPointer = true;
    this.mouseAimActive = true;

    const dom = this.renderer.domElement;
    if (!this.pointerLocked && dom.requestPointerLock) {
      try {
        const res = dom.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // Iframe sandbox may deny Pointer Lock; fallback mouse-aim stays active seamlessly
          });
        }
      } catch {
        // Fallback mouse-aim handles steering smoothly
      }
    }

    if (this.mode !== 'down') {
      if (this.animal === 'snake') {
        this.triggerSnakeBite();
      } else if (this.animal === 'frog') {
        this.triggerFrogTongueAttack();
      }
    }
    this.pushSnapshot(true);
  }

  private onPointerMove(e: PointerEvent): void {
    if (!this.pointerLocked && !this.mouseAimActive && !this.isPointerDown) {
      return;
    }

    let dx = 0;
    let dy = 0;
    if (this.pointerLocked) {
      dx = e.movementX || 0;
      dy = e.movementY || 0;
    } else if (this.hasLastPointer) {
      dx = e.clientX - this.lastPointerX;
      dy = e.clientY - this.lastPointerY;
    }
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.hasLastPointer = true;

    // Guard against huge browser jumps on pointer re-entry
    if (Math.abs(dx) > 120 || Math.abs(dy) > 120) return;

    const sens = this.pointerLocked ? 0.0026 : 0.0038;
    this.playerYaw -= dx * sens;
    this.playerAimPitch = THREE.MathUtils.clamp(
      this.playerAimPitch - dy * sens,
      -0.82,
      0.82
    );
  }

  private onResize(): void {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
  }

  private startLoop(): void {
    const afterDraw = (cb: () => void) => {
      if (this.contextLost || this.destroyed) return;
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (gl.isContextLost()) {
        this.contextLost = true;
        return;
      }
      const sync = typeof gl.fenceSync === 'function'
        ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
        : null;
      gl.flush();
      if (!sync) {
        this.frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (this.destroyed || this.contextLost) return;
        if (gl.isContextLost()) {
          this.contextLost = true;
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (this.destroyed || this.contextLost) return;
      try {
        const gl = this.renderer.getContext();
        if (gl.isContextLost()) {
          this.contextLost = true;
          return;
        }
        const now = performance.now();
        const dt = Math.min((now - this.lastTime) / 1000, 0.05);
        this.lastTime = now;

        this.update(dt > 0 ? dt : 1 / 60);
        this.renderer.render(this.scene, this.camera);
      } catch (err) {
        console.warn('Frame recovery:', err);
      }

      if (this.destroyed || this.contextLost) return;
      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.renderer.render(this.scene, this.camera);
      afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private update(dt: number): void {
    this.simTime += dt;
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastMessage = null;
    }

    this.updatePlayer(dt);
    this.updateFrogs(dt);
    this.updateWildSnakes(dt);
    this.updateAiButterflies(dt);
    this.updateRingsAndClearings(dt);
    this.updateEnvironmentAnim(dt);
    this.updateParticles(dt);
    this.updateCamera(dt);

    if (this.simTime - this.lastHudPush > 0.075) {
      this.pushSnapshot(false);
    }
  }

  private updatePlayer(dt: number): void {
    if (
      !Number.isFinite(this.playerPos.x) ||
      !Number.isFinite(this.playerPos.y) ||
      !Number.isFinite(this.playerPos.z) ||
      !Number.isFinite(this.playerVel.x) ||
      !Number.isFinite(this.playerVel.y) ||
      !Number.isFinite(this.playerVel.z)
    ) {
      this.playerPos.set(START_POS.x, groundHeightAt(START_POS.x, START_POS.z) + 2.4, START_POS.z);
      this.playerVel.set(0, 0, 0);
      this.climbingTree = null;
      this.autoLeapTimer = 0;
    }

    if (this.downGraceTimer > 0) this.downGraceTimer = Math.max(0, this.downGraceTimer - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.dashTimer > 0) this.dashTimer = Math.max(0, this.dashTimer - dt);
    if (this.flutterBurstTimer > 0) this.flutterBurstTimer = Math.max(0, this.flutterBurstTimer - dt);
    if (this.frogTongueTimer > 0) this.frogTongueTimer = Math.max(0, this.frogTongueTimer - dt);
    if (this.snakeBiteTimer > 0) this.snakeBiteTimer = Math.max(0, this.snakeBiteTimer - dt);
    if (this.snakeClimbCooldown > 0) this.snakeClimbCooldown = Math.max(0, this.snakeClimbCooldown - dt);
    if (this.autoLeapTimer > 0) this.autoLeapTimer = Math.max(0, this.autoLeapTimer - dt);
    if (this.waterWarnCooldown > 0) this.waterWarnCooldown = Math.max(0, this.waterWarnCooldown - dt);

    const blinkVisible = this.invulnTimer <= 0 || Math.floor(this.simTime * 16) % 2 === 0;
    this.heroRig.group.visible = this.animal === 'butterfly' && blinkVisible;
    this.snakeRig.group.visible = this.animal === 'snake' && blinkVisible;
    this.playerFrogRig.group.visible = this.animal === 'frog' && blinkVisible;

    if (this.mode === 'down') {
      const downVis = Math.floor(this.simTime * 10) % 2 === 0;
      this.heroRig.group.visible = this.animal === 'butterfly' && downVis;
      this.snakeRig.group.visible = this.animal === 'snake' && downVis;
      this.playerFrogRig.group.visible = this.animal === 'frog' && downVis;
      if (this.animal === 'butterfly') this.heroRig.group.position.copy(this.playerPos);
      if (this.animal === 'frog') this.playerFrogRig.group.position.copy(this.playerPos);
      return;
    }

    const fwdInput =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const strafeInput =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const climbKey =
      (this.keys.has('Space') ? 1 : 0) -
      (this.keys.has('ControlLeft') || this.keys.has('ControlRight') ? 1 : 0);
    const gliding = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    if (this.animal === 'snake') {
      this.updateSnakePlayer(dt, fwdInput, strafeInput, gliding);
      return;
    }
    if (this.animal === 'frog') {
      this.updateFrogPlayer(dt, fwdInput, strafeInput, gliding);
      return;
    }

    if (this.mode === 'perch') {
      this.energy = Math.min(1, this.energy + dt * 0.28);
      this.wingHealth = Math.min(1, this.wingHealth + dt * 0.14);
      this.flapPhase += dt * 0.85;
      if (Math.abs(fwdInput) > 0.1 || Math.abs(strafeInput) > 0.1) {
        this.takeOff();
      } else if (this.activePerch) {
        this.playerPos.set(
          this.activePerch.x,
          this.activePerch.y + 0.15 + Math.sin(this.simTime * 2) * 0.03,
          this.activePerch.z
        );
      }
    } else {
      this.mode = gliding ? 'glide' : 'fly';

      // If mouse-aim isn't active, A/D also gently steer yaw for keyboard-only play
      if (!this.mouseAimActive && !this.pointerLocked) {
        this.playerYaw -= strafeInput * 1.65 * dt;
      }

      // Shooter-style 3D forward vector along yaw & vertical aim pitch
      const cosP = Math.cos(this.playerAimPitch);
      const fwdX = -Math.sin(this.playerYaw) * cosP;
      const fwdY = Math.sin(this.playerAimPitch);
      const fwdZ = -Math.cos(this.playerYaw) * cosP;

      const rightX = Math.cos(this.playerYaw);
      const rightZ = -Math.sin(this.playerYaw);

      const hasThrust = fwdInput !== 0 || strafeInput !== 0 || climbKey !== 0;
      const thrustMag =
        fwdInput > 0
          ? gliding
            ? 28.0
            : 18.0
          : fwdInput < 0
            ? gliding
              ? -14.0
              : -9.5
            : gliding
              ? 9.0
              : 5.4;
      const maxSpeed =
        this.dashTimer > 0 ? 18.0 : gliding ? 16.5 : fwdInput > 0 ? 10.6 : 5.6;

      if (this.dashTimer <= 0) {
        const strafeMag = gliding ? 16.5 : 11.0;
        this.playerVel.x += (fwdX * thrustMag + rightX * strafeInput * strafeMag) * dt;
        this.playerVel.z += (fwdZ * thrustMag + rightZ * strafeInput * strafeMag) * dt;

        // Vertical 3D flight: follows mouse pitch when flying forward + Space/Q climb/dive
        const pitchClimb = fwdInput > 0 ? fwdY * (gliding ? 22.0 : 16.5) : fwdY * 4.5;
        this.playerVel.y += (pitchClimb + climbKey * (gliding ? 13.0 : 9.5)) * dt;

        // Gentle hover stabilization when no vertical input & pitch is near level
        if (!hasThrust && Math.abs(this.playerAimPitch) < 0.14) {
          const floorY = groundHeightAt(this.playerPos.x, this.playerPos.z);
          const cruiseY = Math.max(-0.05, floorY) + 2.35;
          this.playerVel.y += (cruiseY - this.playerPos.y) * 2.4 * dt;
        }

        const dragH = Math.exp(-2.15 * dt);
        const dragV = Math.exp(-3.0 * dt);
        this.playerVel.x *= dragH;
        this.playerVel.z *= dragH;
        this.playerVel.y *= dragV;
      }

      const speed3d = this.playerVel.length();
      if (speed3d > maxSpeed && speed3d > 0.0001) {
        this.playerVel.multiplyScalar(maxSpeed / speed3d);
      }

      this.playerPos.addScaledVector(this.playerVel, dt);
      this.resolveTreeCollision(this.playerPos, this.playerVel, 0.58, true);

      // Forest perimeter boundary
      const dist = Math.hypot(this.playerPos.x, this.playerPos.z);
      if (dist > 82 && dist > 0.001) {
        const pushBack = (dist - 82) * 0.45;
        this.playerPos.x -= (this.playerPos.x / dist) * pushBack * dt * 8;
        this.playerPos.z -= (this.playerPos.z / dist) * pushBack * dt * 8;
      }

      const floorY = groundHeightAt(this.playerPos.x, this.playerPos.z);
      const minY = Math.max(-0.1, floorY + 0.55);
      const maxY = floorY + 18.0;
      if (this.playerPos.y < minY) {
        this.playerPos.y = minY;
        this.playerVel.y = Math.max(0, this.playerVel.y);
      } else if (this.playerPos.y > maxY) {
        this.playerPos.y = maxY;
        this.playerVel.y = Math.min(0, this.playerVel.y);
      }

      this.energy = Math.min(1, this.energy + dt * (gliding ? 0.12 : 0.085));

      this.playerBank = THREE.MathUtils.damp(this.playerBank, -strafeInput * 0.42, 7.5, dt);
      this.playerPitchVis = THREE.MathUtils.damp(
        this.playerPitchVis,
        THREE.MathUtils.clamp(this.playerAimPitch * 0.72 + this.playerVel.y * 0.04, -0.75, 0.75),
        7.5,
        dt
      );

      const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
      const flapSpeed =
        this.flutterBurstTimer > 0 || this.dashTimer > 0
          ? 24
          : gliding
            ? 3.2
            : 11.5 + horizSpeed * 0.55;
      this.flapPhase += dt * flapSpeed;

      this.trailTimer -= dt;
      if (this.trailTimer <= 0 && speed3d > 1.8) {
        this.trailTimer = this.dashTimer > 0 ? 0.02 : 0.065;
        const side = (Math.random() - 0.5) * 1.1;
        this.spawnParticle(
          this.playerPos.x - fwdX * 0.6 + rightX * side,
          this.playerPos.y - 0.1 + (Math.random() - 0.5) * 0.35,
          this.playerPos.z - fwdZ * 0.6 + rightZ * side,
          -fwdX * 0.8 + (Math.random() - 0.5) * 0.8,
          -0.25 + (Math.random() - 0.5) * 0.5,
          -fwdZ * 0.8 + (Math.random() - 0.5) * 0.8,
          Math.random() < 0.5 ? 0xffe07d : Math.random() < 0.5 ? 0xff9ec2 : 0xfff7d6,
          0.65 + Math.random() * 0.35,
          Math.random() < 0.3 ? 1.4 : 0.9
        );
      }
    }

    this.heroRig.group.visible =
      this.invulnTimer <= 0 || Math.floor(this.simTime * 16) % 2 === 0;
    const hoverBob = this.mode === 'perch' ? 0 : Math.sin(this.flapPhase) * 0.08;
    this.heroRig.group.position.set(
      this.playerPos.x,
      this.playerPos.y + hoverBob,
      this.playerPos.z
    );
    this.heroRig.group.rotation.order = 'YXZ';
    this.heroRig.group.rotation.y = this.playerYaw;
    this.heroRig.group.rotation.x = this.playerPitchVis;
    this.heroRig.group.rotation.z = this.playerBank;

    const flapAmp = this.mode === 'perch' ? 0.25 : this.mode === 'glide' ? 0.16 : 0.72;
    const flapBias = this.mode === 'perch' ? 0.62 : 0.12;
    const foreAngle = Math.sin(this.flapPhase) * flapAmp + flapBias;
    const hindAngle = Math.sin(this.flapPhase - 0.38) * (flapAmp * 0.86) + flapBias * 0.8;

    this.heroRig.leftFore.rotation.z = -foreAngle;
    this.heroRig.rightFore.rotation.z = foreAngle;
    this.heroRig.leftHind.rotation.z = -hindAngle;
    this.heroRig.rightHind.rotation.z = hindAngle;
  }

  private updateSnakePlayer(
    dt: number,
    fwdInput: number,
    strafeInput: number,
    sprint: boolean
  ): void {
    this.mode = 'slither';
    this.leapTargetRing.visible = false;
    this.focusedPlatform = null;

    if (!this.mouseAimActive && !this.pointerLocked && !this.climbingTree) {
      this.playerYaw -= strafeInput * 2.1 * dt;
    }

    const fwdX = -Math.sin(this.playerYaw);
    const fwdZ = -Math.cos(this.playerYaw);
    const rightX = Math.cos(this.playerYaw);
    const rightZ = -Math.sin(this.playerYaw);

    // Check if snake should latch onto a tree trunk to climb (only when pressing forward/Space, never passively on left-click bite!)
    if (!this.climbingTree && this.snakeClimbCooldown <= 0) {
      const wantsClimb = fwdInput > 0 || this.keys.has('Space');
      if (wantsClimb) {
        for (let i = 0; i < this.treeColliders.length; i++) {
          const t = this.treeColliders[i];
          const dx = this.playerPos.x - t.x;
          const dz = this.playerPos.z - t.z;
          const d = Math.hypot(dx, dz) || 0.001;
          if (d < t.trunkR + 0.65 && this.playerPos.y < t.crownBottomY - 0.3) {
            this.climbingTree = t;
            this.playerPos.x = t.x + (dx / d) * (t.trunkR + 0.34);
            this.playerPos.z = t.z + (dz / d) * (t.trunkR + 0.34);
            this.playerVel.set(0, 0, 0);
            break;
          }
        }
      }
    }

    let climbPitch = 0;
    if (this.climbingTree) {
      const t = this.climbingTree;
      let angle = Math.atan2(this.playerPos.z - t.z, this.playerPos.x - t.x);
      angle += strafeInput * (sprint ? 2.8 : 2.1) * dt;

      const climbDir =
        (fwdInput > 0 || this.keys.has('Space') ? 1 : 0) -
        (fwdInput < 0 || this.keys.has('ControlLeft') || this.keys.has('ControlRight') ? 1 : 0);
      const climbSpeed = climbDir > 0 ? (sprint ? 10.4 : 6.0) : climbDir < 0 ? (sprint ? 9.5 : 6.4) : 0;
      this.playerVel.set(0, climbDir * climbSpeed, 0);
      this.playerPos.y += this.playerVel.y * dt;

      const surfR = t.trunkR + 0.34;
      this.playerPos.x = t.x + Math.cos(angle) * surfR;
      this.playerPos.z = t.z + Math.sin(angle) * surfR;
      climbPitch = climbDir > 0 ? 1.15 : climbDir < 0 ? -1.0 : 0.7;

      if (this.playerPos.y >= t.crownTopY) {
        this.playerPos.y = t.crownTopY;
        this.playerVel.y = 0;
      } else if (this.playerPos.y <= t.baseY + 0.12 && climbDir < 0) {
        this.playerPos.y = Math.max(-0.28, groundHeightAt(this.playerPos.x, this.playerPos.z));
        this.climbingTree = null;
      }
    } else {
      const moveX = fwdX * fwdInput + rightX * strafeInput;
      const moveZ = fwdZ * fwdInput + rightZ * strafeInput;
      const moveMag = Math.hypot(moveX, moveZ);

      const topSpeed = this.dashTimer > 0 ? 13.5 : sprint ? 14.8 : 8.2;
      if (this.dashTimer <= 0) {
        if (moveMag > 0.01) {
          const nx = moveX / moveMag;
          const nz = moveZ / moveMag;
          this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, nx * topSpeed, 10.5, dt);
          this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, nz * topSpeed, 10.5, dt);
        } else {
          this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, 0, 11.5, dt);
          this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, 0, 11.5, dt);
        }
      } else {
        // Smoothly damp bite lunge velocity instead of abrupt jump
        this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, fwdX * 9.0, 5.5, dt);
        this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, fwdZ * 9.0, 5.5, dt);
      }

      const prevX = this.playerPos.x;
      const prevZ = this.playerPos.z;
      const wasDry = groundHeightAt(prevX, prevZ) >= -0.3;

      this.playerVel.y -= 20.0 * dt;
      this.playerPos.addScaledVector(this.playerVel, dt);
      this.resolveTreeCollision(this.playerPos, this.playerVel, 0.42, true);

      // Slide smoothly along pond shoreline instead of snapping/teleporting
      if (wasDry && groundHeightAt(this.playerPos.x, this.playerPos.z) < -0.3) {
        const tryXOk = groundHeightAt(this.playerPos.x, prevZ) >= -0.3;
        const tryZOk = groundHeightAt(prevX, this.playerPos.z) >= -0.3;
        if (tryXOk) {
          this.playerPos.z = prevZ;
          this.playerVel.z = 0;
        } else if (tryZOk) {
          this.playerPos.x = prevX;
          this.playerVel.x = 0;
        } else {
          this.playerPos.x = prevX;
          this.playerPos.z = prevZ;
          this.playerVel.x *= 0.2;
          this.playerVel.z *= 0.2;
        }
      } else {
        this.pushOutOfWater(this.playerPos, this.playerVel, false);
      }

      const dist = Math.hypot(this.playerPos.x, this.playerPos.z);
      if (dist > 82 && dist > 0.001) {
        const pushBack = (dist - 82) * 0.45;
        this.playerPos.x -= (this.playerPos.x / dist) * pushBack * dt * 8;
        this.playerPos.z -= (this.playerPos.z / dist) * pushBack * dt * 8;
      }

      const floorY = Math.max(-0.28, groundHeightAt(this.playerPos.x, this.playerPos.z));
      if (this.playerPos.y <= floorY) {
        this.playerPos.y = floorY;
        this.playerVel.y = 0;
      }
    }

    if (sprint && (Math.abs(fwdInput) > 0 || Math.abs(strafeInput) > 0) && this.dashTimer <= 0) {
      this.energy = Math.max(0, this.energy - dt * 0.06);
    } else {
      this.energy = Math.min(1, this.energy + dt * 0.16);
    }

    // Active Snake Bite hit check against all alive frogs!
    if (this.snakeBiteTimer > 0) {
      const biteX = this.playerPos.x + fwdX * 0.85;
      const biteZ = this.playerPos.z + fwdZ * 0.85;
      for (const f of this.frogs) {
        if (!f.alive || this.snakeBiteHitIds.has(f.id)) continue;
        const d = Math.hypot(f.pos.x - biteX, f.pos.z - biteZ);
        if (d < 2.6 && Math.abs(f.pos.y - this.playerPos.y) < 2.4) {
          this.snakeBiteHitIds.add(f.id);
          this.killFrog(f, true);
        }
      }
    }

    // 3D articulated follow-the-leader spine chain (works seamlessly on flat ground & tree trunks!)
    if (this.snakeSpine.length === 0) this.initSnakeSpine();
    this.snakeSpine[0].copy(this.playerPos);
    const segSpacing = 0.16;
    for (let k = 1; k < this.snakeSpine.length; k++) {
      const prev = this.snakeSpine[k - 1];
      const cur = this.snakeSpine[k];
      const dx = cur.x - prev.x;
      const dy = cur.y - prev.y;
      const dz = cur.z - prev.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > 0.0001) {
        cur.x = prev.x + (dx / d) * segSpacing;
        cur.y = prev.y + (dy / d) * segSpacing;
        cur.z = prev.z + (dz / d) * segSpacing;
      } else {
        cur.x = prev.x - fwdX * segSpacing;
        cur.z = prev.z - fwdZ * segSpacing;
      }
      const groundMin = Math.max(-0.28, groundHeightAt(cur.x, cur.z));
      if (cur.y < groundMin) cur.y = groundMin;
    }

    const totalSpeed = this.playerVel.length();
    this.snakeRig.group.position.set(0, 0, 0);
    this.snakeRig.headGroup.position.copy(this.playerPos);
    this.snakeRig.headGroup.rotation.order = 'YXZ';
    this.snakeRig.headGroup.rotation.y = this.playerYaw;
    this.snakeRig.headGroup.rotation.x = this.climbingTree
      ? climbPitch
      : THREE.MathUtils.clamp(this.playerVel.y * 0.04, -0.3, 0.35);

    this.snakeRig.tongue.visible =
      Math.sin(this.simTime * 5.8) > 0.52 || this.dashTimer > 0 || this.snakeBiteTimer > 0;
    this.snakeRig.tongue.scale.z = this.snakeBiteTimer > 0 ? 1.6 : 1 + Math.sin(this.simTime * 28) * 0.22;

    for (let i = 0; i < this.snakeRig.segments.length; i++) {
      const seg = this.snakeRig.segments[i];
      const idx = Math.min(this.snakeSpine.length - 1, (i + 1) * 3);
      const prevIdx = Math.max(0, idx - 2);
      const pt = this.snakeSpine[idx];
      const prevPt = this.snakeSpine[prevIdx];
      const dx = prevPt.x - pt.x;
      const dy = prevPt.y - pt.y;
      const dz = prevPt.z - pt.z;
      const horizD = Math.hypot(dx, dz) || 0.001;
      const segYaw = Math.atan2(-dx, -dz);
      const segPitch = Math.atan2(dy, horizD);
      const perpX = Math.cos(segYaw);
      const perpZ = -Math.sin(segYaw);
      const waveAmp = 0.03 + Math.min(0.13, totalSpeed * 0.014);
      const wave = Math.sin(this.simTime * (4.2 + totalSpeed * 1.1) - i * 0.85) * waveAmp;

      seg.position.set(pt.x + perpX * wave, pt.y, pt.z + perpZ * wave);
      seg.rotation.order = 'YXZ';
      seg.rotation.y = segYaw + Math.cos(this.simTime * (4.2 + totalSpeed * 1.1) - i * 0.85) * 0.16;
      seg.rotation.x = segPitch;
    }

    this.trailTimer -= dt;
    if (this.trailTimer <= 0 && totalSpeed > 2.2) {
      this.trailTimer = this.dashTimer > 0 ? 0.025 : 0.09;
      this.spawnParticle(
        this.playerPos.x + (Math.random() - 0.5) * 0.5,
        this.playerPos.y + 0.15,
        this.playerPos.z + (Math.random() - 0.5) * 0.5,
        (Math.random() - 0.5) * 1.2,
        0.5 + Math.random() * 0.7,
        (Math.random() - 0.5) * 1.2,
        this.dashTimer > 0 ? 0xffe066 : 0x52d67a,
        0.5,
        0.9
      );
    }
  }

  private updateFrogPlayer(
    dt: number,
    fwdInput: number,
    strafeInput: number,
    sprint: boolean
  ): void {
    this.mode = 'hop';
    if (!this.mouseAimActive && !this.pointerLocked) {
      this.playerYaw -= strafeInput * 2.0 * dt;
    }

    const fwdX = -Math.sin(this.playerYaw);
    const fwdZ = -Math.cos(this.playerYaw);
    const rightX = Math.cos(this.playerYaw);
    const rightZ = -Math.sin(this.playerYaw);

    const prevSurf = this.getFrogSurfaceAt(this.playerPos.x, this.playerPos.z);
    const isAirJumping = this.autoLeapTimer > 0 || this.playerVel.y > 0.65;
    const isGrounded =
      !isAirJumping && (this.inWater || this.playerPos.y <= prevSurf.y + 0.38);

    const moveX = fwdX * fwdInput + rightX * strafeInput;
    const moveZ = fwdZ * fwdInput + rightZ * strafeInput;
    const moveMag = Math.hypot(moveX, moveZ);

    const moveSpeed = this.inWater
      ? sprint
        ? 7.8
        : 4.6
      : sprint
        ? 13.2
        : 7.2;

    if (this.autoLeapTimer <= 0) {
      if (isGrounded) {
        if (moveMag > 0.01) {
          const nx = moveX / moveMag;
          const nz = moveZ / moveMag;
          this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, nx * moveSpeed, 12.0, dt);
          this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, nz * moveSpeed, 12.0, dt);
          this.flapPhase += dt * (this.inWater ? (sprint ? 12 : 8) : sprint ? 17 : 11);
        } else {
          this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, 0, 12.0, dt);
          this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, 0, 12.0, dt);
        }
      } else if (moveMag > 0.01) {
        const nx = moveX / moveMag;
        const nz = moveZ / moveMag;
        this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, nx * moveSpeed * 0.9, 4.5, dt);
        this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, nz * moveSpeed * 0.9, 4.5, dt);
      }
    }

    const wasInWater = this.inWater;
    const wasAirborne = this.playerPos.y > prevSurf.y + 0.38;

    if (this.inWater && this.playerVel.y <= 0.5) {
      // Buoyant underwater swim sink
      this.playerVel.y -= 5.0 * dt;
      this.playerVel.y *= Math.exp(-3.2 * dt);
    } else {
      this.playerVel.y -= 22.0 * dt;
    }

    this.playerPos.addScaledVector(this.playerVel, dt);
    this.resolveTreeCollision(this.playerPos, this.playerVel, 0.55, false);

    const dist = Math.hypot(this.playerPos.x, this.playerPos.z);
    if (dist > 82 && dist > 0.001) {
      const pushBack = (dist - 82) * 0.45;
      this.playerPos.x -= (this.playerPos.x / dist) * pushBack * dt * 8;
      this.playerPos.z -= (this.playerPos.z / dist) * pushBack * dt * 8;
    }

    const surf = this.getFrogSurfaceAt(this.playerPos.x, this.playerPos.z);
    const inDeepPond = !surf.onPlatform && surf.terrainY < -0.38;
    const floorCap = inDeepPond ? Math.max(surf.terrainY + 0.05, -1.25) : surf.y;

    // Keep grounded frog glued smoothly to downhill dirt slopes instead of micro-falling
    if (!isAirJumping && !inDeepPond && this.playerPos.y > floorCap && this.playerPos.y <= floorCap + 0.34) {
      this.playerPos.y = floorCap;
      this.playerVel.y = 0;
    }

    if (this.playerPos.y <= floorCap) {
      this.playerPos.y = floorCap;
      this.playerVel.y = 0;
      if (wasAirborne && surf.onPlatform && surf.onPlatform.kind === 'lily') {
        surf.onPlatform.dip = 0.14;
      }
    }

    this.inWater = inDeepPond && this.playerPos.y < -0.34;
    if (this.inWater) {
      if (!wasInWater) {
        this.audio.playSplash();
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          this.spawnParticle(
            this.playerPos.x + Math.cos(a) * 0.4,
            -0.3,
            this.playerPos.z + Math.sin(a) * 0.4,
            Math.cos(a) * 2.2,
            1.6 + Math.random() * 1.4,
            Math.sin(a) * 2.2,
            0xa8f2ff,
            0.55,
            1.0
          );
        }
      }
      this.waterBreath = Math.max(0, this.waterBreath - dt / 4.8);
      if (this.waterBreath <= 0) {
        this.wingHealth = Math.max(0, this.wingHealth - dt * 0.22);
        if (this.wingHealth <= 0.01) {
          this.wingHealth = 0;
          this.mode = 'down';
          this.downGraceTimer = 0.75;
          this.pushSnapshot(true);
          return;
        }
      }
    } else {
      this.waterBreath = Math.min(1, this.waterBreath + dt * 0.9);
    }

    this.energy = Math.min(1, this.energy + dt * 0.16);

    // Focused Precision Leap detection: aim crosshair onto any pond stone or lily pad
    const cosP = Math.cos(this.playerAimPitch);
    const aimX = -Math.sin(this.playerYaw) * cosP;
    const aimY = Math.sin(this.playerAimPitch);
    const aimZ = -Math.cos(this.playerYaw) * cosP;
    const eyeX = this.playerPos.x;
    const eyeY = this.playerPos.y + 0.85;
    const eyeZ = this.playerPos.z;

    let bestPlat: PondPlatform | null = null;
    let bestRayDist = 2.7;
    for (let i = 0; i < this.platforms.length; i++) {
      const p = this.platforms[i];
      const pdx = p.x - eyeX;
      const pdy = p.baseY + 0.15 - eyeY;
      const pdz = p.z - eyeZ;
      const d = Math.hypot(pdx, pdy, pdz);
      if (d < 2.8 || d > 20.0) continue;
      const tProj = pdx * aimX + pdy * aimY + pdz * aimZ;
      if (tProj <= 0) continue;
      const rx = eyeX + aimX * tProj - p.x;
      const ry = eyeY + aimY * tProj - (p.baseY + 0.15);
      const rz = eyeZ + aimZ * tProj - p.z;
      const perpD = Math.hypot(rx, ry, rz);
      if (perpD < bestRayDist) {
        bestRayDist = perpD;
        bestPlat = p;
      }
    }

    this.focusedPlatform = bestPlat;
    if (bestPlat) {
      this.leapTargetRing.visible = true;
      this.leapTargetRing.position.set(bestPlat.x, bestPlat.baseY - bestPlat.dip + 0.08, bestPlat.z);
      const pulse = 1 + Math.sin(this.simTime * 7) * 0.08;
      this.leapTargetRing.scale.setScalar(bestPlat.kind === 'stone' ? 1.35 * pulse : pulse);
    } else {
      this.leapTargetRing.visible = false;
    }

    // Frog Tongue Strike along player 3D aim: catches Butterflies & grabs Nectar Rings!
    if (this.frogTongueTimer > 0) {
      const u = 1 - this.frogTongueTimer / 0.34;
      const ext = u < 0.32 ? u / 0.32 : 1 - (u - 0.32) / 0.68;
      const reach = 12.0 * Math.max(0, ext);
      this.playerFrogRig.tongue.visible = reach > 0.25;
      this.playerFrogRig.tongue.scale.z = Math.max(0.1, reach);
      this.playerFrogRig.tongue.rotation.x = this.playerAimPitch;

      const mouthX = this.playerPos.x;
      const mouthY = this.playerPos.y + 0.56;
      const mouthZ = this.playerPos.z;
      const segDx = aimX * reach;
      const segDy = aimY * reach;
      const segDz = aimZ * reach;
      const segLen2 = segDx * segDx + segDy * segDy + segDz * segDz || 0.001;

      const distToTongue = (tx: number, ty: number, tz: number): number => {
        const t = THREE.MathUtils.clamp(
          ((tx - mouthX) * segDx + (ty - mouthY) * segDy + (tz - mouthZ) * segDz) / segLen2,
          0,
          1
        );
        return Math.hypot(
          tx - (mouthX + segDx * t),
          ty - (mouthY + segDy * t),
          tz - (mouthZ + segDz * t)
        );
      };

      // Catch flying Butterflies (Frog score!)
      for (let i = 0; i < this.ais.length; i++) {
        const b = this.ais[i];
        if (!b.alive || this.frogTongueHitIds.has(i)) continue;
        if (distToTongue(b.x, b.y, b.z) < 2.0) {
          this.frogTongueHitIds.add(i);
          b.alive = false;
          b.respawnTimer = 6.0;
          b.rig.group.visible = false;
          this.frogScore++;
          this.energy = Math.min(1, this.energy + 0.28);
          this.wingHealth = Math.min(1, this.wingHealth + 0.14);
          this.audio.playCatch();
          for (let k = 0; k < 12; k++) {
            const ang = (k / 12) * Math.PI * 2;
            this.spawnParticle(
              b.x,
              b.y,
              b.z,
              Math.cos(ang) * 3.0,
              1.0 + Math.random() * 2.0,
              Math.sin(ang) * 3.0,
              k % 2 === 0 ? 0xff9ec2 : 0xffe47a,
              0.65,
              1.2
            );
          }
          this.pushSnapshot(true);
        }
      }

      // Also grab Nectar Rings
      for (const r of this.rings) {
        if (r.collected) continue;
        const ry = r.mesh.position.y;
        if (distToTongue(r.x, ry, r.z) < 2.2) {
          r.collected = true;
          r.mesh.visible = false;
          this.nectarCount++;
          this.energy = Math.min(1, this.energy + 0.24);
          this.audio.playNectar();
          for (let k = 0; k < 12; k++) {
            const ang = (k / 12) * Math.PI * 2;
            this.spawnParticle(
              r.x,
              ry,
              r.z,
              Math.cos(ang) * 3.2,
              1.0 + Math.random() * 2.0,
              Math.sin(ang) * 3.2,
              k % 2 === 0 ? 0xffe47a : 0xff7fa8,
              0.7,
              1.35
            );
          }
          if (this.nectarCount === 50) this.showToast('All 50 Nectar Rings collected!');
          this.pushSnapshot(true);
        }
      }
    } else {
      this.playerFrogRig.tongue.visible = false;
    }

    const hopBounce =
      !this.inWater && isGrounded && moveMag > 0.05 ? Math.abs(Math.sin(this.flapPhase)) * 0.36 : 0;
    this.playerFrogRig.group.position.set(
      this.playerPos.x,
      this.playerPos.y + hopBounce,
      this.playerPos.z
    );
    this.playerFrogRig.bodyGroup.rotation.y = this.playerYaw;
    this.playerFrogRig.bodyGroup.rotation.x = isGrounded
      ? 0
      : THREE.MathUtils.clamp(this.playerVel.y * 0.04, -0.35, 0.35);
    this.playerFrogRig.throat.scale.set(1, 1 + Math.sin(this.simTime * 3.2) * 0.12, 1);
  }

  private killFrog(f: PondFrog, byPlayerSnake: boolean): void {
    f.alive = false;
    f.respawnTimer = 6.5;
    f.rig.tongue.visible = false;
    f.rig.group.visible = false;
    if (!f.isLand && f.platformId >= 0 && this.platforms[f.platformId]?.occupiedBy === f.id) {
      this.platforms[f.platformId].occupiedBy = null;
    }

    for (let k = 0; k < 14; k++) {
      const ang = (k / 14) * Math.PI * 2;
      this.spawnParticle(
        f.pos.x,
        f.pos.y + 0.5,
        f.pos.z,
        Math.cos(ang) * 3.4,
        1.2 + Math.random() * 2.4,
        Math.sin(ang) * 3.4,
        k % 2 === 0 ? 0x63cc58 : 0xffe47a,
        0.7,
        1.35
      );
    }

    if (byPlayerSnake) {
      this.snakeScore++;
      this.wingHealth = Math.min(1, this.wingHealth + 0.18);
      this.energy = Math.min(1, this.energy + 0.3);
      this.audio.playCatch();
      this.pushSnapshot(true);
    }
  }

  private updateFrogs(dt: number): void {
    for (const f of this.frogs) {
      if (!f.alive) {
        f.respawnTimer -= dt;
        if (f.respawnTimer <= 0) {
          f.alive = true;
          f.state = 'idle';
          f.timer = 1.5;
          if (f.isLand) {
            const ang = Math.random() * Math.PI * 2;
            const rad = 2 + Math.random() * 8;
            let nx = f.homeX + Math.cos(ang) * rad;
            let nz = f.homeZ + Math.sin(ang) * rad;
            if (groundHeightAt(nx, nz) < -0.22) {
              nx = f.homeX;
              nz = f.homeZ;
            }
            f.pos.set(nx, Math.max(-0.2, groundHeightAt(nx, nz)), nz);
          } else {
            const free = this.platforms.filter((p) => p.occupiedBy === null);
            const plat = free[Math.floor(Math.random() * free.length)] || this.platforms[0];
            if (plat) {
              plat.occupiedBy = f.id;
              f.platformId = plat.id;
              f.pos.set(plat.x, plat.baseY, plat.z);
            }
          }
          f.rig.group.position.copy(f.pos);
          f.rig.group.visible = true;
        }
        continue;
      }

      const dx = this.playerPos.x - f.pos.x;
      const dz = this.playerPos.z - f.pos.z;
      const dist = Math.hypot(dx, dz);
      const dy = this.playerPos.y - (f.pos.y + 0.6);
      const playerTargetYaw = Math.atan2(-dx, -dz);

      // Frogs ONLY ambush Butterflies — NEVER Snake or fellow Frogs!
      if (
        f.state === 'idle' &&
        this.animal === 'butterfly' &&
        dist < 13.5 &&
        dy < 3.6 &&
        dy > -1.5 &&
        this.invulnTimer <= 0 &&
        this.mode !== 'down'
      ) {
        f.state = 'telegraph';
        f.timer = 0.6;
        f.aimYaw = playerTargetYaw;
      } else if (f.state === 'idle' && this.animal === 'snake' && dist < 6.5) {
        // Nervous hop away when snake stalks close
        f.timer = Math.min(f.timer, 0.15);
      }

      if (f.state === 'idle') {
        f.timer -= dt;
        f.rig.tongue.visible = false;
        f.rig.throat.scale.set(1, 1 + Math.sin(this.simTime * 2.6 + f.id) * 0.12, 1);

        if (!f.isLand) {
          const plat = this.platforms[f.platformId];
          if (plat) f.pos.set(plat.x, plat.baseY - plat.dip, plat.z);
        }

        if (Math.sin(this.simTime * 0.5 + f.id * 2.1) > 0.92) {
          f.scanYawOffset += dt * 0.9;
        }
        f.yaw = f.yaw + Math.sin(f.scanYawOffset) * 0.02;

        if (f.timer <= 0) {
          if (f.isLand) {
            const awayAng =
              this.animal === 'snake' && dist < 8
                ? Math.atan2(-dz, -dx) + (Math.random() - 0.5) * 0.8
                : Math.random() * Math.PI * 2;
            const hopDist = 4.0 + Math.random() * 4.5;
            let tx = f.pos.x + Math.cos(awayAng) * hopDist;
            let tz = f.pos.z + Math.sin(awayAng) * hopDist;
            if (Math.hypot(tx - f.homeX, tz - f.homeZ) > 15) {
              tx = f.homeX + (Math.random() - 0.5) * 6;
              tz = f.homeZ + (Math.random() - 0.5) * 6;
            }
            if (groundHeightAt(tx, tz) >= -0.22) {
              f.hopFrom.copy(f.pos);
              f.hopTo.set(tx, Math.max(-0.2, groundHeightAt(tx, tz)), tz);
              f.yaw = Math.atan2(-(tx - f.pos.x), -(tz - f.pos.z));
              f.state = 'hop';
              f.timer = 0;
              f.hopDuration = 0.52 + Math.random() * 0.14;
            } else {
              f.timer = 1.4;
            }
          } else {
            const plat = this.platforms[f.platformId];
            const candidates = this.platforms.filter((p) => {
              if (p.id === f.platformId || p.occupiedBy !== null) return false;
              const pd = Math.hypot(p.x - f.pos.x, p.z - f.pos.z);
              return pd >= 3.2 && pd <= 13.5;
            });

            if (candidates.length > 0 && Math.random() < 0.85) {
              const chosen = candidates[Math.floor(Math.random() * candidates.length)];
              if (plat && plat.occupiedBy === f.id) plat.occupiedBy = null;
              chosen.occupiedBy = f.id;
              f.targetPlatformId = chosen.id;
              f.hopFrom.copy(f.pos);
              f.hopTo.set(chosen.x, chosen.baseY, chosen.z);
              f.yaw = Math.atan2(-(chosen.x - f.pos.x), -(chosen.z - f.pos.z));
              f.state = 'hop';
              f.timer = 0;
              f.hopDuration = 0.55 + Math.random() * 0.15;
            } else {
              f.timer = 2.0 + Math.random() * 2.5;
            }
          }
        }
      } else if (f.state === 'hop') {
        f.timer += dt;
        const u = Math.min(1, f.timer / f.hopDuration);
        const arc = Math.sin(u * Math.PI) * 1.85;
        f.pos.lerpVectors(f.hopFrom, f.hopTo, u);
        f.pos.y += arc;
        f.rig.bodyGroup.rotation.x = Math.cos(u * Math.PI) * 0.25;

        if (u >= 1) {
          f.rig.bodyGroup.rotation.x = 0;
          if (!f.isLand) {
            f.platformId = f.targetPlatformId;
            const destPlat = this.platforms[f.platformId];
            if (destPlat) destPlat.dip = destPlat.kind === 'lily' ? 0.14 : 0;
          }
          f.state = 'idle';
          f.timer = f.isLand ? 1.2 + Math.random() * 1.8 : 1.8 + Math.random() * 3.0;
        }
      } else if (f.state === 'telegraph') {
        if (this.animal !== 'butterfly') {
          f.state = 'idle';
          f.timer = 1.5;
          continue;
        }
        f.timer -= dt;
        f.rig.bodyGroup.rotation.x = 0;
        const diff = Math.atan2(
          Math.sin(f.aimYaw - f.yaw),
          Math.cos(f.aimYaw - f.yaw)
        );
        f.yaw += diff * Math.min(1, dt * 11);
        f.rig.throat.scale.set(1.25, 1.5 + Math.sin(this.simTime * 28) * 0.25, 1.25);

        if (f.timer <= 0) {
          f.state = 'strike';
          f.timer = 0;
          f.hitDone = false;
          this.audio.playFrogStrike();
        }
      } else if (f.state === 'strike') {
        f.timer += dt;
        const total = 0.42;
        const u = Math.min(1, f.timer / total);
        const ext = u < 0.3 ? u / 0.3 : 1 - (u - 0.3) / 0.7;
        const reach = Math.min(13.5, Math.max(4, dist)) * ext;

        f.rig.tongue.visible = reach > 0.3;
        f.rig.tongue.scale.z = Math.max(0.1, reach);

        if (
          !f.hitDone &&
          reach > 2 &&
          this.invulnTimer <= 0 &&
          this.mode !== 'down' &&
          this.animal === 'butterfly'
        ) {
          const tipX = f.pos.x - Math.sin(f.yaw) * reach;
          const tipZ = f.pos.z - Math.cos(f.yaw) * reach;
          const tipDist = Math.hypot(this.playerPos.x - tipX, this.playerPos.z - tipZ);
          if (tipDist < 2.2 && Math.abs(this.playerPos.y - (f.pos.y + 0.6)) < 2.4) {
            f.hitDone = true;
            this.onPlayerHit(f.pos, 'Frog snap! Fly higher over the pond');
          }
        }

        if (f.timer >= total) {
          f.rig.tongue.visible = false;
          f.state = 'cooldown';
          f.timer = 1.9;
        }
      } else {
        f.timer -= dt;
        f.rig.throat.scale.set(1, 1, 1);
        if (f.timer <= 0) {
          f.state = 'idle';
          f.timer = 1.5 + Math.random() * 2.2;
        }
      }

      f.rig.group.position.copy(f.pos);
      f.rig.bodyGroup.rotation.y = f.yaw;
    }
  }

  private updateWildSnakes(dt: number): void {
    for (const s of this.wildSnakes) {
      let targetFrog: PondFrog | null = null;
      let targetIsPlayer = false;
      let bestDist = 10.5;

      // Wild snakes hunt Player Frog when Frog is on land or shallow shore (safe on pond stones/pads!)
      if (this.animal === 'frog' && this.mode !== 'down' && this.invulnTimer <= 0) {
        const playerSurf = this.getFrogSurfaceAt(this.playerPos.x, this.playerPos.z);
        if (!playerSurf.onPlatform && playerSurf.terrainY >= -0.28) {
          const pd = Math.hypot(this.playerPos.x - s.pos.x, this.playerPos.z - s.pos.z);
          if (pd < bestDist) {
            bestDist = pd;
            targetIsPlayer = true;
          }
        }
      }

      if (!targetIsPlayer) {
        for (const f of this.frogs) {
          if (!f.alive || !f.isLand) continue;
          const fd = Math.hypot(f.pos.x - s.pos.x, f.pos.z - s.pos.z);
          if (fd < bestDist) {
            bestDist = fd;
            targetFrog = f;
          }
        }
      }

      if (s.state === 'patrol') {
        if (targetIsPlayer || targetFrog) {
          s.state = 'telegraph';
          s.timer = 0.55;
          if (targetIsPlayer) s.targetPos.copy(this.playerPos);
          else if (targetFrog) s.targetPos.copy(targetFrog.pos);
          this.audio.playSnakeHiss();
        } else {
          s.timer -= dt;
          if (s.timer <= 0 || Math.hypot(s.targetPos.x - s.pos.x, s.targetPos.z - s.pos.z) < 1.8) {
            const a = Math.random() * Math.PI * 2;
            const r = 10 + Math.random() * 28;
            const nx = Math.cos(a) * r;
            const nz = Math.sin(a) * r;
            if (groundHeightAt(nx, nz) >= -0.24) {
              s.targetPos.set(nx, groundHeightAt(nx, nz), nz);
            }
            s.timer = 3.0 + Math.random() * 3.0;
          }
          const dx = s.targetPos.x - s.pos.x;
          const dz = s.targetPos.z - s.pos.z;
          const desiredYaw = Math.atan2(-dx, -dz);
          const diff = Math.atan2(Math.sin(desiredYaw - s.yaw), Math.cos(desiredYaw - s.yaw));
          s.yaw += diff * Math.min(1, dt * 2.8);
          const spd = 3.6;
          s.vel.set(-Math.sin(s.yaw) * spd, 0, -Math.cos(s.yaw) * spd);
        }
      } else if (s.state === 'telegraph') {
        s.timer -= dt;
        const tx = targetIsPlayer ? this.playerPos.x : targetFrog ? targetFrog.pos.x : s.targetPos.x;
        const tz = targetIsPlayer ? this.playerPos.z : targetFrog ? targetFrog.pos.z : s.targetPos.z;
        const desiredYaw = Math.atan2(-(tx - s.pos.x), -(tz - s.pos.z));
        const diff = Math.atan2(Math.sin(desiredYaw - s.yaw), Math.cos(desiredYaw - s.yaw));
        s.yaw += diff * Math.min(1, dt * 8.0);
        s.vel.multiplyScalar(Math.exp(-8 * dt));
        if (s.timer <= 0) {
          s.state = 'lunge';
          s.timer = 0.38;
          s.hitDone = false;
          s.vel.set(-Math.sin(s.yaw) * 11.5, 0, -Math.cos(s.yaw) * 11.5);
        }
      } else if (s.state === 'lunge') {
        s.timer -= dt;
        if (!s.hitDone) {
          if (
            this.animal === 'frog' &&
            this.mode !== 'down' &&
            this.invulnTimer <= 0 &&
            Math.hypot(this.playerPos.x - s.pos.x, this.playerPos.z - s.pos.z) < 2.0 &&
            Math.abs(this.playerPos.y - s.pos.y) < 1.8
          ) {
            s.hitDone = true;
            this.onPlayerHit(s.pos, 'Wild snake bite! Leap onto a pond stone or lily pad!');
          } else {
            for (const f of this.frogs) {
              if (!f.alive || !f.isLand) continue;
              if (Math.hypot(f.pos.x - s.pos.x, f.pos.z - s.pos.z) < 1.9) {
                s.hitDone = true;
                this.killFrog(f, false);
                break;
              }
            }
          }
        }
        if (s.timer <= 0) {
          s.state = 'cooldown';
          s.timer = 2.4;
        }
      } else {
        s.timer -= dt;
        s.vel.multiplyScalar(Math.exp(-6 * dt));
        if (s.timer <= 0) {
          s.state = 'patrol';
          s.timer = 2.0;
        }
      }

      s.pos.x += s.vel.x * dt;
      s.pos.z += s.vel.z * dt;
      this.resolveTreeCollision(s.pos, s.vel, 0.42, false);
      this.pushOutOfWater(s.pos, s.vel, false);
      s.pos.y = Math.max(-0.28, groundHeightAt(s.pos.x, s.pos.z));

      s.spine[0].copy(s.pos);
      for (let k = 1; k < s.spine.length; k++) {
        const prev = s.spine[k - 1];
        const cur = s.spine[k];
        const dx = cur.x - prev.x;
        const dz = cur.z - prev.z;
        const d = Math.hypot(dx, dz) || 0.001;
        cur.x = prev.x + (dx / d) * 0.16;
        cur.z = prev.z + (dz / d) * 0.16;
        cur.y = Math.max(-0.28, groundHeightAt(cur.x, cur.z));
      }

      const spd = Math.hypot(s.vel.x, s.vel.z);
      s.rig.group.position.set(0, 0, 0);
      s.rig.headGroup.position.copy(s.pos);
      s.rig.headGroup.rotation.y = s.yaw;
      s.rig.tongue.visible = s.state === 'lunge' || Math.sin(this.simTime * 5 + s.id) > 0.65;
      for (let i = 0; i < s.rig.segments.length; i++) {
        const seg = s.rig.segments[i];
        const idx = Math.min(s.spine.length - 1, (i + 1) * 3);
        const prevIdx = Math.max(0, idx - 2);
        const pt = s.spine[idx];
        const prevPt = s.spine[prevIdx];
        const segYaw = Math.atan2(-(prevPt.x - pt.x), -(prevPt.z - pt.z));
        const perpX = Math.cos(segYaw);
        const perpZ = -Math.sin(segYaw);
        const wave = Math.sin(this.simTime * (4.0 + spd * 1.1) - i * 0.85 + s.id) * (0.04 + spd * 0.012);
        seg.position.set(pt.x + perpX * wave, pt.y, pt.z + perpZ * wave);
        seg.rotation.y = segYaw;
      }
    }
  }

  private onPlayerHit(origin: THREE.Vector3, _customMsg?: string): void {
    this.wingHealth = Math.max(0, this.wingHealth - 0.34);
    this.invulnTimer = 2.2;
    this.shakeStrength = 0.45;
    if (this.mode === 'perch') this.mode = 'fly';

    const dx = this.playerPos.x - origin.x;
    const dz = this.playerPos.z - origin.z;
    const d = Math.hypot(dx, dz) || 1;
    this.playerVel.set((dx / d) * 11, 3.6, (dz / d) * 11);

    for (let i = 0; i < 16; i++) {
      this.spawnParticle(
        this.playerPos.x,
        this.playerPos.y,
        this.playerPos.z,
        (Math.random() - 0.5) * 6,
        1 + Math.random() * 4,
        (Math.random() - 0.5) * 6,
        i % 2 === 0 ? 0xff7096 : 0xffe699,
        0.7,
        1.5
      );
    }

    if (this.wingHealth <= 0.01) {
      this.wingHealth = 0;
      this.mode = 'down';
      this.downGraceTimer = 0.75;
    }
    this.pushSnapshot(true);
  }

  private updateAiButterflies(dt: number): void {
    for (let i = 0; i < this.ais.length; i++) {
      const b = this.ais[i];
      if (!b.alive) {
        b.respawnTimer -= dt;
        if (b.respawnTimer <= 0) {
          b.alive = true;
          const a = Math.random() * Math.PI * 2;
          const r = 8 + Math.random() * 24;
          b.x = POND_CENTER.x * 0.4 + Math.cos(a) * r;
          b.z = POND_CENTER.z * 0.4 + Math.sin(a) * r;
          b.y = Math.max(0.2, groundHeightAt(b.x, b.z)) + 1.5 + Math.random() * 1.8;
          b.rig.group.visible = true;
        }
        continue;
      }

      b.phase += dt * (8.5 + b.speed);
      if (Math.sin(this.simTime * 0.4 + i) > 0.85) {
        b.targetYaw += dt * 1.4;
      }
      const dist = Math.hypot(b.x, b.z);
      if (dist > 52) {
        b.targetYaw = Math.atan2(b.x, b.z);
      }

      const diff = Math.atan2(Math.sin(b.targetYaw - b.yaw), Math.cos(b.targetYaw - b.yaw));
      b.yaw += diff * Math.min(1, dt * 2.2);

      b.x += -Math.sin(b.yaw) * b.speed * dt;
      b.z += -Math.cos(b.yaw) * b.speed * dt;
      const targetY =
        Math.max(0.2, groundHeightAt(b.x, b.z)) + 1.65 + Math.sin(this.simTime * 1.6 + i) * 0.45;
      b.y = THREE.MathUtils.damp(b.y, targetY, 4.0, dt);

      b.rig.group.position.set(b.x, b.y, b.z);
      b.rig.group.rotation.y = b.yaw;
      const f = Math.sin(b.phase) * 0.72 + 0.15;
      b.rig.leftWing.rotation.z = -f;
      b.rig.rightWing.rotation.z = f;
    }
  }

  private updateRingsAndClearings(dt: number): void {
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (r.collected) continue;
      r.mesh.rotation.y += dt * 1.45;
      r.mesh.position.y = r.y + Math.sin(this.simTime * 2.3 + r.phase) * 0.2;

      const d2 =
        (this.playerPos.x - r.x) ** 2 +
        (this.playerPos.y - r.mesh.position.y) ** 2 +
        (this.playerPos.z - r.z) ** 2;
      if (d2 < 2.25 * 2.25) {
        r.collected = true;
        r.mesh.visible = false;
        this.nectarCount++;
        this.energy = Math.min(1, this.energy + 0.24);
        this.audio.playNectar();
        for (let k = 0; k < 14; k++) {
          const ang = (k / 14) * Math.PI * 2;
          this.spawnParticle(
            r.x,
            r.mesh.position.y,
            r.z,
            Math.cos(ang) * 3.5,
            1.2 + Math.random() * 2.2,
            Math.sin(ang) * 3.5,
            k % 2 === 0 ? 0xffe47a : 0xfff8d6,
            0.7,
            1.35
          );
        }
        if (this.nectarCount === 50) {
          this.showToast('All 50 Nectar Rings collected!');
        }
        this.pushSnapshot(true);
      }
    }

    for (const cl of this.clearings) {
      if (cl.discovered) continue;
      const d = Math.hypot(this.playerPos.x - cl.x, this.playerPos.z - cl.z);
      if (d < cl.radius) {
        cl.discovered = true;
        this.audio.playDiscovery();
        this.showToast(`Discovered ${cl.name}`);
        this.pushSnapshot(true);
      }
    }
  }

  private updateEnvironmentAnim(dt: number): void {
    this.textures.waterMap.offset.x += dt * 0.04;
    this.textures.waterMap.offset.y += dt * 0.025;

    for (const plat of this.platforms) {
      if (plat.kind === 'lily' && plat.lilyMesh) {
        plat.dip = Math.max(0, plat.dip - dt * 0.35);
        const wave = Math.sin(this.simTime * 1.4 + (plat.lilyPhase || 0)) * 0.032;
        plat.lilyMesh.position.y = -0.28 + wave - plat.dip;
      }
    }

    // Distance-fade sunbeams so flying near/through them NEVER turns the screen white!
    for (const shaft of this.sunShafts) {
      const dist = this.camera.position.distanceTo(shaft.mesh.position);
      const fade = THREE.MathUtils.clamp((dist - 4.5) / 8.0, 0, 1);
      (shaft.mesh.material as THREE.MeshBasicMaterial).opacity = shaft.baseOpacity * fade;
    }

    const pos = this.dustPoints.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.dustHome.length; i++) {
      const h = this.dustHome[i];
      const t = this.simTime * h.speed + h.phase;
      pos.setXYZ(
        i,
        h.x + Math.cos(t) * 1.1,
        h.y + Math.sin(t * 1.3) * 0.45,
        h.z + Math.sin(t * 0.8) * 1.1
      );
    }
    pos.needsUpdate = true;
  }

  private updateParticles(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChanged = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const t = p.life / p.maxLife;
      const sc = p.size * t;
      _v1.set(p.x, p.y, p.z);
      _quat.identity();
      _scale.set(sc, sc, sc);
      _mat4.compose(_v1, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (anyChanged) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateCamera(dt: number): void {
    const cosP = Math.cos(this.playerAimPitch);
    const fwdX = -Math.sin(this.playerYaw) * cosP;
    const fwdY = Math.sin(this.playerAimPitch);
    const fwdZ = -Math.cos(this.playerYaw) * cosP;
    const rightX = Math.cos(this.playerYaw);
    const rightZ = -Math.sin(this.playerYaw);

    const speed = this.playerVel.length();
    const targetFov = this.dashTimer > 0 ? 64 : 56 + Math.min(4, speed * 0.32);
    const nextFov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5.5, dt);
    if (Math.abs(nextFov - this.camera.fov) > 0.02) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    const isGroundMorph = this.animal !== 'butterfly';
    const distBehind = this.mode === 'perch' ? 4.2 : isGroundMorph ? 4.4 + speed * 0.04 : 5.1 + speed * 0.05;
    const desiredCamX = this.playerPos.x - fwdX * distBehind - rightX * 0.8;
    const desiredCamZ = this.playerPos.z - fwdZ * distBehind - rightZ * 0.8;
    const camFloor = groundHeightAt(desiredCamX, desiredCamZ) + 0.85;
    const camHeightOffset = isGroundMorph ? 1.35 : 1.45;
    const desiredCamY = Math.max(
      camFloor,
      this.playerPos.y + camHeightOffset - fwdY * distBehind * 0.65
    );

    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, desiredCamX, 8.5, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, desiredCamY, 7.5, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, desiredCamZ, 8.5, dt);

    if (this.shakeStrength > 0.005) {
      this.shakeStrength = Math.max(0, this.shakeStrength - dt * 1.4);
      this.camPos.x += (Math.random() - 0.5) * this.shakeStrength;
      this.camPos.y += (Math.random() - 0.5) * this.shakeStrength;
    }

    const lookX = this.playerPos.x + fwdX * 8.5 - rightX * 0.6;
    const lookY = this.playerPos.y + (isGroundMorph ? 0.55 : 0.25) + fwdY * 8.5;
    const lookZ = this.playerPos.z + fwdZ * 8.5 - rightZ * 0.6;
    this.camLook.x = THREE.MathUtils.damp(this.camLook.x, lookX, 11.0, dt);
    this.camLook.y = THREE.MathUtils.damp(this.camLook.y, lookY, 11.0, dt);
    this.camLook.z = THREE.MathUtils.damp(this.camLook.z, lookZ, 11.0, dt);

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private pushSnapshot(force: boolean): void {
    if (!force && this.destroyed) return;
    this.lastHudPush = this.simTime;

    const foundCount = this.clearings.filter((c) => c.discovered).length;
    const nextClearing =
      this.clearings.find((c) => !c.discovered) || this.clearings[0];

    const speed = this.mode === 'perch' ? 0 : this.playerVel.length();

    this.onSnapshot({
      animal: this.animal,
      speed,
      energy: this.energy,
      wingHealth: this.wingHealth,
      flutterReady: this.energy > 0.12 && this.mode !== 'down',
      dashCooldown: this.dashCooldown,
      nectar: this.nectarCount,
      totalNectar: this.rings.length,
      snakeScore: this.snakeScore,
      frogScore: this.frogScore,
      waterBreath: this.waterBreath,
      inWater: this.inWater,
      isClimbingTree: this.climbingTree !== null,
      focusedTargetName: this.focusedPlatform
        ? this.focusedPlatform.kind === 'stone'
          ? 'MOSSY STONE'
          : 'LILY PAD'
        : null,
      clearingsFound: foundCount,
      totalClearings: this.clearings.length,
      currentObjective:
        foundCount === this.clearings.length
          ? 'All forest clearings explored!'
          : `Explore ${nextClearing.name} (${foundCount}/${this.clearings.length})`,
      mode: this.mode,
      canPerch: this.mode !== 'perch' && this.findNearestPerch(4.5) !== null,
      headingRad: this.playerYaw,
      timePreset: this.timePreset,
      frogAlert: false,
      marker: {
        visible: false,
        x: 0,
        y: 0,
        label: nextClearing.name,
        distanceMeters: 0,
      },
      toastMessage: this.toastMessage,
      allClearingsDone: foundCount === this.clearings.length,
      pointerLocked: this.pointerLocked,
      mouseAimActive: this.mouseAimActive,
    });
  }

  public dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResizeBound);
    window.removeEventListener('keydown', this.handleKeyDownBound);
    window.removeEventListener('keyup', this.handleKeyUpBound);
    window.removeEventListener('blur', this.handleBlurBound);
    window.removeEventListener('pointermove', this.handlePointerMoveBound);
    window.removeEventListener('pointerup', this.handlePointerUpBound);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChangeBound);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDownBound);
    dom.removeEventListener('webglcontextlost', this.handleContextLostBound);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestoredBound);

    if (document.pointerLockElement === dom && document.exitPointerLock) {
      document.exitPointerLock();
    }

    this.audio.dispose();
    this.textures.dispose();
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
