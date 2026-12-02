import { Html, MeshReflectorMaterial, PerformanceMonitor, useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { asset } from "../../lib/data";
import { money } from "../../lib/format";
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

function PhotoDisc({ url }: { url: string }) {
  const tex = useTexture(url);
  useMemo(() => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(1, 5 / 6);
    tex.offset.set(0, 1 / 6);
    tex.anisotropy = 4;
  }, [tex]);
  return (
    <mesh position={[0, 0, 0.012]}>
      <circleGeometry args={[0.6, 48]} />
      <meshBasicMaterial map={tex} toneMapped={false} />
    </mesh>
  );
}

function Token({
  player,
  highlight,
  index,
  coord,
  glow,
  onClick,
  teamShort,
  reducedMotion,
  compact,
}: {
  player: Player;
  highlight: boolean;
  index: number;
  coord: [number, number];
  glow: THREE.Texture;
  onClick?: () => void;
  teamShort: (id: number) => string;
  reducedMotion: boolean;
  compact: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const disc = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);
  const born = useRef<number | null>(null);
  const camera = useThree((s) => s.camera);
  const injured = player.status !== "fit";

  useFrame((state, dt) => {
    if (!group.current || !disc.current) return;
    const t = state.clock.elapsedTime;
    if (born.current === null) born.current = t + index * 0.05;
    const age = Math.max(0, t - born.current);
    // Entrada con un ligero rebote (easeOutBack), solo transform.
    const k = Math.min(1, age / 0.6);
    const c1 = 1.70158, c3 = c1 + 1;
    const appear = reducedMotion ? 1 : 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
    const lift = hovered ? 0.28 : 0;
    const bob = reducedMotion ? 0 : Math.sin(t * 1.2 + index * 0.9) * 0.035;
    group.current.position.y = THREE.MathUtils.damp(group.current.position.y, 1.1 + lift + bob, 10, dt);
    group.current.scale.setScalar(Math.max(0.0001, appear * (hovered ? 1.07 : 1)));
    disc.current.quaternion.copy(camera.quaternion);
    if (halo.current) {
      const pulse = highlight && !reducedMotion ? 0.75 + Math.sin(t * 3) * 0.25 : 1;
      (halo.current.material as THREE.MeshBasicMaterial).opacity = (highlight ? 0.9 : 0.28) * pulse * Math.min(1, appear);
    }
  });

  return (
    <group position={[coord[0], 0, coord[1]]}>
      <mesh ref={halo} rotation-x={-Math.PI / 2} position={[0, 0.012, 0]}>
        <planeGeometry args={[highlight ? 3 : 2.2, highlight ? 3 : 2.2]} />
        <meshBasicMaterial
          map={glow}
          color={highlight ? ACCENT : "#ffffff"}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <group ref={group} position={[0, 1.1, 0]}>
        <group
          ref={disc}
          onClick={(e) => {
            e.stopPropagation();
            onClick?.();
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
        </group>
      </group>
    </group>
  );
}

function EmptySlot({ index, coord, glow, onClick }: { index: number; coord: [number, number]; glow: THREE.Texture; onClick?: () => void }) {
  const ring = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);
  useFrame((_, dt) => {
    if (!ring.current) return;
    ring.current.scale.setScalar(THREE.MathUtils.damp(ring.current.scale.x, hovered ? 1.15 : 1, 12, dt));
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
          onClick?.();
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

function CameraRig({ reducedMotion, compact }: { reducedMotion: boolean; compact: boolean }) {
  const { camera, pointer } = useThree();
  const base = useMemo(() => (compact ? new THREE.Vector3(0, 24, 9.5) : new THREE.Vector3(0, 13.5, 15.5)), [compact]);
  const target = useMemo(() => new THREE.Vector3(0, 0, compact ? 0.9 : 0.3), [compact]);
  const intro = useRef(reducedMotion ? 1 : 0);
  useEffect(() => {
    camera.position.copy(base).add(new THREE.Vector3(0, reducedMotion ? 0 : 4, reducedMotion ? 0 : 5));
    camera.lookAt(target);
  }, [camera, base, target, reducedMotion]);
  useFrame((_, dt) => {
    intro.current = Math.min(1, intro.current + dt * 0.8);
    const px = reducedMotion ? 0 : pointer.x * 1.2;
    const py = reducedMotion ? 0 : pointer.y * 0.5;
    camera.position.x = THREE.MathUtils.damp(camera.position.x, base.x + px, 3, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, base.y + py, 3, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, base.z, 2.4, dt);
    camera.lookAt(target);
  });
  return null;
}

// ---------------------------------------------------------------- escena

export default function ArenaCourt({ slots, teamShort, onSlotClick, reducedMotion, active, compact }: Props) {
  const glow = useMemo(makeGlow, []);
  const [quality, setQuality] = useState<"high" | "low">(compact ? "low" : "high");
  const [dpr, setDpr] = useState(compact ? 1.5 : 1.75);

  return (
    <Canvas
      className="court-canvas"
      dpr={dpr}
      frameloop={active ? "always" : "never"}
      camera={{ fov: 34, near: 0.1, far: 120, position: [0, 17, 20] }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      onPointerMissed={() => (document.body.style.cursor = "")}
    >
      <PerformanceMonitor
        onDecline={() => {
          setQuality("low");
          setDpr(1);
        }}
      />
      <fog attach="fog" args={["#0b0b0d", 22, 42]} />
      <ambientLight intensity={0.35} />
      <hemisphereLight args={["#ffe9d6", "#0b0b0d", 0.55]} />
      <spotLight position={[0, 16, 2]} angle={0.62} penumbra={0.9} intensity={420} distance={40} decay={2} color="#fff3e6" />
      <pointLight position={[-9, 5, 6]} intensity={30} color="#7aa7ff" distance={22} />
      <CameraRig reducedMotion={reducedMotion} compact={compact} />
      <Floor quality={quality} />
      {slots.map((slot, i) =>
        slot.player ? (
          <Token
            key={`${i}-${slot.player.id}`}
            index={i}
            coord={SLOT_COORDS[i]}
            glow={glow}
            player={slot.player}
            highlight={!!slot.highlight}
            teamShort={teamShort}
            onClick={onSlotClick ? () => onSlotClick(i) : undefined}
            reducedMotion={reducedMotion}
            compact={compact}
          />
        ) : (
          <EmptySlot key={`${i}-empty`} index={i} coord={SLOT_COORDS[i]} glow={glow} onClick={onSlotClick ? () => onSlotClick(i) : undefined} />
        ),
      )}
    </Canvas>
  );
}
