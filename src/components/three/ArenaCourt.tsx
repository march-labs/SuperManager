import { Html, MeshReflectorMaterial, PerformanceMonitor, useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { asset } from "../../lib/data";
import { money, pts } from "../../lib/format";
import { POSITION_LABEL } from "../../lib/rules";
import { SLOT_POSITIONS } from "../../lib/slots";
import type { CourtSlot } from "../../lib/useWorkspace";
import type { Player } from "../../lib/types";

// Media pista FIBA: 15 m x 14 m. La canasta queda en z negativo.
const COURT_W = 15;
const COURT_D = 14;
const ACCENT = "#ff7a1a";
const SLOT_COORDS: [number, number][] = [
  [-1.9, 3.0],
  [1.9, 3.0],
  [-5.7, -3.6],
  [5.7, -3.6],
  [-4.7, 0.6],
  [4.7, 0.6],
  [-1.55, -4.3],
  [1.55, -4.3],
  [-2.7, -1.6],
  [2.7, -1.6],
];

interface Props {
  slots: CourtSlot[];
  teamShort: (teamId: number) => string;
  onSlotClick?: (index: number) => void;
  reducedMotion: boolean;
  active: boolean;
  compact: boolean;
}

// ---------------------------------------------------------------- texturas

function makeParquet(): THREE.CanvasTexture {
  const scale = 110;
  const w = COURT_W * scale;
  const h = COURT_D * scale;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const plank = 0.4 * scale;
  for (let x = 0; x < w; x += plank) {
    let y = -rnd() * 3 * scale;
    while (y < h) {
      const len = (2 + rnd() * 3) * scale;
      g.fillStyle = `hsl(${28 + rnd() * 5}, ${52 + rnd() * 10}%, ${52 + rnd() * 7}%)`;
      g.fillRect(x, y, plank, len);
      g.fillStyle = "rgba(60, 30, 10, 0.22)";
      g.fillRect(x, y, 1.5, len);
      g.fillRect(x, y, plank, 1.5);
      y += len;
    }
  }
  g.globalAlpha = 0.06;
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = rnd() > 0.5 ? "#3b1d08" : "#ffe2bf";
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 12 + rnd() * 70);
  }
  g.globalAlpha = 1;

  const X = (m: number) => w / 2 + m * scale;
  const Y = (m: number) => m * scale;
  const basketY = 1.575;
  // Zona pintada en tono madera oscuro.
  g.fillStyle = "rgba(70, 30, 8, 0.55)";
  g.fillRect(X(-2.45), Y(0), 4.9 * scale, 5.8 * scale);

  g.strokeStyle = "rgba(255,255,255,0.92)";
  g.lineWidth = 0.05 * scale;
  g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
  g.strokeRect(X(-2.45), Y(0), 4.9 * scale, 5.8 * scale);
  g.beginPath();
  g.arc(X(0), Y(5.8), 1.8 * scale, 0, Math.PI);
  g.stroke();
  g.setLineDash([0.3 * scale, 0.3 * scale]);
  g.beginPath();
  g.arc(X(0), Y(5.8), 1.8 * scale, Math.PI, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  const r3 = 6.75, side = 6.6;
  const yJoin = basketY + Math.sqrt(r3 * r3 - side * side);
  g.beginPath();
  g.moveTo(X(-side), Y(0));
  g.lineTo(X(-side), Y(yJoin));
  g.arc(X(0), Y(basketY), r3 * scale, Math.atan2(yJoin - basketY, -side), Math.atan2(yJoin - basketY, side), true);
  g.lineTo(X(side), Y(0));
  g.stroke();
  g.beginPath();
  g.arc(X(0), Y(basketY), 1.25 * scale, 0, Math.PI);
  g.stroke();
  g.beginPath();
  g.arc(X(0), Y(COURT_D), 1.8 * scale, Math.PI, Math.PI * 2);
  g.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Degradado radial para halos en el suelo (aditivo). */
function makeGlow(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.45)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// ---------------------------------------------------------------- pista

function Floor({ quality }: { quality: "high" | "low" }) {
  const tex = useMemo(makeParquet, []);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <group>
      {/* Suelo exterior oscuro que se funde con el fondo */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.01, 0]}>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial color="#0b0b0d" roughness={0.9} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2}>
        <planeGeometry args={[COURT_W, COURT_D]} />
        {quality === "high" ? (
          <MeshReflectorMaterial
            map={tex}
            resolution={512}
            blur={[280, 90]}
            mixBlur={1}
            mixStrength={1.6}
            mixContrast={1}
            mirror={0.45}
            depthScale={0.6}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.2}
            roughness={0.55}
            metalness={0.08}
          />
        ) : (
          <meshStandardMaterial map={tex} roughness={0.38} metalness={0.05} />
        )}
      </mesh>
      <Hoop />
    </group>
  );
}

