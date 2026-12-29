import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { GeoSource, Geo } from "../../types";
import { SEV_HEX } from "../../utils/severity";
import { LAND_B64, LAND_H, LAND_W } from "./landmask";
import { disposeObject, glowTexture, hasWebGL, latLon, reducedMotion, visibleLoop } from "./util";

const R = 1;
interface Api { setData: (s: GeoSource[], hq: Geo["hq"], sel: string | null) => void; focus: (id: string | null) => void; dispose: () => void }

function landPositions(): Float32Array {
  const bin = atob(LAND_B64); const pts: number[] = [];
  for (let y = 0; y < LAND_H; y++) for (let x = 0; x < LAND_W; x++) {
    const i = y * LAND_W + x;
    if (bin.charCodeAt(i >> 3) & (1 << (i & 7))) {
      const lon = -180 + (x + 0.5) * (360 / LAND_W), lat = 90 - (y + 0.5) * (180 / LAND_H);
      const v = latLon(lat, lon, R * 1.004); pts.push(v.x, v.y, v.z);
    }
  }
  return new Float32Array(pts);
}

const dotMat = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { uSize: { value: 2.3 }, uColor: { value: new THREE.Color("#5CC8F5") }, uPR: { value: Math.min(devicePixelRatio, 2) } },
  vertexShader: `uniform float uSize; uniform float uPR; varying float vF;
    void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vec3 n = normalize(normalMatrix * position);
      vF = clamp(dot(n, normalize(-mv.xyz)), 0.0, 1.0); gl_PointSize = uSize * uPR * (2.6 / -mv.z) * (0.55 + vF * 0.6); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform vec3 uColor; varying float vF;
    void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard; float a = smoothstep(0.5, 0.15, d) * (0.18 + vF * 0.82);
      gl_FragColor = vec4(uColor * (0.6 + vF * 0.6), a); }`,
});

