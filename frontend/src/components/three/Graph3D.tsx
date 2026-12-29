import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { GraphData } from "../../types";
import { SEV_HEX } from "../../utils/severity";
import { disposeObject, glowTexture, hasWebGL, reducedMotion, textSprite, visibleLoop } from "./util";

type N = GraphData["nodes"][number];
const hash = (s: string) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; };

/** Deterministic 3D force layout. `hub` is pinned at the origin. */
function radial(data: GraphData, hub: string): Map<string, THREE.Vector3> {
  const pos = new Map<string, THREE.Vector3>([[hub, new THREE.Vector3()]]);
  const direct = data.nodes.filter((n) => n.id !== hub && data.edges.some((e) => (e.from === hub && e.to === n.id) || (e.to === hub && e.from === n.id)));
  direct.forEach((n, i) => { // Fibonacci sphere, stretched wider than tall to suit wide cards
    const y = 1 - (2 * (i + 0.5)) / direct.length, r = Math.sqrt(1 - y * y), th = i * 2.399963;
    pos.set(n.id, new THREE.Vector3(Math.cos(th) * r * 4.1, y * 2.2, Math.sin(th) * r * 3.0));
  });
  data.nodes.forEach((n) => { if (pos.has(n.id)) return; const e = data.edges.find((x) => x.to === n.id || x.from === n.id); const par = e && pos.get(e.from === n.id ? e.to : e.from);
    pos.set(n.id, par ? par.clone().multiplyScalar(1.42).add(new THREE.Vector3((hash(n.id) - 0.5) * 0.5, -0.35, (hash(n.id + "z") - 0.5) * 0.5)) : new THREE.Vector3(hash(n.id) * 3, 0, 0)); });
  return pos;
}
export function layout(data: GraphData, hub?: string): Map<string, THREE.Vector3> {
  if (hub && data.nodes.some((n) => n.id === hub)) return radial(data, hub);
  const pos = new Map<string, THREE.Vector3>(); const vel = new Map<string, THREE.Vector3>();
  data.nodes.forEach((n) => { const a = hash(n.id) * Math.PI * 2, b = Math.acos(2 * hash(n.id + "y") - 1); pos.set(n.id, new THREE.Vector3(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)).multiplyScalar(2.2)); vel.set(n.id, new THREE.Vector3()); });
  if (hub && pos.has(hub)) pos.get(hub)!.set(0, 0, 0);
  const k = 2.1, ids = data.nodes.map((n) => n.id), d = new THREE.Vector3();
  for (let it = 0; it < 320; it++) {
    const cool = 1 - it / 320;
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      d.subVectors(pos.get(ids[i])!, pos.get(ids[j])!); const L = Math.max(d.length(), 0.05); d.multiplyScalar((k * k * 0.05) / (L * L)); // 1/r repulsion
      vel.get(ids[i])!.add(d); vel.get(ids[j])!.sub(d);
    }
    data.edges.forEach((e) => { const a = pos.get(e.from), b = pos.get(e.to); if (!a || !b) return; d.subVectors(b, a); const L = d.length(); d.multiplyScalar(((L - k) / Math.max(L, 0.01)) * 0.06); vel.get(e.from)!.add(d); vel.get(e.to)!.sub(d); });
    ids.forEach((id) => { const p = pos.get(id)!, v = vel.get(id)!; v.addScaledVector(p, -0.012); p.addScaledVector(v, 0.5 * cool + 0.05); v.multiplyScalar(0.6); });
    if (hub && pos.has(hub)) pos.get(hub)!.set(0, 0, 0);
  }
  let maxR = 0; pos.forEach((p) => (maxR = Math.max(maxR, p.length()))); const s = maxR > 0 ? (hub ? 3.1 : 2.45) / maxR : 1; pos.forEach((p) => p.multiplyScalar(s));
  return pos;
}

