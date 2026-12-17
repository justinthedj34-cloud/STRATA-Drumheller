import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { CreatureAnimState, SpeciesEntry } from '../types/paleo';
import {
  createCreatureRig,
  disposeCreatureRig,
  type CreatureRig,
} from '../engine/BlockbenchPBRFactory';
import {
  createAnimBlendState,
  updateCreatureAnimation,
} from '../engine/CreatureAnimator';
import { buildExplorerRig } from '../engine/WorldProps';

interface CreaturePreview3DProps {
  species: SpeciesEntry;
  animState: CreatureAnimState;
  showHumanScale: boolean;
  autoRotate?: boolean;
}

function detectSoftwareGl(): boolean {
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

export function CreaturePreview3D({
  species,
  animState,
  showHumanScale,
  autoRotate = true,
}: CreaturePreview3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animStateRef = useRef(animState);
  animStateRef.current = animState;
  const showHumanRef = useRef(showHumanScale);
  showHumanRef.current = showHumanScale;
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, Math.max(1, container.clientHeight));
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#14110e');

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.05,
      200,
    );

    // 3-point museum turntable lighting (Warm Key + Cool Fill + Rim)
    const hemi = new THREE.HemisphereLight('#b5cde0', '#4a3a2a', 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#ffe4bc', 2.0);
    keyLight.position.set(8, 12, 8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#6eb5c9', 0.85);
    rimLight.position.set(-8, 6, -9);
    scene.add(rimLight);

    // Build species Blockbench PBR rig
    const rig: CreatureRig = createCreatureRig(species);
    scene.add(rig.root);

    // Measure bounding box to auto-frame tiny trilobites (0.35m) AND giant sauropods (24m)
    rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig.root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const radius = Math.max(0.55, size.length() * 0.55);

    // Museum sandstone pedestal disc
    const discRadius = Math.max(1.2, Math.max(size.x, size.z) * 0.78);
    const pedestalGeo = new THREE.CylinderGeometry(discRadius, discRadius * 1.08, 0.14, 32);
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: species.habitat === 'aquatic' ? '#1c3238' : '#29221c',
      roughness: 0.88,
      metalness: 0.08,
    });
    const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestal.position.y = -0.07;
    pedestal.receiveShadow = true;
    scene.add(pedestal);

    // Subtle radial meter grid ring
    const ringGeo = new THREE.RingGeometry(discRadius * 0.94, discRadius * 0.98, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#d9822b',
      transparent: true,
      opacity: 0.4,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = 0.01;
    scene.add(ringMesh);

    // Optional 1.75m Paleontologist Human Scale Reference
    const human = buildExplorerRig();
    human.root.position.set(Math.max(1.0, size.x * 0.72 + 0.85), 0, 0.35);
    human.root.rotation.y = -0.35;
    human.root.visible = showHumanRef.current;
    scene.add(human.root);

    // Interactive orbit state
    let yaw = 0.68;
    let pitch = 0.24;
    let dist = radius * 2.25;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      yaw -= dx * 0.008;
      pitch = THREE.MathUtils.clamp(pitch + dy * 0.007, -0.25, 1.15);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      dist = THREE.MathUtils.clamp(dist * (1 + e.deltaY * 0.001), radius * 1.15, radius * 4.5);
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointermove', onMove);
    dom.addEventListener('wheel', onWheel, { passive: false });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    const anim = createAnimBlendState();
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
      if (autoRotateRef.current && !dragging) {
        yaw += dt * 0.35;
      }

      human.root.visible = showHumanRef.current;

      const targetAnim =
        species.habitat === 'aquatic' && animStateRef.current === 'walk'
          ? 'swim'
          : species.habitat === 'aerial' && animStateRef.current === 'walk'
            ? 'soar'
            : animStateRef.current;

      updateCreatureAnimation(rig, anim, targetAnim, dt, 1);

      const focusY = Math.max(0.25, center.y);
      camera.position.set(
        Math.sin(yaw) * Math.cos(pitch) * dist,
        focusY + Math.sin(pitch) * dist,
        Math.cos(yaw) * Math.cos(pitch) * dist,
      );
      camera.lookAt(0, focusY, 0);
      renderer.render(scene, camera);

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
      ro.disconnect();
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointermove', onMove);
      dom.removeEventListener('wheel', onWheel);

      disposeCreatureRig(rig);
      human.dispose();
      pedestalGeo.dispose();
      pedestalMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      envRT.dispose();
      renderer.dispose();
      if (dom.parentNode === container) {
        container.removeChild(dom);
      }
    };
  }, [species]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full cursor-grab active:cursor-grabbing rounded-lg overflow-hidden bg-[#14110e]"
    />
  );
}