function Hoop() {
  return (
    <group position={[0, 0, -COURT_D / 2]}>
      <mesh position={[0, 3.05 * 0.6, 1.2]}>
        <boxGeometry args={[1.8, 1.05, 0.04]} />
        <meshPhysicalMaterial color="#ffffff" transmission={0.85} roughness={0.05} thickness={0.04} transparent opacity={0.5} />
      </mesh>
      <mesh position={[0, 1.55, 1.575]} rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.23, 0.022, 12, 48]} />
        <meshStandardMaterial color={ACCENT} emissive={ACCENT} emissiveIntensity={0.6} roughness={0.35} />
      </mesh>
      <mesh position={[0, 1.0, 0.7]}>
        <boxGeometry args={[0.1, 2.0, 0.1]} />
        <meshStandardMaterial color="#2a2a2e" metalness={0.6} roughness={0.4} />
      </mesh>
    </group>
  );
}

// ---------------------------------------------------------------- fichas

/** Estado compartido del arrastre: si el puntero se ha movido, no es un clic. */
interface DragState {
  azimuth: number;
  target: number;
  velocity: number;
  dragging: boolean;
  moved: boolean;
}

function PhotoDisc({ url, radius = 0.6, dim = false }: { url: string; radius?: number; dim?: boolean }) {
  const tex = useTexture(url);
  useMemo(() => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(1, 5 / 6);
    tex.offset.set(0, 1 / 6);
    tex.anisotropy = 4;
  }, [tex]);
  return (
    <mesh position={[0, 0, 0.012]}>
      <circleGeometry args={[radius, 48]} />
      <meshBasicMaterial map={tex} toneMapped={false} color={dim ? "#7c7c80" : "#ffffff"} transparent />
    </mesh>
  );
}

const easeOutBack = (k: number) => {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
};
const easeOutCubic = (k: number) => 1 - Math.pow(1 - k, 3);

