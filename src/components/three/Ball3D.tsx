import { Environment, Float, Lightformer } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

// ---------------------------------------------------------------- textura procedural

function hash3(x: number, y: number, z: number) {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
}
function noise3(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
    l(l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v),
    w,
  );
}

/** Mapas equirectangulares de color y relieve: cuero naranja granulado con 4 costuras negras. */
function makeBallMaps(size = 1024) {
  const w = size, h = size / 2;
  const color = new Uint8ClampedArray(w * h * 4);
  const bump = new Uint8ClampedArray(w * h * 4);
  const seamW = 0.018;
  for (let j = 0; j < h; j++) {
    const theta = (j / (h - 1)) * Math.PI; // 0..PI
    const st = Math.sin(theta), ct = Math.cos(theta);
    for (let i = 0; i < w; i++) {
      const phi = (i / w) * Math.PI * 2;
      const nx = st * Math.cos(phi), ny = ct, nz = st * Math.sin(phi);
      // Dos círculos máximos perpendiculares + dos curvas laterales.
      const d1 = Math.abs(nx);
      const d2 = Math.abs(ny);
      const d3 = Math.abs(Math.abs(nz) - (0.74 - 0.3 * ny * ny));
      const d = Math.min(d1, d2, d3);
      const seam = d < seamW ? 1 : d < seamW * 1.9 ? 1 - (d - seamW) / (seamW * 0.9) : 0;
      // Granulado (pebbles) + variación suave del cuero.
      const peb = noise3(nx * 170, ny * 170, nz * 170);
      const pebble = Math.pow(peb, 1.6);
      const tone = noise3(nx * 3, ny * 3, nz * 3);
      const k = (j * w + i) * 4;
      const r = 214 + tone * 22 - pebble * 26;
      const g = 92 + tone * 14 - pebble * 18;
      const b = 34 + tone * 8 - pebble * 10;
      color[k] = r * (1 - seam) + 18 * seam;
      color[k + 1] = g * (1 - seam) + 14 * seam;
      color[k + 2] = b * (1 - seam) + 12 * seam;
      color[k + 3] = 255;
      // Relieve: granos en alto, costuras hundidas.
      const height = (0.55 + pebble * 0.45) * (1 - seam * 0.9);
      bump[k] = bump[k + 1] = bump[k + 2] = height * 255;
      bump[k + 3] = 255;
    }
  }
  const toTex = (data: Uint8ClampedArray, srgb: boolean) => {
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  };
  return { map: toTex(color, true), bumpMap: toTex(bump, false) };
}

// ---------------------------------------------------------------- escena

interface Spin {
  /** Velocidad angular (rad/s) como vector: el eje de giro escala con la velocidad. */
  omega: THREE.Vector3;
  /** Impulso de "rebote" al tocarlo, se amortigua solo. */
  bump: number;
  hovering: boolean;
}

/** Convierte el movimiento del puntero sobre el canvas en giro del balón. */
function PointerSpin({ spin, reducedMotion }: { spin: Spin; reducedMotion: boolean }) {
  const el = useThree((s) => s.gl.domElement);
  useEffect(() => {
    if (reducedMotion) return;
    let last: { x: number; y: number; t: number } | null = null;
    const move = (e: PointerEvent) => {
      const now = performance.now();
      if (last) {
        const dt = Math.max(8, now - last.t) / 1000;
        const vx = (e.clientX - last.x) / dt;
        const vy = (e.clientY - last.y) / dt;
        const k = 0.0042 / Math.max(1, el.clientWidth / 600);
        // Empujar a la derecha gira alrededor de Y; hacia abajo, alrededor de X.
        spin.omega.x += vy * k * 0.12;
        spin.omega.y += vx * k * 0.12;
        const max = 14;
        if (spin.omega.length() > max) spin.omega.setLength(max);
      }
      last = { x: e.clientX, y: e.clientY, t: now };
    };
    const enter = () => {
      spin.hovering = true;
      spin.bump = Math.max(spin.bump, 1);
      last = null;
    };
    const leave = () => {
      spin.hovering = false;
      last = null;
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("pointerdown", enter);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("pointerdown", enter);
    };
  }, [el, spin, reducedMotion]);
  return null;
}