function build(host: HTMLDivElement, tip: HTMLDivElement, cb: { select: (id: string | null) => void; hover: (s: GeoSource | null) => void }): Api {
  const w0 = host.clientWidth || 600, h0 = host.clientHeight || 480;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w0, h0); host.appendChild(renderer.domElement);
  renderer.domElement.style.touchAction = "none"; renderer.domElement.setAttribute("aria-hidden", "true");
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, w0 / h0, 0.1, 50); camera.position.set(0, 0.5, 3.3);
  const controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enablePan: false, enableDamping: true, dampingFactor: 0.07, minDistance: 1.7, maxDistance: 5, rotateSpeed: 0.45, zoomSpeed: 0.6, autoRotate: !reducedMotion(), autoRotateSpeed: 0.55 });

  const globe = new THREE.Group(); scene.add(globe);
  // body
  globe.add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.995, 64, 48), new THREE.ShaderMaterial({
    uniforms: {}, vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - max(dot(vN,vV),0.0), 2.2); vec3 deep = vec3(0.035,0.06,0.11); vec3 rim = vec3(0.08,0.32,0.5);
      float lit = 0.5 + 0.5*dot(vN, normalize(vec3(-0.4,0.5,0.8))); gl_FragColor = vec4(mix(deep*(0.7+lit*0.6), rim, f*0.6), 1.0); }`,
  })));
  // graticule
  const gl: number[] = [];
  for (let lat = -60; lat <= 60; lat += 30) for (let i = 0; i < 96; i++) { const a = latLon(lat, (i / 96) * 360 - 180, R * 1.001), b = latLon(lat, ((i + 1) / 96) * 360 - 180, R * 1.001); gl.push(a.x, a.y, a.z, b.x, b.y, b.z); }
  for (let lon = -180; lon < 180; lon += 30) for (let i = 0; i < 64; i++) { const a = latLon(-90 + (i / 64) * 180, lon, R * 1.001), b = latLon(-90 + ((i + 1) / 64) * 180, lon, R * 1.001); gl.push(a.x, a.y, a.z, b.x, b.y, b.z); }
  const gg = new THREE.BufferGeometry(); gg.setAttribute("position", new THREE.Float32BufferAttribute(gl, 3));
  globe.add(new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.07 })));
  // land
  const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.BufferAttribute(landPositions(), 3));
  globe.add(new THREE.Points(lg, dotMat()));
  // atmosphere (rendered outside the rotating group)
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.16, 64, 48), new THREE.ShaderMaterial({
    transparent: true, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: `varying vec3 vN; void main(){ vN = normalize(normalMatrix*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vN; void main(){ float i = pow(0.68 - dot(vN, vec3(0.0,0.0,1.0)), 3.2); gl_FragColor = vec4(0.22,0.65,0.97,1.0) * clamp(i,0.0,1.0) * 1.1; }`,
  })));
  // stars
  const sp: number[] = []; for (let i = 0; i < 380; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(14 + Math.random() * 10); sp.push(v.x, v.y, v.z); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0x9fb4d0, size: 0.035, transparent: true, opacity: 0.55, sizeAttenuation: true })));

  const dyn = new THREE.Group(); globe.add(dyn);
  const glow = glowTexture("#ffffff");
  let sources: GeoSource[] = [], hq: Geo["hq"] | null = null, selected: string | null = null;
  const markers: { id: string; src: GeoSource; pos: THREE.Vector3; ring: THREE.Mesh; core: THREE.Mesh; hit: THREE.Mesh; phase: number }[] = [];
  const arcs: { id: string; curve: THREE.QuadraticBezierCurve3; line: THREE.Line; trail: THREE.Points; speed: number; off: number; hex: string }[] = [];
  const bursts: { mesh: THREE.Mesh; t: number }[] = [];
  const prev = new Map<string, number>();
  let hoverId: string | null = null, focusDir: THREE.Vector3 | null = null;

  function clearDyn() { while (dyn.children.length) { const c = dyn.children[0]; dyn.remove(c); disposeObject(c); } markers.length = 0; arcs.length = 0; bursts.length = 0; }
  function ringMesh(pos: THREE.Vector3, color: string, inner: number, outer: number) {
    const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    m.position.copy(pos); m.lookAt(pos.clone().multiplyScalar(2)); return m;
  }
  function setData(s: GeoSource[], h: Geo["hq"], sel: string | null) {
    const changed = s !== sources || h !== hq;
    selected = sel; if (!changed) { restyle(); return; }
    // burst on count increase
    const toBurst = s.filter((x) => (prev.get(x.id) ?? x.events) < x.events).map((x) => x.id);
    sources = s; hq = h; clearDyn();
    const hqPos = latLon(h.lat, h.lon, R * 1.008);
    const hc = new THREE.Mesh(new THREE.SphereGeometry(0.022, 20, 16), new THREE.MeshBasicMaterial({ color: "#38BDF8" })); hc.position.copy(hqPos); dyn.add(hc);
    const hs = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: "#38BDF8", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); hs.scale.setScalar(0.28); hs.position.copy(hqPos); dyn.add(hs);
    const hr = ringMesh(hqPos, "#38BDF8", 0.04, 0.046); dyn.add(hr); markers.push({ id: "__hq", src: null as any, pos: hqPos, ring: hr, core: hc, hit: hc, phase: 0 });
    for (const src of s) {
      const hex = SEV_HEX[src.severity]; const pos = latLon(src.lat, src.lon, R * 1.008); const size = 0.012 + Math.min(0.016, Math.log2(1 + src.events) * 0.0035);
      const core = new THREE.Mesh(new THREE.SphereGeometry(size, 16, 12), new THREE.MeshBasicMaterial({ color: hex })); core.position.copy(pos); dyn.add(core);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: hex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 })); halo.scale.setScalar(0.13 + size * 3); halo.position.copy(pos); dyn.add(halo);
      const ring = ringMesh(pos, hex, size * 1.8, size * 2.1); dyn.add(ring);
      const hit = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), new THREE.MeshBasicMaterial({ visible: false })); hit.position.copy(pos); hit.userData.id = src.id; dyn.add(hit);
      markers.push({ id: src.id, src, pos, ring, core, hit, phase: Math.random() * 6 });
      const angle = pos.angleTo(hqPos); const mid = pos.clone().add(hqPos).normalize().multiplyScalar(R * (1.12 + 0.34 * (angle / Math.PI)));
      const curve = new THREE.QuadraticBezierCurve3(pos, mid, hqPos);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(72)), new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity: 0.32 })); dyn.add(line);
      const tg = new THREE.BufferGeometry(); const N = 14; tg.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3));
      const cols = new Float32Array(N * 3); const c = new THREE.Color(hex); for (let i = 0; i < N; i++) { const k = 1 - i / N; cols[i * 3] = c.r * k; cols[i * 3 + 1] = c.g * k; cols[i * 3 + 2] = c.b * k; }
      tg.setAttribute("color", new THREE.BufferAttribute(cols, 3));
      const trail = new THREE.Points(tg, new THREE.PointsMaterial({ size: 0.028, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); dyn.add(trail);
      arcs.push({ id: src.id, curve, line, trail, speed: 0.22 + (src.risk / 100) * 0.35, off: Math.random(), hex });
    }
    toBurst.forEach((id) => { const m = markers.find((k) => k.id === id); if (m) { const b = ringMesh(m.pos, SEV_HEX[m.src.severity], 0.02, 0.03); dyn.add(b); bursts.push({ mesh: b, t: 0 }); } });
    s.forEach((x) => prev.set(x.id, x.events));
    restyle();
  }
  function restyle() {
    arcs.forEach((a) => { const on = a.id === selected; (a.line.material as THREE.LineBasicMaterial).opacity = selected ? (on ? 0.95 : 0.1) : 0.32; });
    markers.forEach((m) => { if (m.id !== "__hq") m.core.scale.setScalar(m.id === selected ? 1.6 : 1); });
  }
  function focus(id: string | null) {
    const m = markers.find((k) => k.id === id); controls.autoRotate = !id && !reducedMotion();
    focusDir = m ? m.pos.clone().normalize() : null;
  }

  const ray = new THREE.Raycaster(); const mouse = new THREE.Vector2(); let down: { x: number; y: number } | null = null;
  const dom = renderer.domElement;
  const pick = (e: PointerEvent) => {
    const r = dom.getBoundingClientRect(); mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(mouse, camera);
    const hits = ray.intersectObjects(markers.filter((m) => m.id !== "__hq").map((m) => m.hit), false)
      .filter((h) => h.object.getWorldPosition(new THREE.Vector3()).dot(camera.position) > 0.2);
    return hits[0]?.object.userData.id as string | undefined;
  };
  const onMove = (e: PointerEvent) => { const id = pick(e) ?? null; if (id !== hoverId) { hoverId = id; dom.style.cursor = id ? "pointer" : "grab"; cb.hover(id ? sources.find((s) => s.id === id) ?? null : null); } };
  const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; focusDir = null; };
  const onUp = (e: PointerEvent) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) { const id = pick(e); cb.select(id ?? null); } down = null; };
  dom.addEventListener("pointermove", onMove); dom.addEventListener("pointerdown", onDown); dom.addEventListener("pointerup", onUp);
  let resume = 0; controls.addEventListener("start", () => { controls.autoRotate = false; window.clearTimeout(resume); });
  controls.addEventListener("end", () => { window.clearTimeout(resume); resume = window.setTimeout(() => { if (!selected && !reducedMotion()) controls.autoRotate = true; }, 5000); });

  const ro = new ResizeObserver(() => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }); ro.observe(host);
  const v = new THREE.Vector3(); const slow = reducedMotion();
  const stop = visibleLoop(host, (dt, t) => {
    if (focusDir) { const d = camera.position.length(); camera.position.lerp(focusDir.clone().multiplyScalar(Math.min(d, 2.5)), 0.07); if (camera.position.clone().normalize().dot(focusDir) > 0.9995) focusDir = null; }
    controls.update();
    for (const m of markers) { const k = ((t * 0.9 + m.phase) % 2) / 2; if (m.id === "__hq") { m.ring.scale.setScalar(1 + k * 3); (m.ring.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - k); continue; }
      const hot = m.src.severity === "CRITICAL" || m.src.severity === "HIGH"; m.ring.scale.setScalar(slow ? 1.4 : 1 + k * (hot ? 3.4 : 2)); (m.ring.material as THREE.MeshBasicMaterial).opacity = slow ? 0.4 : 0.75 * (1 - k) * (hot ? 1 : 0.6); }
    for (const a of arcs) { const pos = a.trail.geometry.attributes.position as THREE.BufferAttribute; const N = pos.count;
      for (let i = 0; i < N; i++) { const u = (((t * a.speed + a.off - i * 0.012) % 1) + 1) % 1; a.curve.getPoint(u, v); pos.setXYZ(i, v.x, v.y, v.z); } pos.needsUpdate = true; }
    for (let i = bursts.length - 1; i >= 0; i--) { const b = bursts[i]; b.t += dt; b.mesh.scale.setScalar(1 + b.t * 14); (b.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - b.t * 1.1); if (b.t > 0.85) { dyn.remove(b.mesh); disposeObject(b.mesh); bursts.splice(i, 1); } }
    // tooltip follows the hovered marker
    const hm = hoverId ? markers.find((m) => m.id === hoverId) : null;
    if (hm) { const p = hm.pos.clone().applyMatrix4(globe.matrixWorld).project(camera); tip.style.opacity = "1"; tip.style.transform = `translate(${(p.x * 0.5 + 0.5) * host.clientWidth + 14}px, ${(-p.y * 0.5 + 0.5) * host.clientHeight - 12}px)`; } else tip.style.opacity = "0";
    renderer.render(scene, camera);
  });
  // face the home region on load
  const hqDir = latLon(13.08, 80.27, 1).normalize(); camera.position.copy(hqDir.multiplyScalar(3.3)).add(new THREE.Vector3(0, 0.55, 0)); controls.update();

  return { setData, focus, dispose: () => { stop(); ro.disconnect(); window.clearTimeout(resume); dom.removeEventListener("pointermove", onMove); dom.removeEventListener("pointerdown", onDown); dom.removeEventListener("pointerup", onUp); controls.dispose(); disposeObject(scene); glow.dispose(); renderer.dispose(); renderer.forceContextLoss(); dom.remove(); } };
}

export function ThreatGlobe({ geo, selectedId, onSelect, height = 520 }: { geo?: Geo; selectedId: string | null; onSelect: (id: string | null) => void; height?: number }) {
  const host = useRef<HTMLDivElement>(null), tip = useRef<HTMLDivElement>(null), api = useRef<Api | null>(null);
  const [hover, setHover] = useState<GeoSource | null>(null); const [failed, setFailed] = useState(false);
  const selRef = useRef(onSelect); selRef.current = onSelect;
  useEffect(() => {
    if (!host.current || !tip.current) return;
    if (!hasWebGL()) { setFailed(true); return; }
    try { api.current = build(host.current, tip.current, { select: (id) => selRef.current(id), hover: setHover }); } catch { setFailed(true); return; }
    return () => { api.current?.dispose(); api.current = null; };
  }, []);
  useEffect(() => { if (geo) api.current?.setData(geo.sources, geo.hq, selectedId); }, [geo, selectedId]);
  useEffect(() => { api.current?.focus(selectedId); }, [selectedId]);
  if (failed) return <div style={{ height }} className="grid place-items-center text-center text-dim p-6"><div><div className="font-medium text-ink mb-1">3D view unavailable</div>WebGL isn't supported on this device. The source list below has the same information.</div></div>;
  return (
    <div className="relative" style={{ height }}>
      <div ref={host} className="absolute inset-0 cursor-grab active:cursor-grabbing" />
      <div ref={tip} className="pointer-events-none absolute left-0 top-0 z-10 w-56 rounded-lg border border-line-strong bg-elevated/95 p-3 text-xs opacity-0 shadow-xl backdrop-blur transition-opacity">
        {hover && <><div className="flex items-center justify-between"><span className="font-semibold text-ink">{hover.city}, {hover.country}</span><span className="mono" style={{ color: SEV_HEX[hover.severity] }}>{hover.risk}</span></div>
          <div className="mt-1 text-dim">{hover.events} suspicious events · {hover.severity.toLowerCase()}</div><div className="mt-0.5 text-mute">{hover.top_event}</div><div className="mono mt-1 text-mute">{hover.ip}</div></>}
      </div>
    </div>
  );
}
