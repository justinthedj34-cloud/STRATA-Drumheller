import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  ActiveCreatureSummary,
  EraId,
  NearbyPrompt,
  PlayerUpgrades,
  ScannerTargetState,
  SpeciesEntry,
} from '../types/paleo';
import { ERAS, ERA_LIST } from '../data/drumhellerSpecies';
import { AssetCache } from '../engine/AssetCache';
import { ChunkManager } from '../engine/ChunkManager';
import { SmartSpawner } from '../engine/SmartSpawner';
import { getTerrainHeight } from '../engine/TerrainNoise';
import {
  buildExplorerRig,
  buildWorldLandmarks,
  type WorldLandmarks,
} from '../engine/WorldProps';
import { RealAudioEngine } from '../engine/RealAudioEngine';

export interface HudTelemetrySnapshot {
  headingDeg: number;
  stamina: number; // 0..1
  elevationMeters: number;
  isUnderwater: boolean;
  isDroneMode: boolean;
  isScanning: boolean;
  scannerTarget: ScannerTargetState | null;
  nearbyPrompt: NearbyPrompt | null;
  compassCreatures: ActiveCreatureSummary[];
  pointerLocked: boolean;
  playerCoords: [number, number];
}

export interface GameCanvasHandle {
  spawnSpeciesNearPlayer: (species: SpeciesEntry) => { ok: boolean; message: string };
  triggerAcousticLure: () => number;
  toggleDroneMode: () => void;
  setScanningButton: (active: boolean) => void;
  triggerInteract: () => void;
}

interface GameCanvasProps {
  era: EraId;
  speciesCatalog: SpeciesEntry[];
  scannedIds: string[];
  excavatedFossilIds: string[];
  upgrades: PlayerUpgrades;
  timeOfDay: number; // 0..24
  autoTimeCycle: boolean;
  modalOpen: boolean;
  onHudUpdate: (snapshot: HudTelemetrySnapshot) => void;
  onSpeciesScanned: (species: SpeciesEntry) => void;
  onFossilExcavated: (fossilId: string) => void;
  onCrashBeaconInspected: () => void;
  onPortalTriggered: (nextEra: EraId) => void;
  onToast: (message: string) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

// Reusable scratch math objects (zero per-frame GC)
const _projVec = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _lurePos = new THREE.Vector3();

export const GameCanvas = forwardRef<GameCanvasHandle, GameCanvasProps>(
  function GameCanvas(props, ref) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [contextLost, setContextLost] = useState(false);

    // Keep latest props in refs so the Three.js loop never tears down on UI updates
    const propsRef = useRef(props);
    propsRef.current = props;

    const engineRef = useRef<{
      spawner: SmartSpawner | null;
      chunks: ChunkManager | null;
      landmarks: WorldLandmarks | null;
      scene: THREE.Scene | null;
      playerPos: THREE.Vector3;
      playerYaw: number;
      cameraYaw: number;
      cameraPitch: number;
      droneMode: boolean;
      buttonScanning: boolean;
      lureRing: THREE.Mesh | null;
      lureTimer: number;
      interactFn: () => void;
      switchEraFn: (era: EraId) => void;
    }>({
      spawner: null,
      chunks: null,
      landmarks: null,
      scene: null,
      playerPos: new THREE.Vector3(0, 4.5, 4),
      playerYaw: Math.PI,
      cameraYaw: Math.PI,
      cameraPitch: 0.22,
      droneMode: false,
      buttonScanning: false,
      lureRing: null,
      lureTimer: 0,
      interactFn: () => {},
      switchEraFn: () => {},
    });

    useImperativeHandle(ref, () => ({
      spawnSpeciesNearPlayer: (species: SpeciesEntry) => {
        const eng = engineRef.current;
        if (!eng.spawner) {
          return { ok: false, message: 'World renderer still initializing.' };
        }
        return eng.spawner.spawnSpeciesNearPlayer(
          species,
          eng.playerPos,
          eng.cameraYaw,
        );
      },
      triggerAcousticLure: () => {
        const eng = engineRef.current;
        if (!eng.spawner) return 0;
        RealAudioEngine.unlock();
        RealAudioEngine.playSfx('sfx:lure');
        eng.lureTimer = 2.0;
        if (eng.lureRing) {
          eng.lureRing.position.copy(eng.playerPos);
          eng.lureRing.position.y += 0.25;
          eng.lureRing.scale.setScalar(1);
          eng.lureRing.visible = true;
        }
        _lurePos.copy(eng.playerPos);
        return eng.spawner.triggerAcousticLure(_lurePos);
      },
      toggleDroneMode: () => {
        const eng = engineRef.current;
        if (!propsRef.current.upgrades.drone_cam) {
          propsRef.current.onToast('Unlock Aerial Survey Drone in Upgrades [U] first.');
          return;
        }
        eng.droneMode = !eng.droneMode;
        propsRef.current.onToast(
          eng.droneMode ? 'Aerial Survey Drone deployed.' : 'Returned to Explorer view.',
        );
      },
      setScanningButton: (active: boolean) => {
        engineRef.current.buttonScanning = active;
      },
      triggerInteract: () => {
        engineRef.current.interactFn();
      },
    }));

    // Sync species catalog updates into spawner
    useEffect(() => {
      engineRef.current.spawner?.setCatalog(props.speciesCatalog);
    }, [props.speciesCatalog]);

    // Sync era switches by cleanly flushing & disposing previous formation
    const prevEraRef = useRef<EraId>(props.era);
    useEffect(() => {
      if (prevEraRef.current !== props.era) {
        prevEraRef.current = props.era;
        engineRef.current.switchEraFn(props.era);
      }
    }, [props.era]);

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareWebGL();
      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
      );
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setSize(container.clientWidth, container.clientHeight);
      container.appendChild(renderer.domElement);

