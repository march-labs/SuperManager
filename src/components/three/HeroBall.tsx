import { Environment, Float, Lightformer } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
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

function Ball({ reducedMotion }: { reducedMotion: boolean }) {
  const maps = useMemo(() => makeBallMaps(1024), []);
  useEffect(() => () => {
    maps.map.dispose();
    maps.bumpMap.dispose();
  }, [maps]);
  const mesh = useRef<THREE.Mesh>(null);
  useFrame((state, dt) => {
    const m = mesh.current;
    if (!m) return;
    if (!reducedMotion) m.rotation.y += dt * 0.25;
    // Inclinación suave hacia el puntero.
    const tx = reducedMotion ? 0.35 : 0.35 + state.pointer.y * 0.18;
    const tz = reducedMotion ? -0.25 : -0.25 + state.pointer.x * 0.18;
    m.rotation.x = THREE.MathUtils.damp(m.rotation.x, tx, 3, dt);
    m.rotation.z = THREE.MathUtils.damp(m.rotation.z, tz, 3, dt);
  });
  return (
    <mesh ref={mesh} rotation={[0.35, 0, -0.25]}>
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
  );
}

export default function HeroBall({ active, reducedMotion }: { active: boolean; reducedMotion: boolean }) {
  return (
    <Canvas
      className="hero-ball-canvas"
      dpr={[1, 2]}
      frameloop={active ? "always" : "never"}
      camera={{ position: [0, 0, 4.2], fov: 32 }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
    >
      <ambientLight intensity={0.15} />
      <directionalLight position={[-3, 4, 3]} intensity={2.2} color="#fff1e4" />
      <pointLight position={[3, -1.5, 1.5]} intensity={18} color="#ff7a1a" distance={8} />
      <Float enabled={!reducedMotion} speed={1.4} rotationIntensity={0} floatIntensity={0.6} floatingRange={[-0.06, 0.06]}>
        <Ball reducedMotion={reducedMotion} />
      </Float>
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={3} position={[-3, 3, 4]} scale={[4, 2, 1]} color="#ffffff" />
        <Lightformer form="rect" intensity={1.4} position={[4, 0, 2]} scale={[2, 5, 1]} color="#ff9a52" />
        <Lightformer form="ring" intensity={0.8} position={[0, -4, 2]} scale={3} color="#7aa7ff" />
      </Environment>
    </Canvas>
  );
}