const geoFor = (kind: string): THREE.BufferGeometry => {
  switch (kind) {
    case "agent": return new THREE.IcosahedronGeometry(0.27, 0);
    case "hub": return new THREE.DodecahedronGeometry(0.34, 0);
    case "ip": return new THREE.OctahedronGeometry(0.22, 0);
    case "device": return new THREE.BoxGeometry(0.34, 0.24, 0.34);
    case "privilege": return new THREE.ConeGeometry(0.22, 0.46, 4);
    case "resource": return new THREE.CylinderGeometry(0.2, 0.2, 0.34, 6);
    case "data": return new THREE.TorusGeometry(0.17, 0.08, 10, 20);
    default: return new THREE.SphereGeometry(0.26, 24, 18);
  }
};
const KIND: Record<string, string> = { identity: "Identity", agent: "AI agent", ip: "Source IP", device: "Device", privilege: "Privilege", resource: "Resource", data: "Data", hub: "Policy engine" };
const colorOf = (n: N) => (n.severity === "LOW" ? (n.kind === "hub" ? "#6366F1" : "#38BDF8") : SEV_HEX[n.severity]);

export function Graph3D({ data, hub, height = 460, onSelect }: { data: GraphData; hub?: string; height?: number; onSelect?: (n: N | null) => void }) {
  const host = useRef<HTMLDivElement>(null), tipEl = useRef<HTMLDivElement>(null); const [hover, setHover] = useState<N | null>(null); const [failed, setFailed] = useState(false);
  const cb = useRef({ onSelect, setHover }); cb.current = { onSelect, setHover };

  useEffect(() => {
    const el = host.current, tip = tipEl.current; if (!el || !tip) return;
    if (!hasWebGL()) { setFailed(true); return; }
    let cleanup = () => {};
    try {
      const w0 = el.clientWidth || 600, h0 = el.clientHeight || height;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w0, h0); el.appendChild(renderer.domElement); renderer.domElement.setAttribute("aria-hidden", "true");
      const scene = new THREE.Scene(); const camera = new THREE.PerspectiveCamera(48, w0 / h0, 0.1, 60); camera.position.set(0, 1.6, hub ? 7.2 : 8.6);
      const controls = new OrbitControls(camera, renderer.domElement); Object.assign(controls, { enablePan: false, enableDamping: true, dampingFactor: 0.08, minDistance: 3.5, maxDistance: 14, autoRotate: !reducedMotion(), autoRotateSpeed: 0.7 });
      scene.add(new THREE.AmbientLight(0xffffff, 0.9)); const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 5, 4); scene.add(key);
      // ground grid for depth
      const grid = new THREE.GridHelper(14, 28, 0x1e2a3d, 0x141c2b); grid.position.y = -3.1; (grid.material as THREE.Material).transparent = true; (grid.material as THREE.Material).opacity = 0.55; scene.add(grid);
      const pos = layout(data, hub); const glow = glowTexture("#ffffff"); const nodes: { n: N; mesh: THREE.Mesh; halo: THREE.Sprite }[] = [];
      for (const n of data.nodes) {
        const c = colorOf(n); const p = pos.get(n.id)!;
        const mesh = new THREE.Mesh(geoFor(n.kind), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.4 })); mesh.position.copy(p); mesh.userData.id = n.id; scene.add(mesh);
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: n.severity === "CRITICAL" ? 0.95 : 0.55 })); halo.scale.setScalar(n.kind === "hub" ? 1.5 : 1.1); halo.position.copy(p); scene.add(halo);
        const lab = textSprite(n.label, n.sub, "#E2E8F0"); lab.position.copy(p).add(new THREE.Vector3(0, -0.55, 0)); scene.add(lab);
        nodes.push({ n, mesh, halo });
      }
      const pulses: { m: THREE.Mesh; a: THREE.Vector3; b: THREE.Vector3; off: number; sp: number }[] = []; const edgeLines: { l: THREE.Line; e: GraphData["edges"][number] }[] = [];
      for (const e of data.edges) {
        const a = pos.get(e.from), b = pos.get(e.to); if (!a || !b) continue; const c = SEV_HEX[e.severity] ?? "#38BDF8";
        const mid = a.clone().add(b).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.35, 0)); const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
        const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(32)), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.5 })); scene.add(l); edgeLines.push({ l, e });
        for (let i = 0; i < Math.min(3, 1 + Math.floor(e.count / 6)); i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), new THREE.MeshBasicMaterial({ color: c })); scene.add(m); pulses.push({ m, a: curve.getPoint(0), b: curve.getPoint(1), off: Math.random(), sp: 0.28 + Math.random() * 0.2 }); (m.userData as any).curve = curve; }
      }
      const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let hov: string | null = null, down: { x: number; y: number } | null = null;
      const dom = renderer.domElement;
      const pick = (e: PointerEvent) => { const r = dom.getBoundingClientRect(); mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(mouse, camera); return ray.intersectObjects(nodes.map((x) => x.mesh))[0]?.object.userData.id as string | undefined; };
      const move = (e: PointerEvent) => { const id = pick(e) ?? null; if (id !== hov) { hov = id; dom.style.cursor = id ? "pointer" : "grab"; cb.current.setHover(id ? data.nodes.find((n) => n.id === id) ?? null : null);
        edgeLines.forEach(({ l, e: ed }) => ((l.material as THREE.LineBasicMaterial).opacity = !id ? 0.5 : ed.from === id || ed.to === id ? 1 : 0.12)); } };
      const pd = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY }); const pu = (e: PointerEvent) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) { const id = pick(e); cb.current.onSelect?.(id ? data.nodes.find((n) => n.id === id) ?? null : null); } down = null; };
      dom.addEventListener("pointermove", move); dom.addEventListener("pointerdown", pd); dom.addEventListener("pointerup", pu);
      const ro = new ResizeObserver(() => { const w = el.clientWidth, h = el.clientHeight; if (w && h) { renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); } }); ro.observe(el);
      const tmp = new THREE.Vector3();
      const stop = visibleLoop(el, (_dt, t) => {
        controls.update();
        nodes.forEach(({ n, mesh, halo }, i) => { mesh.rotation.y = t * 0.6 + i; mesh.rotation.x = t * 0.25; const s = 1 + Math.sin(t * 2 + i) * (n.severity === "CRITICAL" ? 0.1 : 0.03); halo.scale.setScalar((n.kind === "hub" ? 1.5 : 1.1) * s * (hov === n.id ? 1.35 : 1)); });
        pulses.forEach((p) => { const u = (t * p.sp + p.off) % 1; ((p.m.userData as any).curve as THREE.QuadraticBezierCurve3).getPoint(u, p.m.position); });
        const hn = hov ? nodes.find((x) => x.n.id === hov) : null;
        if (hn) { tmp.copy(hn.mesh.position).project(camera); tip.style.opacity = "1"; tip.style.transform = `translate(${(tmp.x * 0.5 + 0.5) * el.clientWidth + 16}px, ${(-tmp.y * 0.5 + 0.5) * el.clientHeight - 14}px)`; } else tip.style.opacity = "0";
        renderer.render(scene, camera);
      });
      cleanup = () => { stop(); ro.disconnect(); dom.removeEventListener("pointermove", move); dom.removeEventListener("pointerdown", pd); dom.removeEventListener("pointerup", pu); controls.dispose(); disposeObject(scene); glow.dispose(); renderer.dispose(); renderer.forceContextLoss(); dom.remove(); };
    } catch { setFailed(true); }
    return () => cleanup();
  }, [data, hub, height]);

  if (failed) return <div style={{ height }} className="grid place-items-center p-6 text-center text-dim">3D graph unavailable on this device. See the timeline for the same events.</div>;
  return (
    <div className="relative" style={{ height }}>
      <div ref={host} className="absolute inset-0 cursor-grab active:cursor-grabbing" />
      <div ref={tipEl} className="pointer-events-none absolute left-0 top-0 z-10 w-52 rounded-lg border border-line-strong bg-elevated/95 p-3 text-xs opacity-0 shadow-xl backdrop-blur transition-opacity">
        {hover && <><div className="label !text-[10px]">{KIND[hover.kind] ?? hover.kind}</div><div className="mt-0.5 break-all font-semibold text-ink">{hover.label}</div>{hover.sub && <div className="text-dim">{hover.sub}</div>}<div className="mt-1 font-medium" style={{ color: SEV_HEX[hover.severity] }}>{hover.severity.charAt(0) + hover.severity.slice(1).toLowerCase()}</div></>}
      </div>
    </div>
  );
}
