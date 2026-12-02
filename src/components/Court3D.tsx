import { ContactShadows, Html, RoundedBox, useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { asset } from "../lib/data";
import { money } from "../lib/format";
import { POSITION_LABEL } from "../lib/rules";
import type { Player } from "../lib/types";
import { SLOT_POSITIONS } from "../lib/slots";

// Media pista FIBA: 15 m de ancho x 14 m de fondo. Canasta en z negativo.
const COURT_W = 15;
const COURT_D = 14;
const SLOT_COORDS: [number, number][] = [
  // Bases: por encima de la línea de tres
  [-1.9, 3.0],
  [1.9, 3.0],
  // Aleros: esquinas y alas
  [-5.7, -3.6],
  [5.7, -3.6],
  [-4.7, 0.6],
  [4.7, 0.6],
  // Pívots: dentro y alrededor de la zona
  [-1.55, -4.3],
  [1.55, -4.3],
  [-2.7, -1.6],
  [2.7, -1.6],
];

export interface CourtSlot {
  player: Player | null;
  /** Jugador recién recomendado: se resalta. */
  highlight?: boolean;
}

interface Props {
  slots: CourtSlot[];
  teamShort: (teamId: number) => string;
  onSlotClick?: (index: number) => void;
  reducedMotion: boolean;
}

// ------------------------------------------------------------------ parqué

function makeCourtTexture(): THREE.CanvasTexture {
  const scale = 128; // px por metro
  const w = COURT_W * scale;
  const h = COURT_D * scale;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;

  // Lamas de arce con variación sutil de tono.
  const plank = 0.42 * scale;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let x = 0; x < w; x += plank) {
    let y = -rnd() * 3 * scale;
    while (y < h) {
      const len = (2.2 + rnd() * 2.8) * scale;
      const l = 74 + rnd() * 6;
      g.fillStyle = `hsl(${32 + rnd() * 4}, ${48 + rnd() * 8}%, ${l}%)`;
      g.fillRect(x, y, plank, len);
      g.fillStyle = "rgba(120, 72, 30, 0.10)";
      g.fillRect(x, y, 1.5, len);
      g.fillRect(x, y, plank, 1.5);
      y += len;
    }
  }
  // Veta muy suave
  g.globalAlpha = 0.05;
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rnd() > 0.5 ? "#7a4a1e" : "#fff6e8";
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 10 + rnd() * 60);
  }
  g.globalAlpha = 1;

  // Coordenadas de pista: origen en el centro de la línea de fondo.
  const X = (m: number) => w / 2 + m * scale;
  const Y = (m: number) => m * scale; // m desde la línea de fondo
  const basketY = 1.575;

  // Zona pintada (tono madera más oscuro, sin colores chillones).
  g.fillStyle = "rgba(150, 86, 38, 0.32)";
  g.fillRect(X(-2.45), Y(0), 4.9 * scale, 5.8 * scale);

  g.strokeStyle = "rgba(255, 255, 255, 0.95)";
  g.lineWidth = 0.05 * scale;
  g.lineCap = "round";

  // Perímetro
  g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
  // Zona y tiro libre
  g.strokeRect(X(-2.45), Y(0), 4.9 * scale, 5.8 * scale);
  g.beginPath();
  g.arc(X(0), Y(5.8), 1.8 * scale, 0, Math.PI);
  g.stroke();
  g.setLineDash([0.3 * scale, 0.3 * scale]);
  g.beginPath();
  g.arc(X(0), Y(5.8), 1.8 * scale, Math.PI, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  // Línea de tres (6,75 m, rectas a 0,9 m de las bandas)
  const r3 = 6.75;
  const side = 6.6;
  const yJoin = basketY + Math.sqrt(r3 * r3 - side * side);
  g.beginPath();
  g.moveTo(X(-side), Y(0));
  g.lineTo(X(-side), Y(yJoin));
  const a0 = Math.atan2(yJoin - basketY, -side);
  const a1 = Math.atan2(yJoin - basketY, side);
  g.arc(X(0), Y(basketY), r3 * scale, a0, a1, true);
  g.lineTo(X(side), Y(0));
  g.stroke();
  // Semicírculo de no carga
  g.beginPath();
  g.arc(X(0), Y(basketY), 1.25 * scale, 0, Math.PI);
  g.stroke();
  // Círculo central (mitad)
  g.beginPath();
  g.arc(X(0), Y(COURT_D), 1.8 * scale, Math.PI, Math.PI * 2);
  g.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function Court() {
  const texture = useMemo(makeCourtTexture, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <group>
      <RoundedBox args={[COURT_W + 0.6, 0.36, COURT_D + 0.6]} radius={0.16} smoothness={4} position={[0, -0.2, 0]}>
        <meshStandardMaterial color="#e9e6e1" roughness={0.9} />
      </RoundedBox>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.001, 0]} receiveShadow>
        <planeGeometry args={[COURT_W, COURT_D]} />
        <meshStandardMaterial map={texture} roughness={0.42} metalness={0.02} />
      </mesh>
      <Hoop />
    </group>
  );
}

