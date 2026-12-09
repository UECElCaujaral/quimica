import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Cpu, RotateCcw, ArrowLeft } from 'lucide-react';
import { ELEMENT_BY_SYMBOL } from '../data/periodicTable';
import type {
  ApparatusType,
  ChemistryScenario,
  MoleculeSpec,
  PerformanceMode,
  PeriodicElement,
} from '../types/chemistry';

interface ChemistryViewport3DProps {
  scenario: ChemistryScenario;
  inspectedElement: PeriodicElement | null;
  onExitElementInspect: () => void;
  progress: number;
  isPlaying: boolean;
  performanceMode: PerformanceMode;
  onTogglePerformanceMode: () => void;
}

// Module-scope reusable math objects for zero-GC render loop
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _scaleVec = new THREE.Vector3(1, 1, 1);

const DEFAULT_ELEMENT_RADII: Record<string, number> = {
  H: 0.22,
  He: 0.24,
  C: 0.34,
  N: 0.32,
  O: 0.32,
  F: 0.28,
  Na: 0.42,
  Mg: 0.39,
  Al: 0.38,
  Si: 0.37,
  P: 0.36,
  S: 0.36,
  Cl: 0.38,
  K: 0.46,
  Ca: 0.43,
  Fe: 0.38,
  Cu: 0.38,
  Zn: 0.38,
  Br: 0.4,
  I: 0.43,
};

function getAtomColor(symbol: string, explicitColor?: string): string {
  if (explicitColor) return explicitColor;
  return ELEMENT_BY_SYMBOL[symbol]?.cpkHex ?? '#94a3b8';
}

function getAtomRadius(symbol: string, explicitRadius?: number): number {
  if (explicitRadius) return explicitRadius;
  return DEFAULT_ELEMENT_RADII[symbol] ?? 0.34;
}

function createBenchGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#11192b';
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 1.5;
    const step = 32;
    for (let i = 0; i <= 512; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, 508, 508);

    // Subtle concentric calibration circles
    ctx.beginPath();
    ctx.arc(256, 256, 175, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
    grad.addColorStop(0, 'rgba(2, 6, 23, 0.72)');
    grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.28)');
    grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function disposeObjectTree(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.InstancedMesh) {
      if (obj.geometry && !obj.userData.sharedGeometry) {
        obj.geometry.dispose();
      }
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else if (obj.material && !obj.userData.sharedMaterial) {
        obj.material.dispose();
      }
    }
  });
}

function buildApparatusGroup(
  type: ApparatusType,
  liquidColorHex = '#0ea5e9',
  flameColorHex = '#fb923c',
  isLowPerf = false,
): { group: THREE.Group; flameMesh?: THREE.Mesh } {
  const group = new THREE.Group();
  const seg = isLowPerf ? 14 : 24;

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.85,
    roughness: 0.28,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.7,
    roughness: 0.45,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xe0f2fe,
    roughness: 0.12,
    metalness: 0.05,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const liquidMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(liquidColorHex),
    roughness: 0.22,
    metalness: 0.1,
    transparent: true,
    opacity: 0.58,
  });

  if (type === 'burner') {
    // Tripod + Bunsen burner + flame
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.12, seg), darkMetalMat);
    base.position.y = 0.06;
    group.add(base);

    const valve = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.22), metalMat);
    valve.position.set(0.55, 0.22, 0);
    group.add(valve);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.95, seg), metalMat);
    barrel.position.y = 0.55;
    group.add(barrel);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.1, seg), darkMetalMat);
    collar.position.y = 1.02;
    group.add(collar);

    // Support tripod ring above flame
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.045, 8, seg), darkMetalMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.48;
    group.add(ring);

    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.5, 8), darkMetalMat);
      leg.position.set(Math.cos(ang) * 0.92, 0.74, Math.sin(ang) * 0.92);
      group.add(leg);
    }

    const flameMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(flameColorHex),
      transparent: true,
      opacity: 0.88,
    });
    const flameMesh = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.62, seg), flameMat);
    flameMesh.position.y = 1.32;
    group.add(flameMesh);

    const innerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.36, 12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 }),
    );
    innerFlame.position.y = -0.1;
    flameMesh.add(innerFlame);

    return { group, flameMesh };
  }

  if (type === 'electrodes') {
    // Electrolytic cell tank + liquid + cathode + anode + bridge
    const tray = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 1.7), darkMetalMat);
    tray.position.y = 0.07;
    group.add(tray);

    const tank = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.35, 1.45), glassMat);
    tank.position.y = 0.82;
    tank.renderOrder = 3;
    group.add(tank);

    const liquid = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.95, 1.34), liquidMat);
    liquid.position.y = 0.63;
    liquid.renderOrder = 2;
    group.add(liquid);

    const cathodeMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.35 });
    const anodeMat = new THREE.MeshStandardMaterial({ color: 0xb45309, metalness: 0.85, roughness: 0.25 });

    const cathode = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.55, 12), cathodeMat);
    cathode.position.set(-0.78, 1.0, 0);
    group.add(cathode);

    const anode = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.55, 12), anodeMat);
    anode.position.set(0.78, 1.0, 0);
    group.add(anode);

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.1, 0.26), metalMat);
    bridge.position.y = 1.78;
    group.add(bridge);

    const negCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.12, 12),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4 }),
    );
    negCap.position.set(-0.78, 1.88, 0);
    group.add(negCap);

    const posCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.12, 12),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 }),
    );
    posCap.position.set(0.78, 1.88, 0);
    group.add(posCap);

    return { group };
  }

  if (type === 'beaker' || type === 'flask') {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.14, seg), darkMetalMat);
    pad.position.y = 0.07;
    group.add(pad);

    if (type === 'flask') {
      const points = [
        new THREE.Vector2(0.01, 0),
        new THREE.Vector2(1.05, 0),
        new THREE.Vector2(0.95, 0.35),
        new THREE.Vector2(0.42, 1.35),
        new THREE.Vector2(0.42, 1.75),
        new THREE.Vector2(0.5, 1.82),
      ];
      const flaskGeo = new THREE.LatheGeometry(points, seg);
      const flaskMesh = new THREE.Mesh(flaskGeo, glassMat);
      flaskMesh.position.y = 0.14;
      flaskMesh.renderOrder = 3;
      group.add(flaskMesh);

      const liqPoints = [
        new THREE.Vector2(0.01, 0),
        new THREE.Vector2(0.96, 0),
        new THREE.Vector2(0.75, 0.65),
        new THREE.Vector2(0.01, 0.65),
      ];
      const liqMesh = new THREE.Mesh(new THREE.LatheGeometry(liqPoints, seg), liquidMat);
      liqMesh.position.y = 0.16;
      liqMesh.renderOrder = 2;
      group.add(liqMesh);
    } else {
      const beakerGlass = new THREE.Mesh(
        new THREE.CylinderGeometry(1.02, 1.0, 1.65, seg, 1, true),
        glassMat,
      );
      beakerGlass.position.y = 0.96;
      beakerGlass.renderOrder = 3;
      group.add(beakerGlass);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.035, 8, seg), glassMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 1.79;
      group.add(rim);

      const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.94, 0.95, seg), liquidMat);
      liquid.position.y = 0.63;
      liquid.renderOrder = 2;
      group.add(liquid);
    }

    return { group };
  }

  if (type === 'catalyst') {
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.4, 0.22, seg), darkMetalMat);
    pedestal.position.y = 0.11;
    group.add(pedestal);

    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.05, 0.14, seg),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.9, roughness: 0.25 }),
    );
    plate.position.y = 0.3;
    group.add(plate);

    // Catalyst active lattice nodes
    const nodeMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.85, roughness: 0.2 });
    const nodeGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.1, 8);
    for (let x = -0.6; x <= 0.61; x += 0.4) {
      for (let z = -0.6; z <= 0.61; z += 0.4) {
        if (x * x + z * z <= 0.72) {
          const node = new THREE.Mesh(nodeGeo, nodeMat);
          node.position.set(x, 0.42, z);
          group.add(node);
        }
      }
    }

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1.2, seg, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      glassMat,
    );
    dome.position.y = 0.22;
    dome.renderOrder = 3;
    group.add(dome);

    return { group };
  }

  // open_stage
  const stageBase = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.65, 0.16, seg), darkMetalMat);
  stageBase.position.y = 0.08;
  group.add(stageBase);

  const stageRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.38, 0.03, 8, seg),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.6, roughness: 0.25 }),
  );
  stageRing.rotation.x = Math.PI / 2;
  stageRing.position.y = 0.18;
  group.add(stageRing);

  return { group };
}