function Ball({ spin, reducedMotion }: { spin: Spin; reducedMotion: boolean }) {
  const maps = useMemo(() => makeBallMaps(1024), []);
  useEffect(
    () => () => {
      maps.map.dispose();
      maps.bumpMap.dispose();
    },
    [maps],
  );
  const mesh = useRef<THREE.Mesh>(null);
  const holder = useRef<THREE.Group>(null);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const axis = useMemo(() => new THREE.Vector3(), []);
  const idle = useMemo(() => new THREE.Vector3(0.05, 0.32, 0), []);

  useFrame((state, dt) => {
    const m = mesh.current;
    if (!m || !holder.current) return;
    const step = Math.min(dt, 1 / 30);
    if (!reducedMotion) {
      // Inercia: la velocidad se frena poco a poco hacia un giro lento de reposo.
      spin.omega.lerp(idle, 1 - Math.exp(-step * 1.1));
      const w = spin.omega.length();
      if (w > 1e-4) {
        axis.copy(spin.omega).normalize();
        q.setFromAxisAngle(axis, w * step);
        m.quaternion.premultiply(q);
      }
      // Rebote: muelle amortiguado en escala, sin tocar la geometría.
      spin.bump *= Math.exp(-step * 4);
      const s = 1 + Math.sin(state.clock.elapsedTime * 16) * 0.035 * spin.bump;
      holder.current.scale.set(s, 2 - s, s);
      const lift = spin.hovering ? 0.06 : 0;
      holder.current.position.y = THREE.MathUtils.damp(holder.current.position.y, lift, 6, step);
    }
  });
  return (
    <group ref={holder}>
      <mesh ref={mesh} rotation={[0.35, 0.4, -0.25]}>
        <sphereGeometry args={[1, 128, 96]} />
        <meshPhysicalMaterial
          map={maps.map}
          bumpMap={maps.bumpMap}
          bumpScale={1.1}
          roughness={0.62}
          clearcoat={0.18}
          clearcoatRoughness={0.5}
          sheen={0.35}
          sheenColor="#ffb27a"
          sheenRoughness={0.6}
        />
      </mesh>
    </group>
  );
}

export default function HeroBall({ active, reducedMotion }: { active: boolean; reducedMotion: boolean }) {
  const spin = useMemo<Spin>(() => ({ omega: new THREE.Vector3(0.05, 0.32, 0), bump: 0, hovering: false }), []);
  return (
    <Canvas
      className="hero-ball-canvas"
      dpr={[1, 2]}
      frameloop={active ? "always" : "never"}
      camera={{ position: [0, 0, 4.2], fov: 32 }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
    >
      <PointerSpin spin={spin} reducedMotion={reducedMotion} />
      <ambientLight intensity={0.15} />
      <directionalLight position={[-3, 4, 3]} intensity={2.2} color="#fff1e4" />
      <pointLight position={[3, -1.5, 1.5]} intensity={18} color="#ff7a1a" distance={8} />
      <Float enabled={!reducedMotion} speed={1.2} rotationIntensity={0} floatIntensity={0.5} floatingRange={[-0.05, 0.05]}>
        <Ball spin={spin} reducedMotion={reducedMotion} />
      </Float>
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={3} position={[-3, 3, 4]} scale={[4, 2, 1]} color="#ffffff" />
        <Lightformer form="rect" intensity={1.4} position={[4, 0, 2]} scale={[2, 5, 1]} color="#ff9a52" />
        <Lightformer form="ring" intensity={0.8} position={[0, -4, 2]} scale={3} color="#7aa7ff" />
      </Environment>
    </Canvas>
  );
}