function Hoop() {
  const baseZ = -COURT_D / 2;
  return (
    <group position={[0, 0, baseZ]}>
      <mesh position={[0, 1.6, 0.9]}>
        <boxGeometry args={[1.8, 1.05, 0.05]} />
        <meshPhysicalMaterial color="#ffffff" transmission={0.6} roughness={0.08} thickness={0.05} transparent opacity={0.75} />
      </mesh>
      <mesh position={[0, 1.35, 0.92]}>
        <boxGeometry args={[0.59, 0.45, 0.052]} />
        <meshBasicMaterial color="#ffffff" wireframe />
      </mesh>
      <mesh position={[0, 1.15, 1.575 - 0]} rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.23, 0.02, 12, 40]} />
        <meshStandardMaterial color="#EE6A1F" roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.8, 0.45]}>
        <boxGeometry args={[0.08, 1.6, 0.08]} />
        <meshStandardMaterial color="#d8d6d2" />
      </mesh>
    </group>
  );
}

// ------------------------------------------------------------------ fichas

function PhotoDisc({ url }: { url: string }) {
  const tex = useTexture(url);
  useMemo(() => {
    tex.colorSpace = THREE.SRGBColorSpace;
    // Las fotos son 5:6 (vertical): recortamos un cuadrado desde arriba.
    tex.repeat.set(1, 5 / 6);
    tex.offset.set(0, 1 / 6);
    tex.anisotropy = 4;
  }, [tex]);
  return (
    <mesh position={[0, 0, 0.012]}>
      <circleGeometry args={[0.62, 48]} />
      <meshBasicMaterial map={tex} toneMapped={false} />
    </mesh>
  );
}