export const ChemistryViewport3D: React.FC<ChemistryViewport3DProps> = ({
  scenario,
  inspectedElement,
  onExitElementInspect,
  progress,
  isPlaying,
  performanceMode,
  onTogglePerformanceMode,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef(progress);
  const isPlayingRef = useRef(isPlaying);
  const scenarioRef = useRef(scenario);
  const inspectedElementRef = useRef(inspectedElement);
  const [webglLost, setWebglLost] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [detectedSoftwareGl, setDetectedSoftwareGl] = useState(false);

  // Camera control helpers exposed via ref
  const cameraPresetRef = useRef<((preset: 'front' | 'orbit' | 'top') => void) | null>(null);

  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    scenarioRef.current = scenario;
  }, [scenario]);

  useEffect(() => {
    inspectedElementRef.current = inspectedElement;
  }, [inspectedElement]);

  // Persistent scene controller refs so React UI updates never recreate WebGLRenderer
  const sceneObjectsRef = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    dynamicGroup: THREE.Group;
    particleMesh: THREE.InstancedMesh | null;
    particleSeeds: Array<{ x: number; y: number; z: number; speed: number; phase: number }>;
    moleculeEntries: Array<{
      spec: MoleculeSpec;
      group: THREE.Group;
      materials: THREE.Material[];
    }>;
    flameMesh?: THREE.Mesh;
    bohrRings: THREE.Group[];
    isSoftwareGl: boolean;
  } | null>(null);

  // 1. Initialize WebGLRenderer, Scene, RoomEnvironment, Bench & Lighting ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    // Three.js r187 requires WebGL2. Older GPUs (for example Intel G45/G43) cannot
    // create this context, so do not construct WebGLRenderer when the capability is absent.
    const capabilityProbe = document.createElement('canvas');
    const capabilityContext = capabilityProbe.getContext('webgl2');
    const hasWebGL2 = Boolean(capabilityContext);
    capabilityContext?.getExtension('WEBGL_lose_context')?.loseContext();
    if (!hasWebGL2) {
      setWebglUnavailable(true);

      // Full-featured Canvas2D chemistry renderer for legacy GPUs.
      // It keeps the scenario's actual molecules, bonds, phases and particles
      // instead of replacing the laboratory with a static placeholder.
      const canvas = document.createElement('canvas');
      canvas.className = 'absolute inset-0 h-full w-full';
      canvas.setAttribute('aria-label', 'Laboratorio de química en modo 2D');
      container.innerHTML = '';
      container.appendChild(canvas);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      let frame = 0;
      let disposed = false;
      let lastFrame = 0;
      let elapsed = 0;
      let width = 0;
      let height = 0;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const resize = () => {
        const rect = container.getBoundingClientRect();
        width = Math.max(320, rect.width);
        height = Math.max(340, rect.height);
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };
      resize();
      const resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(container);

      const roundedRect = (x: number, y: number, w: number, h: number, r: number) => {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
      };
      const hexToRgba = (hex: string, alpha: number) => {
        const raw = hex.replace('#', '');
        const value = parseInt(raw.length === 3 ? raw.split('').map((v) => v + v).join('') : raw, 16);
        return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},${alpha})`;
      };
      const drawAtom = (x: number, y: number, radius: number, color: string, label: string) => {
        const glow = ctx.createRadialGradient(x, y, 1, x, y, radius * 2.8);
        glow.addColorStop(0, hexToRgba(color, 0.42));
        glow.addColorStop(1, hexToRgba(color, 0));
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(x, y, radius * 2.8, 0, Math.PI * 2); ctx.fill();
        const ball = ctx.createRadialGradient(x - radius * 0.34, y - radius * 0.38, 1, x, y, radius);
        ball.addColorStop(0, '#ffffff');
        ball.addColorStop(0.18, color);
        ball.addColorStop(1, '#101827');
        ctx.fillStyle = ball;
        ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = hexToRgba(color, 0.8); ctx.lineWidth = 1.2; ctx.stroke();
        if (radius > 10) {
          ctx.fillStyle = '#ffffff'; ctx.font = `600 ${Math.max(9, radius * 0.72)}px Inter, sans-serif`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x, y + 0.5);
        }
      };
      const draw = (now: number) => {
        if (disposed) return;
        frame = requestAnimationFrame(draw);
        if (now - lastFrame < 32) return;
        const dt = Math.min(0.06, (now - (lastFrame || now)) / 1000);
        lastFrame = now;
        if (isPlayingRef.current) elapsed += dt;
        const activeScenario = scenarioRef.current;
        const t = progressRef.current;
        const phase = activeScenario.phases.find((p) => t >= p.startProgress && t <= p.endProgress)
          ?? activeScenario.phases[activeScenario.phases.length - 1];
        const accent = activeScenario.flameColor || activeScenario.liquidColor || '#38bdf8';
        const cx = width * 0.5;
        const cy = height * 0.49;
        ctx.clearRect(0, 0, width, height);

        // Deep laboratory atmosphere, volumetric glows and fine technical grid.
        const bg = ctx.createLinearGradient(0, 0, width, height);
        bg.addColorStop(0, '#071426'); bg.addColorStop(0.52, '#0b1728'); bg.addColorStop(1, '#101329');
        ctx.fillStyle = bg; ctx.fillRect(0, 0, width, height);
        const aura = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(width, height) * 0.72);
        aura.addColorStop(0, hexToRgba(accent, 0.17)); aura.addColorStop(1, 'rgba(4,10,24,0)');
        ctx.fillStyle = aura; ctx.fillRect(0, 0, width, height);
        ctx.save(); ctx.globalAlpha = 0.14; ctx.strokeStyle = '#5b91ba'; ctx.lineWidth = 1;
        const grid = 34;
        for (let x = (width * 0.5 % grid); x < width; x += grid) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke(); }
        for (let y = (height * 0.5 % grid); y < height; y += grid) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke(); }
        ctx.restore();

        // Floating measurement marks and orbiting micro-particles.
        for (let i = 0; i < 46; i++) {
          const px = (i * 137.5 + 23) % width;
          const py = (i * 83.7 + elapsed * (8 + i % 5) * (i % 2 ? 1 : -1) + height * 2) % height;
          ctx.globalAlpha = 0.22 + (i % 4) * 0.12;
          ctx.fillStyle = i % 3 ? '#9bdcff' : accent;
          ctx.beginPath(); ctx.arc(px, py, i % 7 === 0 ? 2 : 1, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;

        // Dedicated 2D illustration for each experiment's real apparatus.
        const vesselW = Math.min(230, width * .29);
        const vesselH = Math.min(270, height * .46);
        const vesselY = cy - vesselH * .22;
        const glass = 'rgba(205,235,255,.82)';
        const drawGlass = (path: () => void) => {
          ctx.save(); ctx.shadowColor = hexToRgba(accent,.35); ctx.shadowBlur = 22;
          ctx.fillStyle = 'rgba(155,215,255,.055)'; ctx.strokeStyle = glass; ctx.lineWidth = 2.2;
          path(); ctx.fill(); ctx.shadowBlur = 0; ctx.stroke(); ctx.restore();
        };
        const drawLiquid = (x:number,y:number,w:number,h:number) => {
          ctx.save(); ctx.beginPath(); ctx.rect(x,y,w,h); ctx.clip();
          const g = ctx.createLinearGradient(0,y,0,y+h);
          g.addColorStop(0,hexToRgba(accent,.55)); g.addColorStop(1,hexToRgba(accent,.12));
          ctx.fillStyle=g; ctx.fillRect(x,y,w,h);
          ctx.strokeStyle=hexToRgba(accent,.9); ctx.lineWidth=2;
          ctx.beginPath(); ctx.ellipse(x+w/2,y+3+Math.sin(elapsed*2)*2,w*.46,7,0,0,Math.PI*2); ctx.stroke();
          for(let i=0;i<12;i++){const bx=x+12+((i*29+Math.sin(elapsed*1.8+i)*9)%(w-24));const by=y+h-((elapsed*(18+i%4*5)+i*23)%Math.max(20,h));ctx.beginPath();ctx.arc(bx,by,2+i%3,0,Math.PI*2);ctx.strokeStyle='rgba(225,248,255,.7)';ctx.lineWidth=1.2;ctx.stroke();}
          ctx.restore();
        };
        const apparatus = activeScenario.apparatus;
        ctx.save(); ctx.translate(cx,cy+12);
        const shadow=ctx.createRadialGradient(0,100,4,0,100,180);
        shadow.addColorStop(0,hexToRgba(accent,.2)); shadow.addColorStop(1,'rgba(0,0,0,0)');
        ctx.fillStyle=shadow;ctx.beginPath();ctx.ellipse(0,100,180,28,0,0,Math.PI*2);ctx.fill();
        if(apparatus==='burner'){
          // Metal Bunsen burner, tripod, gauze and a layered flickering flame.
          ctx.strokeStyle='#94a3b8';ctx.lineWidth=5;
          for(let i=0;i<3;i++){const a=-Math.PI/2+i*Math.PI*2/3;ctx.beginPath();ctx.moveTo(Math.cos(a)*18,5);ctx.lineTo(Math.cos(a)*96,88);ctx.stroke();}
          const metal=ctx.createLinearGradient(-20,0,20,0);metal.addColorStop(0,'#1e293b');metal.addColorStop(.5,'#cbd5e1');metal.addColorStop(1,'#334155');
          ctx.fillStyle=metal;roundedRect(-17,-5,34,100,7);ctx.fill();ctx.fillStyle='#0f172a';roundedRect(-34,78,68,12,4);ctx.fill();
          ctx.strokeStyle='#94a3b8';ctx.lineWidth=1;for(let i=-28;i<30;i+=8){ctx.beginPath();ctx.moveTo(i,79);ctx.lineTo(i+12,89);ctx.stroke();}
          for(let i=0;i<3;i++){const flick=Math.sin(elapsed*13+i)*6;ctx.globalAlpha=.9-i*.18;ctx.fillStyle=i===0?'#38bdf8':i===1?'#f59e0b':'#fb7185';ctx.beginPath();ctx.moveTo(-12+i*3,-8);ctx.bezierCurveTo(-35-flick,-55,-8+flick,-105,0,-137-flick);ctx.bezierCurveTo(25+flick,-94,17,-48,12-i*3,-8);ctx.closePath();ctx.fill();}
          ctx.globalAlpha=1;
        }else if(apparatus==='electrodes'){
          drawGlass(()=>{ctx.beginPath();ctx.moveTo(-112,-82);ctx.lineTo(112,-82);ctx.lineTo(100,100);ctx.quadraticCurveTo(0,116,-100,100);ctx.closePath();});
          drawLiquid(-99,-5,198,110);
          for(const [x,col] of [[-55,'#38bdf8'],[55,'#fb7185']] as [number,string][]){const g=ctx.createLinearGradient(x-8,0,x+8,0);g.addColorStop(0,'#1e293b');g.addColorStop(.5,col);g.addColorStop(1,'#334155');ctx.fillStyle=g;roundedRect(x-8,-126,16,172,4);ctx.fill();ctx.strokeStyle=col;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,-126);ctx.lineTo(x,-165);ctx.stroke();for(let b=0;b<5;b++){const rise=(elapsed*24+b*31)%100;ctx.beginPath();ctx.arc(x+Math.sin(elapsed+b)*8,35-rise,2+b%3,0,Math.PI*2);ctx.strokeStyle='rgba(225,245,255,.8)';ctx.stroke();}}
          ctx.strokeStyle='#cbd5e1';ctx.lineWidth=8;ctx.beginPath();ctx.moveTo(-55,-160);ctx.lineTo(-55,-190);ctx.quadraticCurveTo(0,-205,55,-190);ctx.lineTo(55,-160);ctx.stroke();
        }else if(apparatus==='flask'){
          drawGlass(()=>{ctx.beginPath();ctx.moveTo(-24,-150);ctx.lineTo(24,-150);ctx.lineTo(24,-82);ctx.lineTo(102,88);ctx.quadraticCurveTo(0,119,-102,88);ctx.lineTo(-24,-82);ctx.closePath();});
          ctx.save();ctx.beginPath();ctx.moveTo(-18,-52);ctx.lineTo(18,-52);ctx.lineTo(90,85);ctx.quadraticCurveTo(0,105,-90,85);ctx.closePath();ctx.clip();drawLiquid(-88,5,176,100);ctx.restore();
          ctx.strokeStyle=glass;ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(-29,-151);ctx.lineTo(29,-151);ctx.stroke();
          for(let i=0;i<8;i++){const x=Math.sin(elapsed*.8+i*1.7)*(18+i*8),y=-165-((elapsed*18+i*29)%95);ctx.fillStyle='rgba(220,240,255,.18)';ctx.beginPath();ctx.arc(x,y,5+i%4,0,Math.PI*2);ctx.fill();}
        }else if(apparatus==='beaker'){
          drawGlass(()=>{ctx.beginPath();ctx.moveTo(-92,-118);ctx.lineTo(92,-118);ctx.lineTo(82,108);ctx.quadraticCurveTo(0,120,-82,108);ctx.closePath();});
          drawLiquid(-79,-15,158,220);
          ctx.strokeStyle='rgba(225,245,255,.8)';ctx.lineWidth=2;for(let i=0;i<7;i++){const y=-85+i*25;ctx.beginPath();ctx.moveTo(55,y);ctx.lineTo(i%2?72:65,y);ctx.stroke();}
        }else if(apparatus==='catalyst'){
          ctx.fillStyle='#334155';roundedRect(-130,90,260,18,8);ctx.fill();
          const dome=ctx.createLinearGradient(0,-130,0,95);dome.addColorStop(0,'rgba(180,225,255,.02)');dome.addColorStop(1,'rgba(180,225,255,.16)');
          ctx.fillStyle=dome;ctx.strokeStyle=glass;ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(0,24,124,115,0,Math.PI,Math.PI*2);ctx.closePath();ctx.fill();ctx.stroke();
          for(let x=-76;x<=76;x+=38)for(let y=-10;y<=62;y+=36){ctx.fillStyle='#94a3b8';ctx.beginPath();ctx.arc(x,y,8,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#fbbf24';ctx.stroke();const pulse=.5+.5*Math.sin(elapsed*3+x+y);ctx.fillStyle='rgba(251,191,36,'+pulse+')';ctx.beginPath();ctx.arc(x,y,3.5,0,Math.PI*2);ctx.fill();}
        }else{
          ctx.fillStyle='#26364b';roundedRect(-150,80,300,26,10);ctx.fill();ctx.strokeStyle=accent;ctx.lineWidth=3;ctx.beginPath();ctx.ellipse(0,82,145,28,0,0,Math.PI*2);ctx.stroke();
          ctx.globalAlpha=.4;for(let r=1;r<=4;r++){ctx.beginPath();ctx.ellipse(0,82,28*r,6*r,0,0,Math.PI*2);ctx.stroke();}ctx.globalAlpha=1;
        }
        ctx.restore();
        ctx.fillStyle='rgba(226,242,255,.8)';ctx.font='700 10px Inter,sans-serif';ctx.textAlign='center';
        ctx.fillText(apparatus.replace('_',' ').toUpperCase(),cx,cy+vesselH*.55+38);

        // Render actual scenario molecules and their bonds as luminous ball-and-stick models.
        const molecules = activeScenario.molecules || [];
        const maxMolecules = width < 560 ? 4 : 7;
        molecules.slice(0, maxMolecules).forEach((mol, mi) => {
          const appear = mol.stage === 'before' ? (t < 0.48 ? 1 : Math.max(0, 1 - (t - 0.48) * 3))
            : mol.stage === 'after' ? Math.max(0, Math.min(1, (t - 0.38) * 3)) : 1;
          if (appear <= 0.02 || !mol.atoms.length) return;
          const start = mol.motion.startPos; const end = mol.motion.endPos;
          const move = mol.motion.type === 'approach' ? Math.min(1, t * 1.8)
            : mol.motion.type === 'recede' ? Math.max(0, 1 - t) : 0.5;
          const mx = width * 0.5 + (start[0] + (end[0] - start[0]) * move) * Math.min(width * 0.12, 48);
          const my = height * 0.48 - (start[1] + (end[1] - start[1]) * move) * Math.min(height * 0.1, 42) + Math.sin(elapsed * 1.4 + mi) * 7;
          const scale = Math.min(24, Math.max(11, Math.min(width, height) * 0.027));
          const pts = mol.atoms.map((atom, ai) => ({
            x: mx + atom.pos[0] * scale,
            y: my - atom.pos[1] * scale + atom.pos[2] * scale * 0.35,
            color: atom.color || (atom.element === 'O' ? '#fb7185' : atom.element === 'H' ? '#e2e8f0' : atom.element === 'C' ? '#64748b' : '#60a5fa'),
            label: atom.element,
            r: (atom.radius || 0.34) * scale * 0.72,
          }));
          ctx.save(); ctx.globalAlpha = appear;
          mol.bonds.forEach((bond) => {
            const a = pts[bond.from]; const b = pts[bond.to]; if (!a || !b) return;
            const dx = b.x - a.x; const dy = b.y - a.y; const len = Math.max(1, Math.hypot(dx, dy));
            const nx = -dy / len * 3; const ny = dx / len * 3;
            ctx.strokeStyle = 'rgba(219,234,254,.75)'; ctx.lineWidth = 2.3; ctx.lineCap = 'round';
            for (let order = 0; order < bond.order; order++) {
              const off = (order - (bond.order - 1) / 2) * 5;
              ctx.beginPath(); ctx.moveTo(a.x + nx * off / 3, a.y + ny * off / 3); ctx.lineTo(b.x + nx * off / 3, b.y + ny * off / 3); ctx.stroke();
            }
          });
          pts.forEach((p) => drawAtom(p.x, p.y, p.r, p.color, p.label));
          ctx.restore();
          ctx.fillStyle = 'rgba(226,240,255,.88)'; ctx.font = '600 11px Inter, sans-serif'; ctx.textAlign = 'center';
          ctx.fillText(mol.formula || mol.name, mx, my + scale * 2.3 + 12);
        });

        // Selected element: animated Bohr atom with electron shells and orbiting electrons.
        const element = inspectedElementRef.current;
        if (element) {
          const atomR = Math.min(30, Math.max(18, Math.min(width, height) * 0.045));
          for (let shell = 0; shell < element.shells.length; shell++) {
            const orbitR = atomR * (1.5 + shell * 1.08);
            ctx.strokeStyle = 'rgba(125,211,252,.48)'; ctx.lineWidth = 1.4;
            ctx.beginPath(); ctx.ellipse(cx, cy, orbitR * 1.45, orbitR * 0.58, shell * 0.55, 0, Math.PI * 2); ctx.stroke();
            for (let e = 0; e < element.shells[shell]; e++) {
              const angle = elapsed * (1.2 + shell * 0.22) + e * Math.PI * 2 / element.shells[shell] + shell;
              const ex = cx + Math.cos(angle) * orbitR * 1.45;
              const ey = cy + Math.sin(angle) * orbitR * 0.58;
              drawAtom(ex, ey, 4.5, '#67e8f9', '');
            }
          }
          drawAtom(cx, cy, atomR, element.cpkHex, element.symbol);
        }

        // Reaction energy particles, matched to scenario particle type.
        const particle = activeScenario.particles;
        if (particle && particle.type !== 'none') {
          for (let i = 0; i < Math.min(36, particle.count); i++) {
            const p = (elapsed * (0.22 + (i % 7) * 0.035) + i / 36) % 1;
            let px = cx + Math.sin(i * 12.9) * 125;
            let py = cy + Math.cos(i * 7.7) * 75;
            if (particle.type === 'sparks') { px += Math.cos(i * 2.4) * p * 180; py -= p * 145; }
            else if (particle.type === 'electrons') { const a = p * Math.PI * 2; px = cx + Math.cos(a + i) * (75 + i % 4 * 18); py = cy + Math.sin(a + i) * 42; }
            else { py -= p * 180; px += Math.sin(elapsed * 2 + i) * 12; }
            ctx.fillStyle = hexToRgba(particle.color || accent, 0.25 + 0.65 * (1 - p));
            ctx.beginPath(); ctx.arc(px, py, 1.5 + (i % 3), 0, Math.PI * 2); ctx.fill();
          }
        }

        // Compact cinematic HUD and live reaction progress.
        ctx.save();
        roundedRect(18, 18, Math.min(260, width - 36), 58, 12);
        ctx.fillStyle = 'rgba(5,14,29,.72)'; ctx.fill();
        ctx.strokeStyle = 'rgba(125,211,252,.2)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.textAlign = 'left'; ctx.fillStyle = '#7dd3fc'; ctx.font = '700 9px Inter, sans-serif';
        ctx.fillText('QUÍMICA  /  LABORATORIO INTERACTIVO', 32, 38);
        ctx.fillStyle = '#f8fafc'; ctx.font = '600 13px Inter, sans-serif';
        ctx.fillText(activeScenario.title.slice(0, 31), 32, 58);
        const panelW = Math.min(245, width - 36); const panelX = width - panelW - 18;
        roundedRect(panelX, 18, panelW, 58, 12);
        ctx.fillStyle = 'rgba(5,14,29,.72)'; ctx.fill(); ctx.strokeStyle = 'rgba(125,211,252,.2)'; ctx.stroke();
        ctx.textAlign = 'right'; ctx.fillStyle = '#a5b4fc'; ctx.font = '600 9px Inter, sans-serif';
        ctx.fillText(phase?.label?.toUpperCase() || 'REACCIÓN', width - 32, 39);
        ctx.fillStyle = '#e2e8f0'; ctx.font = '11px Inter, sans-serif';
        ctx.fillText(activeScenario.equation.slice(0, 30), width - 32, 58);
        ctx.restore();

        // Bottom progress rail and phase caption.
        const railW = Math.min(width - 48, 420); const railX = (width - railW) / 2; const railY = height - 35;
        ctx.fillStyle = 'rgba(148,163,184,.2)'; roundedRect(railX, railY, railW, 4, 2); ctx.fill();
        const fill = ctx.createLinearGradient(railX, 0, railX + railW, 0);
        fill.addColorStop(0, '#38bdf8'); fill.addColorStop(1, accent);
        ctx.fillStyle = fill; roundedRect(railX, railY, railW * Math.max(0, Math.min(1, t)), 4, 2); ctx.fill();
        ctx.fillStyle = '#cbd5e1'; ctx.font = '10px Inter, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(phase?.description?.slice(0, 92) || 'Explora la reacción molecular', width / 2, height - 48);
      };
      frame = requestAnimationFrame(draw);
      return () => {
        disposed = true;
        cancelAnimationFrame(frame);
        resizeObserver.disconnect();
        canvas.remove();
      };
    }

    setDetectedSoftwareGl(isSoftwareGl);
    setWebglUnavailable(false);

    const lowPerf = isSoftwareGl || performanceMode === 'low';
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !lowPerf,
        powerPreference: lowPerf ? 'low-power' : 'high-performance',
      });
    } catch (error) {
      console.warn('WebGL2 no está disponible; se usará la vista 2D de compatibilidad.', error);
      setWebglUnavailable(true);
      return;
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(lowPerf ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = !lowPerf;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 500;
    renderer.setSize(width, height);

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const onContextRestored = () => {
      setWebglLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b101b);
    scene.fog = new THREE.FogExp2(0x0b101b, 0.042);

    // Mandatory RoomEnvironment IBL
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 80);
    camera.position.set(0, 3.25, 6.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.55, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.6;
    controls.maxDistance = 12.5;
    controls.maxPolarAngle = Math.PI * 0.49;

    // 3-point studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.75);
    keyLight.position.set(4.5, 7.5, 4.5);
    keyLight.castShadow = !lowPerf;
    if (!lowPerf) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 20;
      keyLight.shadow.camera.left = -4.5;
      keyLight.shadow.camera.right = 4.5;
      keyLight.shadow.camera.top = 4.5;
      keyLight.shadow.camera.bottom = -4.5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.75);
    rimLight.position.set(-4.5, 4.0, -4.5);
    scene.add(rimLight);

    // Grounded laboratory bench
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const benchTex = createBenchGridTexture(maxAniso);
    const benchGeo = new THREE.CylinderGeometry(5.6, 5.8, 0.28, lowPerf ? 28 : 48);
    const benchMat = new THREE.MeshStandardMaterial({
      map: benchTex,
      roughness: 0.72,
      metalness: 0.22,
    });
    const benchMesh = new THREE.Mesh(benchGeo, benchMat);
    benchMesh.position.y = -0.14;
    benchMesh.receiveShadow = true;
    scene.add(benchMesh);

    const shadowTex = createContactShadowTexture();
    const contactPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 4.4),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      }),
    );
    contactPlane.rotation.x = -Math.PI / 2;
    contactPlane.position.y = 0.015;
    scene.add(contactPlane);

    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);

    sceneObjectsRef.current = {
      scene,
      renderer,
      camera,
      controls,
      dynamicGroup,
      particleMesh: null,
      particleSeeds: [],
      moleculeEntries: [],
      bohrRings: [],
      isSoftwareGl,
    };

    // Camera preset transitions
    let camAnimTarget: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
    const cancelCamAnim = () => {
      camAnimTarget = null;
    };
    controls.addEventListener('start', cancelCamAnim);

    cameraPresetRef.current = (preset) => {
      if (preset === 'front') {
        camAnimTarget = { pos: new THREE.Vector3(0, 2.5, 6.2), look: new THREE.Vector3(0, 1.55, 0) };
      } else if (preset === 'orbit') {
        camAnimTarget = { pos: new THREE.Vector3(4.3, 3.3, 4.6), look: new THREE.Vector3(0, 1.55, 0) };
      } else {
        camAnimTarget = { pos: new THREE.Vector3(0, 6.6, 1.8), look: new THREE.Vector3(0, 1.2, 0) };
      }
    };

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 500;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);

    // Paced animation loop (software WebGL safe + zero GC)
    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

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

    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.08);
      const elapsed = clock.getElapsedTime();
      const ctxObj = sceneObjectsRef.current;

      if (camAnimTarget) {
        const damp = 1 - Math.exp(-5.5 * dt);
        camera.position.lerp(camAnimTarget.pos, damp);
        controls.target.lerp(camAnimTarget.look, damp);
        if (camera.position.distanceTo(camAnimTarget.pos) < 0.04) {
          camAnimTarget = null;
        }
      }

      controls.update();

      if (ctxObj) {
        const tNorm = progressRef.current;

        // Animate flame if present
        if (ctxObj.flameMesh) {
          const pulse = 1 + Math.sin(elapsed * 14) * 0.09;
          ctxObj.flameMesh.scale.set(1, pulse, 1);
        }

        // Animate Bohr rings if inspecting an element
        for (let i = 0; i < ctxObj.bohrRings.length; i++) {
          const ring = ctxObj.bohrRings[i];
          ring.rotation.z += dt * (0.75 - i * 0.08);
          ring.rotation.y += dt * (0.35 + (i % 2) * 0.2);
        }

        // Animate scenario molecules along reaction timeline
        for (let i = 0; i < ctxObj.moleculeEntries.length; i++) {
          const entry = ctxObj.moleculeEntries[i];
          const { spec, group, materials } = entry;

          let visibilityScale = 1;
          let opacity = 1;
          let moveAlpha = tNorm;

          if (spec.stage === 'before') {
            if (tNorm < 0.5) {
              moveAlpha = tNorm / 0.5;
              opacity = 1;
              visibilityScale = 1;
            } else {
              const fade = Math.max(0, 1 - (tNorm - 0.5) / 0.14);
              moveAlpha = 1;
              opacity = fade;
              visibilityScale = Math.max(0.001, fade);
            }
          } else if (spec.stage === 'after') {
            if (tNorm < 0.46) {
              moveAlpha = 0;
              opacity = 0;
              visibilityScale = 0.001;
            } else if (tNorm < 0.6) {
              const appear = (tNorm - 0.46) / 0.14;
              moveAlpha = (tNorm - 0.46) / 0.54;
              opacity = appear;
              visibilityScale = Math.max(0.001, appear);
            } else {
              moveAlpha = (tNorm - 0.46) / 0.54;
              opacity = 1;
              visibilityScale = 1;
            }
          }

          group.visible = opacity > 0.02;
          if (!group.visible) continue;

          const s = spec.motion.startPos;
          const e = spec.motion.endPos;
          const eased = moveAlpha * moveAlpha * (3 - 2 * moveAlpha);

          _vA.set(s[0], s[1], s[2]);
          _vB.set(e[0], e[1], e[2]);
          _vA.lerp(_vB, eased);

          if (spec.motion.type === 'vibrate') {
            _vA.x += Math.sin(elapsed * 9 + i) * 0.045;
            _vA.y += Math.cos(elapsed * 8 + i) * 0.045;
          } else if (spec.motion.type === 'orbit') {
            _vA.x += Math.cos(elapsed * spec.motion.speed + i) * 0.12;
            _vA.y += Math.sin(elapsed * 1.6 + i) * 0.08;
          } else {
            _vA.y += Math.sin(elapsed * 1.8 + i * 1.3) * 0.045;
          }

          group.position.copy(_vA);
          group.scale.setScalar(visibilityScale);
          group.rotation.y = elapsed * 0.42 * spec.motion.speed + i * 0.6;
          group.rotation.x = Math.sin(elapsed * 0.6 + i) * 0.12;

          for (let m = 0; m < materials.length; m++) {
            const mat = materials[m] as THREE.MeshStandardMaterial;
            if (mat.opacity !== opacity) {
              mat.transparent = opacity < 0.99;
              mat.opacity = opacity;
            }
          }
        }

        // Animate InstancedMesh reaction particles
        if (ctxObj.particleMesh && ctxObj.particleSeeds.length > 0) {
          const seeds = ctxObj.particleSeeds;
          const activeParticles = scenarioRef.current.particles;
          const pType = activeParticles.type;
          const origin = activeParticles.origin;
          const spread = activeParticles.spread;

          for (let i = 0; i < seeds.length; i++) {
            const seed = seeds[i];
            const cycle = (elapsed * seed.speed + seed.phase) % 1;
            let px = origin[0] + seed.x * spread;
            let py = origin[1] + seed.y * 0.5;
            let pz = origin[2] + seed.z * spread;
            let pScale = 1;

            if (pType === 'bubbles' || pType === 'vapor' || pType === 'heat') {
              py = origin[1] + cycle * 1.85;
              px += Math.sin(elapsed * 3 + seed.phase * 6) * 0.08;
              pScale = (1 - cycle * 0.6) * (0.4 + tNorm * 0.6);
            } else if (pType === 'sparks') {
              const burst = Math.sin(tNorm * Math.PI);
              px = origin[0] + seed.x * spread * cycle * (0.7 + burst);
              py = origin[1] + cycle * 1.45 - cycle * cycle * 0.45;
              pz = origin[2] + seed.z * spread * cycle * (0.7 + burst);
              pScale = (1 - cycle) * (0.4 + burst * 0.9);
            } else if (pType === 'electrons') {
              const arc = cycle * Math.PI;
              px = origin[0] + Math.cos(arc) * spread * 0.85;
              py = origin[1] + Math.sin(arc) * 0.65 + seed.y * 0.25;
              pz = origin[2] + seed.z * 0.35;
              pScale = 0.75 + Math.sin(elapsed * 8 + i) * 0.25;
            }

            _vMid.set(px, py, pz);
            _scaleVec.setScalar(Math.max(0.01, pScale));
            _quat.identity();
            _mat4.compose(_vMid, _quat, _scaleVec);
            ctxObj.particleMesh.setMatrixAt(i, _mat4);
          }
          ctxObj.particleMesh.instanceMatrix.needsUpdate = true;
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObs.disconnect();
      controls.removeEventListener('start', cancelCamAnim);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      disposeObjectTree(scene);
      benchTex.dispose();
      shadowTex.dispose();
      envTex.dispose();
      renderer.dispose();
      sceneObjectsRef.current = null;
    };
  }, [performanceMode]);

  // 2. Rebuild dynamic 3D scene contents whenever Scenario or Inspected Element changes
  useEffect(() => {
    const ctxObj = sceneObjectsRef.current;
    if (!ctxObj) return;

    const { dynamicGroup, isSoftwareGl } = ctxObj;
    const lowPerf = isSoftwareGl || performanceMode === 'low';

    // Clean old dynamic meshes
    while (dynamicGroup.children.length > 0) {
      const child = dynamicGroup.children[0];
      dynamicGroup.remove(child);
      disposeObjectTree(child);
    }
    ctxObj.moleculeEntries = [];
    ctxObj.particleMesh = null;
    ctxObj.particleSeeds = [];
    ctxObj.flameMesh = undefined;
    ctxObj.bohrRings = [];

    // Branch A: 3D Bohr Atomic Inspector Mode
    if (inspectedElement) {
      const stageApp = buildApparatusGroup('open_stage', undefined, undefined, lowPerf);
      dynamicGroup.add(stageApp.group);

      const atomGroup = new THREE.Group();
      atomGroup.position.set(0, 1.85, 0);
      dynamicGroup.add(atomGroup);

      const seg = lowPerf ? 12 : 18;
      const nucleusGeo = new THREE.SphereGeometry(0.14, seg, seg);
      const protonMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(inspectedElement.cpkHex),
        roughness: 0.3,
        metalness: 0.25,
      });
      const neutronMat = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.45,
        metalness: 0.2,
      });

      const nucleonCount = Math.min(20, Math.max(2, Math.round(inspectedElement.number * 0.45)));
      for (let i = 0; i < nucleonCount; i++) {
        const phi = Math.acos(1 - (2 * (i + 0.5)) / nucleonCount);
        const theta = Math.PI * (1 + Math.sqrt(5)) * i;
        const r = nucleonCount > 3 ? 0.16 : 0.08;
        const mesh = new THREE.Mesh(nucleusGeo, i % 2 === 0 ? protonMat : neutronMat);
        mesh.position.set(
          r * Math.sin(phi) * Math.cos(theta),
          r * Math.sin(phi) * Math.sin(theta),
          r * Math.cos(phi),
        );
        atomGroup.add(mesh);
      }

      const electronGeo = new THREE.SphereGeometry(0.065, 10, 10);
      const electronMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.65,
        roughness: 0.2,
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x334155,
        transparent: true,
        opacity: 0.75,
      });

      inspectedElement.shells.forEach((count, shellIdx) => {
        const radius = 0.55 + shellIdx * 0.28;
        const shellGroup = new THREE.Group();
        shellGroup.rotation.x = 0.35 + (shellIdx % 3) * 0.45;
        shellGroup.rotation.y = shellIdx * 0.5;

        const torus = new THREE.Mesh(
          new THREE.TorusGeometry(radius, 0.012, 6, lowPerf ? 28 : 48),
          ringMat,
        );
        shellGroup.add(torus);

        const visibleElectrons = Math.min(count, 18);
        for (let e = 0; e < visibleElectrons; e++) {
          const ang = (e / visibleElectrons) * Math.PI * 2;
          const eMesh = new THREE.Mesh(electronGeo, electronMat);
          eMesh.position.set(Math.cos(ang) * radius, Math.sin(ang) * radius, 0);
          shellGroup.add(eMesh);
        }

        atomGroup.add(shellGroup);
        ctxObj.bohrRings.push(shellGroup);
      });

      return;
    }

    // Branch B: Full AI 3D Chemistry Scenario
    const appBuilt = buildApparatusGroup(
      scenario.apparatus,
      scenario.liquidColor,
      scenario.flameColor,
      lowPerf,
    );
    dynamicGroup.add(appBuilt.group);
    ctxObj.flameMesh = appBuilt.flameMesh;

    const atomSeg = lowPerf ? 12 : 18;
    const sharedAtomGeo = new THREE.SphereGeometry(1, atomSeg, atomSeg);
    const sharedBondGeo = new THREE.CylinderGeometry(1, 1, 1, lowPerf ? 7 : 10);

    for (const mol of scenario.molecules) {
      const molGroup = new THREE.Group();
      const molMaterials: THREE.Material[] = [];

      // Atoms
      for (const atom of mol.atoms) {
        const r = getAtomRadius(atom.element, atom.radius);
        const col = getAtomColor(atom.element, atom.color);
        const mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(col),
          roughness: 0.3,
          metalness: 0.18,
          transparent: mol.stage !== 'always',
        });
        molMaterials.push(mat);

        const mesh = new THREE.Mesh(sharedAtomGeo, mat);
        mesh.userData.sharedGeometry = true;
        mesh.scale.setScalar(r);
        mesh.position.set(atom.pos[0], atom.pos[1], atom.pos[2]);
        mesh.castShadow = !lowPerf;
        molGroup.add(mesh);
      }

      // Bonds (single, double, triple, or ionic)
      for (const bond of mol.bonds) {
        const aFrom = mol.atoms[bond.from];
        const aTo = mol.atoms[bond.to];
        if (!aFrom || !aTo) continue;

        _vA.set(aFrom.pos[0], aFrom.pos[1], aFrom.pos[2]);
        _vB.set(aTo.pos[0], aTo.pos[1], aTo.pos[2]);
        _vDir.subVectors(_vB, _vA);
        const dist = _vDir.length();
        if (dist < 0.05) continue;

        _vMid.addVectors(_vA, _vB).multiplyScalar(0.5);
        _vDir.normalize();
        _quat.setFromUnitVectors(_up, _vDir);

        // Compute perpendicular offset vector for multiple bonds
        const perp = new THREE.Vector3(1, 0, 0);
        if (Math.abs(_vDir.dot(perp)) > 0.9) perp.set(0, 0, 1);
        perp.crossVectors(_vDir, perp).normalize();

        const bondMat = new THREE.MeshStandardMaterial({
          color: bond.ionic ? 0xc084fc : 0xcbd5e1,
          roughness: 0.4,
          metalness: 0.25,
          transparent: mol.stage !== 'always' || Boolean(bond.ionic),
          opacity: bond.ionic ? 0.65 : 1,
        });
        molMaterials.push(bondMat);

        const offsets =
          bond.order === 1
            ? [0]
            : bond.order === 2
              ? [-0.065, 0.065]
              : [-0.085, 0, 0.085];

        const cylRadius = bond.ionic ? 0.028 : bond.order === 1 ? 0.058 : 0.04;

        for (const off of offsets) {
          const bondMesh = new THREE.Mesh(sharedBondGeo, bondMat);
          bondMesh.userData.sharedGeometry = true;
          bondMesh.position.copy(_vMid).addScaledVector(perp, off);
          bondMesh.quaternion.copy(_quat);
          bondMesh.scale.set(cylRadius, dist, cylRadius);
          molGroup.add(bondMesh);
        }
      }

      dynamicGroup.add(molGroup);
      ctxObj.moleculeEntries.push({
        spec: mol,
        group: molGroup,
        materials: molMaterials,
      });
    }

    // InstancedMesh particle effect (1 single draw call!)
    const pCount = lowPerf
      ? Math.min(28, scenario.particles.count)
      : Math.min(65, scenario.particles.count);

    if (scenario.particles.type !== 'none' && pCount > 0) {
      const pGeo = new THREE.SphereGeometry(0.055, 6, 6);
      const pMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(scenario.particles.color),
        transparent: true,
        opacity: 0.78,
      });
      const instanced = new THREE.InstancedMesh(pGeo, pMat, pCount);
      instanced.frustumCulled = false;

      const seeds = Array.from({ length: pCount }, (_, idx) => {
        // Deterministic pseudo-random spread
        const s1 = Math.sin(idx * 12.9898) * 43758.5453;
        const s2 = Math.sin(idx * 78.233) * 19341.21;
        const s3 = Math.sin(idx * 39.425) * 28411.73;
        const r1 = s1 - Math.floor(s1);
        const r2 = s2 - Math.floor(s2);
        const r3 = s3 - Math.floor(s3);
        return {
          x: (r1 - 0.5) * 2,
          y: r2,
          z: (r3 - 0.5) * 2,
          speed: 0.35 + r2 * 0.55,
          phase: r1,
        };
      });

      dynamicGroup.add(instanced);
      ctxObj.particleMesh = instanced;
      ctxObj.particleSeeds = seeds;
    }
  }, [scenario, inspectedElement, performanceMode]);

  const currentPhase =
    scenario.phases.find((p) => progress >= p.startProgress && progress <= p.endProgress) ??
    scenario.phases[scenario.phases.length - 1];

  return (
    <div className="relative flex-1 w-full min-h-[340px] bg-[#0B101B] overflow-hidden">
      {/* Dedicated WebGL Mount Container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing" />


      {/* Top-Left Semantic Info Overlay (No backdrop-blur over WebGL, no pills) */}
      <div className="pointer-events-none absolute top-4 left-4 right-4 sm:right-auto max-w-xl z-10">
        {inspectedElement ? (
          <div className="pointer-events-auto inline-flex flex-col gap-1.5 bg-[#0F172A]/92 border border-slate-700/80 rounded-lg px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono text-sky-400">
                Modelo atómico de Bohr · Z = {inspectedElement.number}
              </span>
              <button
                type="button"
                onClick={onExitElementInspect}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded transition-colors"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>Volver al escenario</span>
              </button>
            </div>
            <h2 className="text-lg font-display font-semibold text-white">
              {inspectedElement.name} ({inspectedElement.symbol})
            </h2>
            <p className="text-xs font-mono text-slate-300 tabular-nums">
              Capas electrónicas: [{inspectedElement.shells.join(' · ')}] · {inspectedElement.electronConfig}
            </p>
          </div>
        ) : (
          <div className="bg-[#0F172A]/90 border border-slate-700/75 rounded-lg px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>{scenario.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-sky-300">{scenario.equation}</span>
            </div>
            <h1 className="text-base sm:text-lg font-display font-semibold text-white mt-0.5 leading-snug">
              {scenario.title}
            </h1>
            {currentPhase && (
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                <span className="font-semibold text-amber-300">{currentPhase.label}:</span>{' '}
                {currentPhase.description}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Top-Right Compact Camera & Performance Controls */}
      <div className="absolute top-4 right-4 z-10 flex items-center gap-1.5">
        <div className="hidden sm:flex items-center bg-[#0F172A]/92 border border-slate-700/80 rounded-lg p-0.5">
          <button
            type="button"
            onClick={() => cameraPresetRef.current?.('front')}
            className="px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
          >
            Frontal
          </button>
          <button
            type="button"
            onClick={() => cameraPresetRef.current?.('orbit')}
            className="px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
          >
            Orbital
          </button>
          <button
            type="button"
            onClick={() => cameraPresetRef.current?.('top')}
            className="px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
          >
            Cenital
          </button>
        </div>

        <button
          type="button"
          onClick={onTogglePerformanceMode}
          title="Alternar detalle gráfico para PCs antiguas"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#0F172A]/92 border border-slate-700/80 rounded-lg text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Cpu className="w-3.5 h-3.5 text-sky-400" />
          <span>
            {performanceMode === 'low' || detectedSoftwareGl ? 'Modo ligero' : 'Modo normal'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => cameraPresetRef.current?.('orbit')}
          aria-label="Restablecer cámara 3D"
          className="p-1.5 bg-[#0F172A]/92 border border-slate-700/80 rounded-lg text-slate-200 hover:bg-slate-800 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Graceful WebGL fallback overlay if context lost */}
      {webglLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0B101B]/95 p-6 text-center">
          <div className="max-w-md border border-slate-700 bg-slate-900 rounded-lg p-6">
            <h3 className="text-base font-display font-semibold text-white">
              Contexto gráfico 3D pausado
            </h3>
            <p className="text-xs text-slate-300 mt-2">
              El navegador liberó temporalmente la memoria de video. Activa el modo ligero o recarga la vista para continuar.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