function Token({
  slot,
  index,
  coord,
  glow,
  onClick,
  teamShort,
  reducedMotion,
  compact,
  drag,
}: {
  slot: CourtSlot & { player: Player };
  index: number;
  coord: [number, number];
  glow: THREE.Texture;
  onClick?: () => void;
  teamShort: (id: number) => string;
  reducedMotion: boolean;
  compact: boolean;
  drag: DragState;
}) {
  const { player, highlight = false, ghost, delta, order = 0 } = slot;
  const group = useRef<THREE.Group>(null);
  const disc = useRef<THREE.Group>(null);
  const ghostRef = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);
  const born = useRef<number | null>(null);
  const camera = useThree((s) => s.camera);
  const injured = player.status !== "fit";
  // Los fichajes entran uno detrás de otro; el resto, en cascada rápida.
  const delay = highlight ? 0.45 + order * 0.32 : index * 0.04;

  useFrame((state, dt) => {
    if (!group.current || !disc.current) return;
    const t = state.clock.elapsedTime;
    if (born.current === null) born.current = t;
    const age = Math.max(0, t - born.current - delay);
    const k = Math.min(1, age / 0.6);
    const appear = reducedMotion ? 1 : easeOutBack(k);
    // Caída desde arriba para los fichajes.
    const drop = highlight && !reducedMotion ? (1 - easeOutCubic(k)) * 2.2 : 0;
    const lift = hovered ? 0.28 : 0;
    const bob = reducedMotion ? 0 : Math.sin(t * 1.2 + index * 0.9) * 0.035;
    const y = 1.1 + lift + bob + drop;
    group.current.position.y = drop > 0 ? y : THREE.MathUtils.damp(group.current.position.y, y, 10, dt);
    group.current.scale.setScalar(Math.max(0.0001, appear * (hovered ? 1.07 : 1)));
    disc.current.quaternion.copy(camera.quaternion);

    if (ghostRef.current) {
      // El que sale: aparece en el sitio, se aparta y se apaga.
      const gk = reducedMotion ? 1 : easeOutCubic(Math.min(1, Math.max(0, t - born.current - delay + 0.35) / 0.7));
      ghostRef.current.position.set(-0.78 * gk, 0.42 * gk, -0.05);
      ghostRef.current.scale.setScalar(1 - 0.48 * gk);
      ghostRef.current.visible = gk > 0.001;
    }
    if (halo.current) {
      const pulse = highlight && !reducedMotion ? 0.78 + Math.sin(t * 3 + order) * 0.22 : 1;
      (halo.current.material as THREE.MeshBasicMaterial).opacity = (highlight ? 0.95 : 0.26) * pulse * Math.min(1, k * 1.4 + (reducedMotion ? 1 : 0));
    }
  });

  return (
    <group position={[coord[0], 0, coord[1]]}>
      <mesh ref={halo} rotation-x={-Math.PI / 2} position={[0, 0.012, 0]}>
        <planeGeometry args={[highlight ? 3.1 : 2.2, highlight ? 3.1 : 2.2]} />
        <meshBasicMaterial map={glow} color={highlight ? ACCENT : "#ffffff"} transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0} />
      </mesh>
      <group ref={group} position={[0, 1.1, 0]}>
        <group
          ref={disc}
          onClick={(e) => {
            e.stopPropagation();
            if (!drag.moved) onClick?.();
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHovered(true);
            if (onClick) document.body.style.cursor = "pointer";
          }}
          onPointerOut={() => {
            setHovered(false);
            document.body.style.cursor = "";
          }}
        >
          {ghost && (
            <group ref={ghostRef} visible={false}>
              <mesh>
                <circleGeometry args={[0.66, 48]} />
                <meshBasicMaterial color="#3a3a3e" />
              </mesh>
              {ghost.photo && (
                <Suspense fallback={null}>
                  <PhotoDisc url={asset(ghost.photo)!} radius={0.6} dim />
                </Suspense>
              )}
            </group>
          )}
          <mesh>
            <circleGeometry args={[0.7, 56]} />
            <meshBasicMaterial color={highlight ? ACCENT : "#f5f5f7"} toneMapped={false} />
          </mesh>
          <mesh position={[0, 0, 0.006]}>
            <circleGeometry args={[0.63, 56]} />
            <meshBasicMaterial color="#2c2c30" />
          </mesh>
          {player.photo && (
            <Suspense fallback={null}>
              <PhotoDisc url={asset(player.photo)!} />
            </Suspense>
          )}
          <Html
            position={[0, compact ? -0.88 : -0.98, 0]}
            center
            distanceFactor={compact ? 10 : 12}
            zIndexRange={[20, 0]}
            style={{ pointerEvents: "none" }}
          >
            <div className={`token-label${highlight ? " is-new" : ""}${injured ? " is-out" : ""}${compact ? " compact" : ""}`}>
              <span className="token-name">{compact ? player.nick ?? player.shortName : player.shortName}</span>
              {!compact && (
                <span className="token-meta">
                  {teamShort(player.teamId)} {money(player.price)}
                </span>
              )}
            </div>
          </Html>
          {highlight && delta != null && (
            <Html position={[0.62, 0.62, 0]} center distanceFactor={compact ? 10 : 12} zIndexRange={[21, 0]} style={{ pointerEvents: "none" }}>
              <span className="token-delta">+{pts(delta)}</span>
            </Html>
          )}
        </group>
      </group>
    </group>
  );
}