function Token({
  player,
  highlight,
  index,
  coord,
  onClick,
  teamShort,
  reducedMotion,
}: {
  player: Player;
  highlight: boolean;
  index: number;
  coord: [number, number];
  onClick?: () => void;
  teamShort: (id: number) => string;
  reducedMotion: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const disc = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);
  const born = useRef<number | null>(null);
  const camera = useThree((s) => s.camera);
  const compact = useThree((s) => s.size.width < 640);
  const injured = player.status !== "fit";

  useFrame((state, dt) => {
    if (!group.current || !disc.current) return;
    const t = state.clock.elapsedTime;
    if (born.current === null) born.current = t + index * 0.06;
    const age = Math.max(0, t - born.current);
    const appear = reducedMotion ? 1 : 1 - Math.pow(1 - Math.min(1, age / 0.55), 3);
    const lift = hovered ? 0.25 : 0;
    const bob = reducedMotion ? 0 : Math.sin(t * 1.3 + index) * 0.04;
    group.current.position.y = THREE.MathUtils.damp(group.current.position.y, 1.05 + lift + bob, 8, dt);
    const s = appear * (hovered ? 1.08 : 1);
    group.current.scale.setScalar(Math.max(0.0001, s));
    // Las fichas miran siempre a la cámara (solo giro en Y para no deformarse).
    disc.current.quaternion.copy(camera.quaternion);
  });

  return (
    <group position={[coord[0], 0, coord[1]]}>
      {/* sombra / marca en el suelo */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.01, 0]}>
        <ringGeometry args={[0.5, highlight ? 0.72 : 0.6, 48]} />
        <meshBasicMaterial color={highlight ? "#EE6A1F" : "#1D1D1F"} transparent opacity={highlight ? 0.9 : 0.12} />
      </mesh>
      <group ref={group} position={[0, 1.05, 0]}>
        <group
          ref={disc}
          onClick={(e) => {
            e.stopPropagation();
            onClick?.();
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHovered(true);
            document.body.style.cursor = onClick ? "pointer" : "";
          }}
          onPointerOut={() => {
            setHovered(false);
            document.body.style.cursor = "";
          }}
        >
          <mesh>
            <circleGeometry args={[0.7, 48]} />
            <meshBasicMaterial color={highlight ? "#EE6A1F" : "#ffffff"} toneMapped={false} />
          </mesh>
          <mesh position={[0, 0, 0.006]}>
            <circleGeometry args={[0.64, 48]} />
            <meshBasicMaterial color="#e8e8ed" />
          </mesh>
          {player.photo && (
            <Suspense fallback={null}>
              <PhotoDisc url={asset(player.photo)!} />
            </Suspense>
          )}
          <Html
            position={[0, compact ? -0.86 : -0.98, 0]}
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

function EmptySlot({ index, coord, onClick }: { index: number; coord: [number, number]; onClick?: () => void }) {
  const ring = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);
  useFrame((_, dt) => {
    if (!ring.current) return;
    const target = hovered ? 1.12 : 1;
    ring.current.scale.setScalar(THREE.MathUtils.damp(ring.current.scale.x, target, 10, dt));
  });
  return (
    <group position={[coord[0], 0.02, coord[1]]}>
      <mesh
        ref={ring}
        rotation-x={-Math.PI / 2}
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
        <circleGeometry args={[0.66, 48]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={hovered ? 0.85 : 0.55} />
      </mesh>
      <Html position={[0, 0.02, 0]} center distanceFactor={12} zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
        <div className="slot-label">{POSITION_LABEL[SLOT_POSITIONS[index]]}</div>
      </Html>
    </group>
  );
}

// ------------------------------------------------------------------ cámara

function CameraRig({ reducedMotion }: { reducedMotion: boolean }) {
  const { camera, pointer, size } = useThree();
  const narrow = size.width < 640;
  const base = useMemo(
    () => (narrow ? new THREE.Vector3(0, 24, 9.5) : new THREE.Vector3(0, 14.2, 15.4)),
    [narrow],
  );
  const target = useMemo(() => new THREE.Vector3(0, 0, narrow ? 0.9 : 0.2), [narrow]);
  useEffect(() => {
    camera.position.copy(base);
    camera.lookAt(target);
  }, [camera, base, target]);
  useFrame((_, dt) => {
    if (reducedMotion) return;
    const tx = base.x + pointer.x * 1.4;
    const ty = base.y + pointer.y * 0.6;
    camera.position.x = THREE.MathUtils.damp(camera.position.x, tx, 2.5, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, ty, 2.5, dt);
    camera.lookAt(target);
  });
  return null;
}

// ------------------------------------------------------------------ escena

export default function Court3D({ slots, teamShort, onSlotClick, reducedMotion }: Props) {
  return (
    <Canvas
      className="court-canvas"
      dpr={[1, 2]}
      camera={{ fov: 34, near: 0.1, far: 100, position: [0, 12.6, 12.2] }}
      gl={{ antialias: true, alpha: true }}
      onPointerMissed={() => (document.body.style.cursor = "")}
    >
      <ambientLight intensity={0.9} />
      <directionalLight position={[6, 14, 8]} intensity={1.6} />
      <hemisphereLight args={["#ffffff", "#d8cfc4", 0.6]} />
      <CameraRig reducedMotion={reducedMotion} />
      <Court />
      {slots.map((slot, i) =>
        slot.player ? (
          <Token
            key={`${i}-${slot.player.id}`}
            index={i}
            coord={SLOT_COORDS[i]}
            player={slot.player}
            highlight={!!slot.highlight}
            teamShort={teamShort}
            onClick={onSlotClick ? () => onSlotClick(i) : undefined}
            reducedMotion={reducedMotion}
          />
        ) : (
          <EmptySlot key={`${i}-empty`} index={i} coord={SLOT_COORDS[i]} onClick={onSlotClick ? () => onSlotClick(i) : undefined} />
        ),
      )}
      <ContactShadows position={[0, -0.39, 0]} scale={26} blur={2.6} opacity={0.32} far={4} />
    </Canvas>
  );
}