      AssetCache.setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());

      const onCtxLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const onCtxRestored = () => {
        setContextLost(false);
      };
      renderer.domElement.addEventListener('webglcontextlost', onCtxLost);
      renderer.domElement.addEventListener('webglcontextrestored', onCtxRestored);

      const scene = new THREE.Scene();
      engineRef.current.scene = scene;

      // Mandatory PMREM studio environment for crisp PBR reflections (beaks, eyes, water, crashed fuselage)
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(
        60,
        container.clientWidth / Math.max(1, container.clientHeight),
        0.15,
        420,
      );

      // Stylized procedural sky dome (gradient zenith -> horizon + sun disc)
      const skyUniforms = {
        uTopColor: { value: new THREE.Color(ERAS[propsRef.current.era].skyTopColor) },
        uHorizonColor: {
          value: new THREE.Color(ERAS[propsRef.current.era].skyHorizonColor),
        },
        uSunDir: { value: new THREE.Vector3(0.4, 0.55, -0.7).normalize() },
      };
      const skyGeo = new THREE.SphereGeometry(320, 24, 16);
      const skyMat = new THREE.ShaderMaterial({
        uniforms: skyUniforms,
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uTopColor;
          uniform vec3 uHorizonColor;
          uniform vec3 uSunDir;
          varying vec3 vDir;
          void main() {
            float h = clamp(vDir.y * 1.15 + 0.08, 0.0, 1.0);
            vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.65));
            float sunDot = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
            col += vec3(1.0, 0.9, 0.68) * pow(sunDot, 96.0) * 0.95;
            col += vec3(1.0, 0.82, 0.55) * pow(sunDot, 12.0) * 0.16;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      const skyDome = new THREE.Mesh(skyGeo, skyMat);
      scene.add(skyDome);

      // Warm directional sun key + cool hemisphere fill
      const hemiLight = new THREE.HemisphereLight(
        ERAS[propsRef.current.era].hemiSkyColor,
        ERAS[propsRef.current.era].hemiGroundColor,
        0.85,
      );
      scene.add(hemiLight);

      const sunLight = new THREE.DirectionalLight(
        ERAS[propsRef.current.era].sunColor,
        2.1,
      );
      sunLight.castShadow = !isSoftwareGl;
      sunLight.shadow.mapSize.width = 2048;
      sunLight.shadow.mapSize.height = 2048;
      const sd = 48;
      sunLight.shadow.camera.left = -sd;
      sunLight.shadow.camera.right = sd;
      sunLight.shadow.camera.top = sd;
      sunLight.shadow.camera.bottom = -sd;
      sunLight.shadow.camera.near = 2;
      sunLight.shadow.camera.far = 160;
      sunLight.shadow.bias = -0.0005;
      sunLight.shadow.normalBias = 0.03;
      scene.add(sunLight);
      scene.add(sunLight.target);

      // Floating canyon dust motes / marine plankton particles
      const dustCount = 260;
      const dustPos = new Float32Array(dustCount * 3);
      for (let i = 0; i < dustCount; i++) {
        dustPos[i * 3] = (Math.random() - 0.5) * 65;
        dustPos[i * 3 + 1] = Math.random() * 18;
        dustPos[i * 3 + 2] = (Math.random() - 0.5) * 65;
      }
      const dustGeo = new THREE.BufferGeometry();
      dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
      const dustMat = new THREE.PointsMaterial({
        color: '#f5dfc0',
        size: 0.16,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      const dustPoints = new THREE.Points(dustGeo, dustMat);
      scene.add(dustPoints);

      // Expanding acoustic lure pulse ring
      const lureGeo = new THREE.RingGeometry(0.8, 1.15, 32);
      lureGeo.rotateX(-Math.PI / 2);
      const lureMat = new THREE.MeshBasicMaterial({
        color: '#eab354',
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const lureRing = new THREE.Mesh(lureGeo, lureMat);
      lureRing.visible = false;
      scene.add(lureRing);
      engineRef.current.lureRing = lureRing;

      // Explorer character rig
      const explorer = buildExplorerRig();
      scene.add(explorer.root);

      // ChunkManager, WorldLandmarks, SmartSpawner
      const initEra = propsRef.current.era;
      const chunks = new ChunkManager(
        scene,
        initEra,
        propsRef.current.excavatedFossilIds,
      );
      const spawner = new SmartSpawner(scene, initEra, propsRef.current.speciesCatalog);
      engineRef.current.chunks = chunks;
      engineRef.current.spawner = spawner;

      const applyEraAtmosphere = (eraId: EraId) => {
        const cfg = ERAS[eraId];
        scene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity);
        scene.background = new THREE.Color(cfg.fogColor);
        skyUniforms.uTopColor.value.set(cfg.skyTopColor);
        skyUniforms.uHorizonColor.value.set(cfg.skyHorizonColor);
        hemiLight.color.set(cfg.hemiSkyColor);
        hemiLight.groundColor.set(cfg.hemiGroundColor);
        sunLight.color.set(cfg.sunColor);
        dustMat.color.set(eraId === 'bearpaw_sea' ? '#9be0eb' : '#f5dfc0');
      };

      const mountEraWorld = (eraId: EraId) => {
        if (engineRef.current.landmarks) {
          scene.remove(engineRef.current.landmarks.root);
          engineRef.current.landmarks.dispose();
          engineRef.current.landmarks = null;
        }
        applyEraAtmosphere(eraId);
        chunks.setEra(eraId, propsRef.current.excavatedFossilIds);
        spawner.setEra(eraId);

        const spawnX = 0;
        const spawnZ = 4;
        const spawnY = Math.max(
          getTerrainHeight(eraId, spawnX, spawnZ),
          ERAS[eraId].waterLevel + 0.1,
        );
        engineRef.current.playerPos.set(spawnX, spawnY, spawnZ);
        engineRef.current.playerYaw = Math.PI;
        engineRef.current.cameraYaw = Math.PI;
        engineRef.current.cameraPitch = 0.22;
        explorer.root.position.copy(engineRef.current.playerPos);

        const lm = buildWorldLandmarks(eraId);
        scene.add(lm.root);
        engineRef.current.landmarks = lm;

        chunks.update(spawnX, spawnZ);
        spawner.seedInitialFauna(engineRef.current.playerPos);
        RealAudioEngine.startBiomeAmbience(eraId);
      };

      engineRef.current.switchEraFn = mountEraWorld;
      mountEraWorld(initEra);

      // Player physics & controls state
      const keys = new Set<string>();
      let velocityY = 0;
      let onGround = true;
      let stamina = 1.0;
      let walkCycle = 0;
      let cameraDist = 7.4;
      let isDragging = false;
      let isRightScanning = false;
      let lastPointerX = 0;
      let lastPointerY = 0;
      let pointerLocked = false;
      let scanUid: string | null = null;
      let scanProgress = 0;
      let activeTimeOfDay = propsRef.current.timeOfDay;
      let footstepTimer = 0;
      let hudThrottle = 0;

      // Contextual [F] Interaction Handler (Fossil Excavation / Crash Beacon / Strata Portal)
      const handleInteract = () => {
        const eng = engineRef.current;
        const eraId = propsRef.current.era;
        const pPos = eng.playerPos;

        // 1. Check nearby unexcavated fossil outcrop
        const fossil = chunks.getNearbyFossil(pPos, 5.2);
        if (fossil && !fossil.excavated) {
          chunks.markFossilExcavated(fossil.id);
          RealAudioEngine.unlock();
          RealAudioEngine.playSfx('sfx:excavate');
          propsRef.current.onFossilExcavated(fossil.id);
          return;
        }

        // 2. Check crash site beacon
        if (
          eng.landmarks?.crashBeaconPos &&
          eng.landmarks.crashBeaconPos.distanceTo(pPos) < 5.5
        ) {
          propsRef.current.onCrashBeaconInspected();
          return;
        }

        // 3. Check Strata Rift Portal
        if (
          eng.landmarks &&
          eng.landmarks.portalPos.distanceTo(pPos) < 6.0
        ) {
          const idx = ERA_LIST.findIndex((e) => e.id === eraId);
          const next = ERA_LIST[(idx + 1) % ERA_LIST.length];
          propsRef.current.onPortalTriggered(next.id);
        }
      };
      engineRef.current.interactFn = handleInteract;

      // Input event listeners
      const onKeyDown = (e: KeyboardEvent) => {
        if (propsRef.current.modalOpen) return;
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;

        RealAudioEngine.unlock();
        const code = e.code;
        keys.add(code);

        if (code === 'KeyF') {
          handleInteract();
        } else if (code === 'KeyQ') {
          if (propsRef.current.upgrades.acoustic_lure) {
            const eng = engineRef.current;
            RealAudioEngine.playSfx('sfx:lure');
            eng.lureTimer = 2.0;
            if (eng.lureRing) {
              eng.lureRing.position.copy(eng.playerPos);
              eng.lureRing.position.y += 0.25;
              eng.lureRing.scale.setScalar(1);
              eng.lureRing.visible = true;
            }
            const count = spawner.triggerAcousticLure(eng.playerPos);
            propsRef.current.onToast(
              count > 0
                ? `Acoustic Call Lure emitted — ${count} nearby fauna responding.`
                : 'Acoustic Call Lure emitted across the valley.',
            );
          } else {
            propsRef.current.onToast('Unlock Bio-Acoustic Call Lure in Upgrades [U].');
          }
        } else if (code === 'KeyV') {
          if (propsRef.current.upgrades.drone_cam) {
            engineRef.current.droneMode = !engineRef.current.droneMode;
            propsRef.current.onToast(
              engineRef.current.droneMode
                ? 'Aerial Survey Drone deployed.'
                : 'Returned to Explorer view.',
            );
          } else {
            propsRef.current.onToast('Unlock Aerial Survey Drone in Upgrades [U].');
          }
        }
      };

      const onKeyUp = (e: KeyboardEvent) => {
        keys.delete(e.code);
      };

      const onPointerDown = (e: PointerEvent) => {
        if (propsRef.current.modalOpen) return;
        RealAudioEngine.unlock();
        if (e.button === 2) {
          isRightScanning = true;
        }
        isDragging = true;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
      };

      const onPointerUp = (e: PointerEvent) => {
        if (e.button === 2) {
          isRightScanning = false;
        }
        isDragging = false;
      };

      const onPointerMove = (e: PointerEvent) => {
        if (propsRef.current.modalOpen) return;
        if (document.pointerLockElement === renderer.domElement) {
          engineRef.current.cameraYaw -= e.movementX * 0.0026;
          engineRef.current.cameraPitch = THREE.MathUtils.clamp(
            engineRef.current.cameraPitch + e.movementY * 0.0024,
            -0.35,
            1.15,
          );
        } else if (isDragging) {
          const dx = e.clientX - lastPointerX;
          const dy = e.clientY - lastPointerY;
          lastPointerX = e.clientX;
          lastPointerY = e.clientY;
          engineRef.current.cameraYaw -= dx * 0.0055;
          engineRef.current.cameraPitch = THREE.MathUtils.clamp(
            engineRef.current.cameraPitch + dy * 0.0045,
            -0.35,
            1.15,
          );
        }
      };

      const onDoubleClick = () => {
        if (propsRef.current.modalOpen) return;
        try {
          if (document.pointerLockElement === renderer.domElement) {
            document.exitPointerLock();
          } else {
            renderer.domElement.requestPointerLock?.();
          }
        } catch {
          // Pointer lock optional; drag-orbit always works
        }
      };

      const onPointerLockChange = () => {
        pointerLocked = document.pointerLockElement === renderer.domElement;
      };

      const onWheel = (e: WheelEvent) => {
        if (propsRef.current.modalOpen) return;
        cameraDist = THREE.MathUtils.clamp(cameraDist + e.deltaY * 0.008, 3.2, 22);
      };

      const onContextMenu = (e: MouseEvent) => e.preventDefault();

      const onResize = () => {
        if (!container) return;
        const w = container.clientWidth;
        const h = Math.max(1, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('resize', onResize);
      document.addEventListener('pointerlockchange', onPointerLockChange);
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('dblclick', onDoubleClick);
      renderer.domElement.addEventListener('wheel', onWheel, { passive: true });
      renderer.domElement.addEventListener('contextmenu', onContextMenu);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // Main game loop (GPU: requestAnimationFrame; Software WebGL: afterDraw fence pacing)
      const clock = new THREE.Clock();
      let frameId = 0;
      let disposed = false;

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      const tick = () => {
        if (disposed) return;
        const dt = Math.min(clock.getDelta(), 0.08);
        const elapsed = clock.getElapsedTime();
        const eng = engineRef.current;
        const curProps = propsRef.current;
        const eraId = curProps.era;
        const cfg = ERAS[eraId];

        // 1. Dynamic Time-of-Day lighting arc
        if (curProps.autoTimeCycle) {
          activeTimeOfDay = (activeTimeOfDay + dt * 0.08) % 24;
        } else {
          activeTimeOfDay = curProps.timeOfDay;
        }
        const sunAngle = ((activeTimeOfDay - 6) / 12) * Math.PI;
        const sunElev = Math.sin(sunAngle);
        const sunAzim = Math.cos(sunAngle);
        skyUniforms.uSunDir.value
          .set(sunAzim * 0.85, Math.max(0.08, sunElev), -0.52)
          .normalize();

        sunLight.position.set(
          eng.playerPos.x + skyUniforms.uSunDir.value.x * 65,
          eng.playerPos.y + Math.max(12, skyUniforms.uSunDir.value.y * 75),
          eng.playerPos.z + skyUniforms.uSunDir.value.z * 65,
        );
        sunLight.target.position.copy(eng.playerPos);
        sunLight.target.updateMatrixWorld();
        const daylight = THREE.MathUtils.clamp(sunElev * 1.4 + 0.35, 0.25, 1.0);
        sunLight.intensity = 0.6 + daylight * 1.85;
        hemiLight.intensity = 0.35 + daylight * 0.55;

        // Keep sky dome & canyon dust centered on player
        skyDome.position.copy(eng.playerPos);
        dustPoints.position.set(
          eng.playerPos.x + Math.sin(elapsed * 0.15) * 2,
          eng.playerPos.y,
          eng.playerPos.z + Math.cos(elapsed * 0.12) * 2,
        );

        // Animate foliage wind sway
        AssetCache.updateWind(elapsed);

        // Animate crash-site smoke & strata portal ring
        if (eng.landmarks) {
          eng.landmarks.portalRing.rotation.z = elapsed * 0.85;
          if (eng.landmarks.beaconLight) {
            eng.landmarks.beaconLight.rotation.y = elapsed * 1.8;
          }
          for (const puff of eng.landmarks.smokePuffs) {
            const t = (elapsed * 0.22 + (puff.userData.offset as number)) % 1;
            puff.position.y = 1.4 + t * 5.8;
            puff.position.x = 0.3 + Math.sin(elapsed + t * 4) * 0.65;
            puff.scale.setScalar(0.55 + t * 1.35);
          }
        }

        // Animate expanding Acoustic Call Lure ring
        if (eng.lureTimer > 0 && eng.lureRing) {
          eng.lureTimer -= dt;
          const progress = 1 - Math.max(0, eng.lureTimer / 2.0);
          eng.lureRing.scale.setScalar(1 + progress * 34);
          (eng.lureRing.material as THREE.MeshBasicMaterial).opacity =
            (1 - progress) * 0.7;
          if (eng.lureTimer <= 0) {
            eng.lureRing.visible = false;
          }
        }

        // 2. Player Movement, Sprint, Jump & Swimming Physics
        let moveF = 0;
        let moveR = 0;
        if (!curProps.modalOpen) {
          if (keys.has('KeyW') || keys.has('ArrowUp')) moveF += 1;
          if (keys.has('KeyS') || keys.has('ArrowDown')) moveF -= 1;
          if (keys.has('KeyD') || keys.has('ArrowRight')) moveR += 1;
          if (keys.has('KeyA') || keys.has('ArrowLeft')) moveR -= 1;
        }

        const isMoving = moveF !== 0 || moveR !== 0;
        const wantsSprint =
          (keys.has('ShiftLeft') || keys.has('ShiftRight')) &&
          isMoving &&
          stamina > 0.05;

        const bootsBoost = curProps.upgrades.scout_boots ? 1.35 : 1.0;
        const moveSpeed = (wantsSprint ? 10.6 : 6.2) * bootsBoost * (eng.droneMode ? 1.6 : 1);

        if (wantsSprint && !eng.droneMode) {
          stamina = Math.max(0, stamina - dt * (curProps.upgrades.scout_boots ? 0.16 : 0.24));
        } else {
          stamina = Math.min(1, stamina + dt * 0.28);
        }

        const forwardX = Math.sin(eng.cameraYaw);
        const forwardZ = Math.cos(eng.cameraYaw);
        const rightX = -Math.cos(eng.cameraYaw);
        const rightZ = Math.sin(eng.cameraYaw);

        if (isMoving) {
          let vx = forwardX * moveF + rightX * moveR;
          let vz = forwardZ * moveF + rightZ * moveR;
          const len = Math.hypot(vx, vz) || 1;
          vx /= len;
          vz /= len;

          eng.playerPos.x += vx * moveSpeed * dt;
          eng.playerPos.z += vz * moveSpeed * dt;

          const desiredYaw = Math.atan2(vx, vz);
          const diff = Math.atan2(
            Math.sin(desiredYaw - eng.playerYaw),
            Math.cos(desiredYaw - eng.playerYaw),
          );
          eng.playerYaw += diff * Math.min(1, dt * 11);

          walkCycle += dt * (wantsSprint ? 13 : 8.5);
          footstepTimer -= dt;
          if (footstepTimer <= 0 && onGround && eng.playerPos.y > cfg.waterLevel) {
            footstepTimer = wantsSprint ? 0.3 : 0.48;
            RealAudioEngine.playSfx('sfx:footstep');
          }
        }

        const groundY = getTerrainHeight(eraId, eng.playerPos.x, eng.playerPos.z);
        const inWater = eng.playerPos.y < cfg.waterLevel - 0.35;

        if (!curProps.modalOpen && keys.has('Space')) {
          if (onGround) {
            velocityY = 7.4;
            onGround = false;
          } else if (inWater) {
            velocityY = 3.6;
          }
        }

        if (inWater) {
          velocityY = THREE.MathUtils.damp(velocityY, -0.45, 5, dt);
        } else {
          velocityY -= 19.5 * dt;
        }
        eng.playerPos.y += velocityY * dt;

        if (eng.playerPos.y <= groundY) {
          eng.playerPos.y = groundY;
          velocityY = 0;
          onGround = true;
        } else {
          onGround = false;
        }

        // Update Explorer rig pose & animation
        explorer.root.position.copy(eng.playerPos);
        explorer.root.rotation.y = eng.playerYaw;
        const swing = isMoving ? Math.sin(walkCycle) * (wantsSprint ? 0.72 : 0.45) : 0;
        explorer.legL.rotation.x = THREE.MathUtils.damp(explorer.legL.rotation.x, swing, 12, dt);
        explorer.legR.rotation.x = THREE.MathUtils.damp(explorer.legR.rotation.x, -swing, 12, dt);
        explorer.armL.rotation.x = THREE.MathUtils.damp(explorer.armL.rotation.x, -swing * 0.7, 12, dt);

        const isScanning =
          !curProps.modalOpen &&
          (keys.has('KeyE') || isRightScanning || eng.buttonScanning);

        explorer.armR.rotation.x = THREE.MathUtils.damp(
          explorer.armR.rotation.x,
          isScanning ? -1.15 : swing * 0.7,
          14,
          dt,
        );
        explorer.scannerBeam.visible = isScanning && !eng.droneMode;
        if (isScanning) {
          eng.playerYaw = THREE.MathUtils.damp(eng.playerYaw, eng.cameraYaw, 10, dt);
        }

        // 3. Smooth Follow Camera (or Aerial Survey Drone Cam)
        if (eng.droneMode) {
          _camDesired.set(
            eng.playerPos.x - forwardX * 18,
            eng.playerPos.y + 24,
            eng.playerPos.z - forwardZ * 18,
          );
          _camLook.set(
            eng.playerPos.x + forwardX * 10,
            eng.playerPos.y + 1.5,
            eng.playerPos.z + forwardZ * 10,
          );
        } else {
          const horiz = Math.cos(eng.cameraPitch) * cameraDist;
          const vert = Math.sin(eng.cameraPitch) * cameraDist + 2.2;
          _camDesired.set(
            eng.playerPos.x - forwardX * horiz,
            eng.playerPos.y + vert,
            eng.playerPos.z - forwardZ * horiz,
          );
          const camGround = getTerrainHeight(eraId, _camDesired.x, _camDesired.z) + 0.85;
          if (_camDesired.y < camGround) _camDesired.y = camGround;
          _camLook.set(
            eng.playerPos.x + forwardX * 4,
            eng.playerPos.y + 1.55,
            eng.playerPos.z + forwardZ * 4,
          );
        }

        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camDesired.x, 9, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camDesired.y, 9, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camDesired.z, 9, dt);
        camera.lookAt(_camLook);

        // 4. Stream chunks & update SmartSpawner AI
        chunks.update(eng.playerPos.x, eng.playerPos.z);
        spawner.update(dt, eng.playerPos, eng.cameraYaw, wantsSprint);

        // 5. Holographic Bio-Scanner target lock
        let scannerTarget: ScannerTargetState | null = null;
        if (isScanning) {
          const maxRange = curProps.upgrades.long_scanner ? 55 : 28;
          const lockDuration = curProps.upgrades.long_scanner ? 0.9 : 1.5;
          let bestScore = Infinity;
          let bestCreature = null as ReturnType<SmartSpawner['getCreatures']>[number] | null;
          let bestScreenX = 0.5;
          let bestScreenY = 0.5;

          for (const c of spawner.getCreatures()) {
            const dist = c.rig.root.position.distanceTo(eng.playerPos);
            if (dist > maxRange) continue;
            _projVec.copy(c.rig.root.position);
            _projVec.y += c.rig.heightMeters * 0.55;
            _projVec.project(camera);
            if (_projVec.z > 1 || _projVec.z < -1) continue;
            const centerDist = Math.hypot(_projVec.x, _projVec.y);
            if (centerDist < 0.52) {
              const score = centerDist * 20 + dist * 0.25;
              if (score < bestScore) {
                bestScore = score;
                bestCreature = c;
                bestScreenX = (_projVec.x + 1) * 0.5;
                bestScreenY = (1 - _projVec.y) * 0.5;
              }
            }
          }

          if (bestCreature) {
            if (scanUid !== bestCreature.uid) {
              scanUid = bestCreature.uid;
              scanProgress = 0;
            }
            const alreadyScanned = curProps.scannedIds.includes(bestCreature.species.id);
            scanProgress = Math.min(1, scanProgress + dt / lockDuration);
            scannerTarget = {
              uid: bestCreature.uid,
              species: bestCreature.species,
              distance: bestCreature.rig.root.position.distanceTo(eng.playerPos),
              progress: scanProgress,
              alreadyScanned,
              screenX: bestScreenX,
              screenY: bestScreenY,
            };

            if (scanProgress >= 1) {
              curProps.onSpeciesScanned(bestCreature.species);
              scanProgress = 0;
              scanUid = null;
            }
          } else {
            scanUid = null;
            scanProgress = 0;
          }
        } else {
          scanUid = null;
          scanProgress = 0;
        }

        // 6. Render frame
        renderer.render(scene, camera);

        // 7. Throttled HUD telemetry snapshot (~12 Hz so React never bottlenecks 60 FPS WebGL)
        hudThrottle += dt;
        if (hudThrottle >= 0.08) {
          hudThrottle = 0;
          let nearbyPrompt: NearbyPrompt | null = null;
          const fossil = chunks.getNearbyFossil(eng.playerPos, 5.2);
          if (fossil && !fossil.excavated) {
            nearbyPrompt = {
              type: 'fossil',
              label: 'Excavate Amber Outcrop',
              sublabel: 'Press [F] to run excavation pulse',
              distance: fossil.position.distanceTo(eng.playerPos),
              id: fossil.id,
            };
          } else if (
            eng.landmarks?.crashBeaconPos &&
            eng.landmarks.crashBeaconPos.distanceTo(eng.playerPos) < 5.5
          ) {
            nearbyPrompt = {
              type: 'crash_beacon',
              label: 'Inspect Emergency Flight Beacon',
              sublabel: 'Press [F] to recover Drumheller field logs',
              distance: eng.landmarks.crashBeaconPos.distanceTo(eng.playerPos),
              id: 'crash_beacon',
            };
          } else if (
            eng.landmarks &&
            eng.landmarks.portalPos.distanceTo(eng.playerPos) < 6.2
          ) {
            const idx = ERA_LIST.findIndex((e) => e.id === eraId);
            const nextEra = ERA_LIST[(idx + 1) % ERA_LIST.length];
            nearbyPrompt = {
              type: 'portal',
              label: `Enter Strata Rift → ${nextEra.name}`,
              sublabel: `Press [F] to traverse to ${nextEra.period}`,
              distance: eng.landmarks.portalPos.distanceTo(eng.playerPos),
              id: 'strata_portal',
              targetEra: nextEra.id,
            };
          }

          const scannedSet = new Set(curProps.scannedIds);
          const headingDeg =
            ((THREE.MathUtils.radToDeg(eng.cameraYaw) % 360) + 360) % 360;

          curProps.onHudUpdate({
            headingDeg,
            stamina,
            elevationMeters: Math.round(eng.playerPos.y * 10) / 10,
            isUnderwater: inWater,
            isDroneMode: eng.droneMode,
            isScanning,
            scannerTarget,
            nearbyPrompt,
            compassCreatures: spawner.getCompassSummaries(
              eng.playerPos,
              eng.cameraYaw,
              scannedSet,
            ),
            pointerLocked,
            playerCoords: [
              Math.round(eng.playerPos.x),
              Math.round(eng.playerPos.z),
            ],
          });
        }

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      frameId = requestAnimationFrame(tick);

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);

        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('resize', onResize);
        document.removeEventListener('pointerlockchange', onPointerLockChange);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('dblclick', onDoubleClick);
        renderer.domElement.removeEventListener('wheel', onWheel);
        renderer.domElement.removeEventListener('contextmenu', onContextMenu);
        renderer.domElement.removeEventListener('webglcontextlost', onCtxLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onCtxRestored);

        spawner.clearAll();
        chunks.disposeAll();
        explorer.dispose();
        if (engineRef.current.landmarks) {
          engineRef.current.landmarks.dispose();
        }
        skyGeo.dispose();
        skyMat.dispose();
        dustGeo.dispose();
        dustMat.dispose();
        lureGeo.dispose();
        lureMat.dispose();
        envRT.dispose();
        AssetCache.disposeAll();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }, []);

    return (
      <div className="relative w-full h-full">
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
        {contextLost && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0f0d0b]/95 text-[#f5f0e6] z-30">
            <div className="max-w-sm text-center space-y-2 p-6 border border-white/10 rounded-lg bg-[#171411]">
              <h2 className="font-display text-lg font-semibold">
                Graphics Context Paused
              </h2>
              <p className="text-sm text-[#a89f91]">
                WebGL is recovering after a browser graphics reset. Your expedition
                progress is safely preserved.
              </p>
            </div>
          </div>
        )}
      </div>
    );
  },
);