function EmptySlot({ index, coord, glow, onClick, drag }: { index: number; coord: [number, number]; glow: THREE.Texture; onClick?: () => void; drag: DragState }) {
  const ring = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);
  useFrame((state, dt) => {
    if (!ring.current) return;
    const breathe = 1 + Math.sin(state.clock.elapsedTime * 1.6 + index) * 0.03;
    ring.current.scale.setScalar(THREE.MathUtils.damp(ring.current.scale.x, (hovered ? 1.15 : 1) * breathe, 12, dt));
  });
  return (
    <group position={[coord[0], 0.015, coord[1]]}>
      <mesh rotation-x={-Math.PI / 2}>
        <planeGeometry args={[2, 2]} />
        <meshBasicMaterial map={glow} color="#ffffff" transparent opacity={hovered ? 0.4 : 0.18} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh
        ref={ring}
        rotation-x={-Math.PI / 2}
        position={[0, 0.005, 0]}
        onClick={(e) => {
          e.stopPropagation();
          if (!drag.moved) onClick?.();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          if (onClick) document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = "";
        }}
      >
        <ringGeometry args={[0.6, 0.66, 56]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.7} />
      </mesh>
      <Html position={[0, 0.02, 0]} center distanceFactor={12} zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
        <div className="slot-label">{POSITION_LABEL[SLOT_POSITIONS[index]]}</div>
      </Html>
    </group>
  );
}

// ---------------------------------------------------------------- cámara

const MAX_AZIMUTH = 0.55; // ~31°

/** Arrastre horizontal para girar la cancha (con inercia y tope suave). */
function DragOrbit({ drag, reducedMotion }: { drag: DragState; reducedMotion: boolean }) {
  const el = useThree((s) => s.gl.domElement);
  useEffect(() => {
    let lastX = 0, startX = 0, lastT = 0;
    const down = (e: PointerEvent) => {
      drag.dragging = true;
      drag.moved = false;
      startX = lastX = e.clientX;
      lastT = performance.now();
      drag.velocity = 0;
    };
    const move = (e: PointerEvent) => {
      if (!drag.dragging) return;
      const now = performance.now();
      const dx = e.clientX - lastX;
      if (Math.abs(e.clientX - startX) > 6) drag.moved = true;
      const w = el.clientWidth || 1;
      const delta = (-dx / w) * 2.4;
      drag.target = THREE.MathUtils.clamp(drag.target + delta, -MAX_AZIMUTH * 1.15, MAX_AZIMUTH * 1.15);
      drag.velocity = delta / Math.max(1, now - lastT) * 16;
      lastX = e.clientX;
      lastT = now;
    };
    const up = () => {
      drag.dragging = false;
      // El clic llega después de pointerup: se limpia en el siguiente tick.
      setTimeout(() => (drag.moved = false), 0);
    };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [el, drag]);

  useFrame((_, dt) => {
    if (!drag.dragging && !reducedMotion) {
      // Inercia y vuelta suave dentro del tope.
      drag.target += drag.velocity;
      drag.velocity *= Math.exp(-dt * 5);
      drag.target = THREE.MathUtils.damp(drag.target, THREE.MathUtils.clamp(drag.target, -MAX_AZIMUTH, MAX_AZIMUTH), 6, dt);
    }
    drag.azimuth = THREE.MathUtils.damp(drag.azimuth, drag.target, reducedMotion ? 30 : 9, dt);
  });
  return null;
}

function CameraRig({ reducedMotion, compact, drag }: { reducedMotion: boolean; compact: boolean; drag: DragState }) {
  const { camera, pointer, size } = useThree();
  const target = useMemo(() => new THREE.Vector3(0, 0, compact ? 0.9 : 0.5), [compact]);
  const radius = compact ? 25.5 : 23.5;

  // En escritorio la cancha se encuadra a la izquierda (sin deformar la perspectiva)
  // para dejar sitio a la tarjeta de la derecha.
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    if (compact) cam.clearViewOffset();
    else cam.setViewOffset(size.width, size.height, size.width * 0.13, 0, size.width, size.height);
    cam.updateProjectionMatrix();
    return () => {
      cam.clearViewOffset();
      cam.updateProjectionMatrix();
    };
  }, [camera, size.width, size.height, compact]);
  const baseElev = compact ? 1.22 : 0.74; // rad
  const intro = useRef(reducedMotion ? 1 : 0);
  const tmp = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, dt) => {
    intro.current = Math.min(1, intro.current + dt * 0.7);
    const introK = easeOutCubic(intro.current);
    // Al bajar por la página la cámara pasa de más cenital a perspectiva de pabellón.
    const scroll = reducedMotion ? 0 : THREE.MathUtils.clamp(window.scrollY / 700, 0, 1);
    const elev = baseElev + (compact ? 0.06 : 0.16) - scroll * (compact ? 0.12 : 0.26) + (1 - introK) * 0.25;
    const az = drag.azimuth + (reducedMotion ? 0 : pointer.x * 0.05);
    const r = radius * (1 + (1 - introK) * 0.25);
    tmp.set(
      target.x + r * Math.cos(elev) * Math.sin(az),
      target.y + r * Math.sin(elev) + (reducedMotion ? 0 : pointer.y * 0.4),
      target.z + r * Math.cos(elev) * Math.cos(az),
    );
    camera.position.lerp(tmp, 1 - Math.exp(-dt * 8));
    camera.lookAt(target);
  });
  return null;
}

// ---------------------------------------------------------------- escena

export default function ArenaCourt({ slots, teamShort, onSlotClick, reducedMotion, active, compact }: Props) {
  const glow = useMemo(makeGlow, []);
  const [quality, setQuality] = useState<"high" | "low">(compact ? "low" : "high");
  const [dpr, setDpr] = useState(compact ? 1.5 : 1.75);
  const drag = useMemo<DragState>(() => ({ azimuth: 0, target: 0, velocity: 0, dragging: false, moved: false }), []);
  // Cada recomendación nueva vuelve a lanzar la animación de entrada.
  const key = slots.map((s) => `${s.player?.id ?? "x"}${s.highlight ? "*" : ""}`).join(",");

  return (
    <Canvas
      className="court-canvas"
      dpr={dpr}
      frameloop={active ? "always" : "never"}
      camera={{ fov: 34, near: 0.1, far: 120, position: [0, 20, 22] }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      onPointerMissed={() => (document.body.style.cursor = "")}
    >
      <PerformanceMonitor
        onDecline={() => {
          setQuality("low");
          setDpr(1);
        }}
      />
      <fog attach="fog" args={["#0b0b0d", 24, 46]} />
      <ambientLight intensity={0.35} />
      <hemisphereLight args={["#ffe9d6", "#0b0b0d", 0.55]} />
      <spotLight position={[0, 16, 2]} angle={0.62} penumbra={0.9} intensity={420} distance={40} decay={2} color="#fff3e6" />
      <pointLight position={[-9, 5, 6]} intensity={30} color="#7aa7ff" distance={22} />
      <DragOrbit drag={drag} reducedMotion={reducedMotion} />
      <CameraRig reducedMotion={reducedMotion} compact={compact} drag={drag} />
      <Floor quality={quality} />
      <group key={key}>
        {slots.map((slot, i) =>
          slot.player ? (
            <Token
              key={`${i}-${slot.player.id}`}
              index={i}
              coord={SLOT_COORDS[i]}
              glow={glow}
              slot={slot as CourtSlot & { player: Player }}
              teamShort={teamShort}
              onClick={onSlotClick ? () => onSlotClick(i) : undefined}
              reducedMotion={reducedMotion}
              compact={compact}
              drag={drag}
            />
          ) : (
            <EmptySlot
              key={`${i}-empty`}
              index={i}
              coord={SLOT_COORDS[i]}
              glow={glow}
              drag={drag}
              onClick={onSlotClick ? () => onSlotClick(i) : undefined}
            />
          ),
        )}
      </group>
    </Canvas>
  );
}
