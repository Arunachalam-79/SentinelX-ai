import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { disposeObject, glowTexture, hasWebGL, reducedMotion, visibleLoop } from "./util";

/** Hero scene: a glass shield with a live core, orbiting rings and a scan sweep. */
export function SentinelCore() {
  const host = useRef<HTMLDivElement>(null); const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = host.current; if (!el) return;
    if (!hasWebGL()) { setFailed(true); return; }
    let cleanup = () => {};
    try {
      const w0 = el.clientWidth || 600, h0 = el.clientHeight || 600;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w0, h0); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
      el.appendChild(renderer.domElement); renderer.domElement.setAttribute("aria-hidden", "true");
      const scene = new THREE.Scene(); const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.55;
      const camera = new THREE.PerspectiveCamera(40, w0 / h0, 0.1, 50); camera.position.set(0, -0.35, 8.6);
      scene.add(new THREE.AmbientLight(0x6aa8ff, 0.5));
      const l1 = new THREE.PointLight(0x38bdf8, 90, 14); l1.position.set(3, 2.5, 4); scene.add(l1);
      const l2 = new THREE.PointLight(0x6366f1, 80, 14); l2.position.set(-3.5, -1.5, 3); scene.add(l2);
      const root = new THREE.Group(); scene.add(root);

      // shield body
      const s = new THREE.Shape(); s.moveTo(0, 1.35); s.bezierCurveTo(0.4, 1.12, 0.9, 1.06, 1.1, 1.0); s.lineTo(1.1, 0.15); s.bezierCurveTo(1.1, -0.7, 0.55, -1.2, 0, -1.5); s.bezierCurveTo(-0.55, -1.2, -1.1, -0.7, -1.1, 0.15); s.lineTo(-1.1, 1.0); s.bezierCurveTo(-0.9, 1.06, -0.4, 1.12, 0, 1.35);
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.32, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 5, curveSegments: 40 }); g.center();
      const shield = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ color: 0x0f2740, metalness: 0.75, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.1, transparent: true, opacity: 0.42, emissive: 0x06223a, emissiveIntensity: 0.8, depthWrite: false })); root.add(shield);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 24), new THREE.LineBasicMaterial({ color: 0x5ccbf7, transparent: true, opacity: 0.85 })); root.add(edges);
      // inner lattice + core
      const lattice = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 1), new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true, transparent: true, opacity: 0.55 })); root.add(lattice);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshStandardMaterial({ color: 0x818cf8, emissive: 0x6366f1, emissiveIntensity: 2.2, roughness: 0.2, metalness: 0.2 })); root.add(core);
      const glow = glowTexture("#6366F1"); const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9 })); halo.scale.setScalar(2.6); root.add(halo);
      const back = glowTexture("#38BDF8"); const bg = new THREE.Sprite(new THREE.SpriteMaterial({ map: back, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.45 })); bg.scale.setScalar(9); bg.position.z = -2; scene.add(bg);
      // rings + satellites
      const rings: { g: THREE.Group; sp: number; sat: THREE.Mesh; r: number; ph: number }[] = [];
      [[2.0, 0.2, 0.35, 0.5], [2.45, -0.45, 0.9, -0.35], [2.9, 0.15, -0.5, 0.25]].forEach(([r, rx, rz, sp], i) => {
        const grp = new THREE.Group(); grp.rotation.set(rx as number, 0, rz as number);
        grp.add(new THREE.Mesh(new THREE.TorusGeometry(r as number, 0.006, 8, 160), new THREE.MeshBasicMaterial({ color: i === 1 ? 0x818cf8 : 0x38bdf8, transparent: true, opacity: 0.55 })));
        const sat = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffffff })); const sh = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); sh.scale.setScalar(0.5); sat.add(sh); grp.add(sat);
        root.add(grp); rings.push({ g: grp, sp: sp as number, sat, r: r as number, ph: i * 2.1 });
      });
      // scan sweep
      const scan = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.012, 8, 120), new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending })); scan.rotation.x = Math.PI / 2; root.add(scan);
      // particles
      const pts: number[] = []; for (let i = 0; i < 1100; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(3.4 + Math.random() * 4.5); pts.push(v.x, v.y, v.z); }
      const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      const particles = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0x7fb7ff, size: 0.028, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })); scene.add(particles);

      const target = { x: 0, y: 0 }, cur = { x: 0, y: 0 };
      const mv = (e: PointerEvent) => { const r = el.getBoundingClientRect(); target.x = ((e.clientX - r.left) / r.width - 0.5) * 2; target.y = ((e.clientY - r.top) / r.height - 0.5) * 2; };
      window.addEventListener("pointermove", mv);
      const ro = new ResizeObserver(() => { const w = el.clientWidth, h = el.clientHeight; if (w && h) { renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); } }); ro.observe(el);
      const calm = reducedMotion();
      const stop = visibleLoop(el, (_dt, t) => {
        cur.x += (target.x - cur.x) * 0.05; cur.y += (target.y - cur.y) * 0.05;
        root.rotation.y = (calm ? 0.3 : Math.sin(t * 0.35) * 0.45) + cur.x * 0.45; root.rotation.x = cur.y * 0.22 - 0.05; root.position.y = calm ? 0 : Math.sin(t * 0.9) * 0.08;
        lattice.rotation.y = t * 0.5; lattice.rotation.x = t * 0.3; core.rotation.y = -t * 0.9; core.rotation.z = t * 0.5; const p = 1 + Math.sin(t * 2.4) * 0.14; core.scale.setScalar(p); halo.scale.setScalar(2.4 + Math.sin(t * 2.4) * 0.3);
        rings.forEach((r, i) => { r.g.rotation.y += 0.002 * (i + 1) * (i % 2 ? -1 : 1); const a = t * r.sp * 1.8 + r.ph; r.sat.position.set(Math.cos(a) * r.r, 0, Math.sin(a) * r.r); });
        const k = (t * 0.45) % 1; scan.position.y = (k - 0.5) * 2.7; scan.scale.setScalar(Math.max(0.2, 1 - Math.abs(k - 0.5) * 1.2)); (scan.material as THREE.MeshBasicMaterial).opacity = 0.75 * Math.sin(k * Math.PI);
        particles.rotation.y = t * 0.02; particles.rotation.x = t * 0.008;
        renderer.render(scene, camera);
      });
      cleanup = () => { stop(); ro.disconnect(); window.removeEventListener("pointermove", mv); disposeObject(scene); glow.dispose(); back.dispose(); pm.dispose(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); };
    } catch { setFailed(true); }
    return () => cleanup();
  }, []);
  if (failed) return <div className="grid h-full place-items-center"><svg width="180" height="200" viewBox="0 0 32 36" fill="none" stroke="#38BDF8" strokeWidth=".7"><path d="M16 2 28 6.5v10c0 7-5 12-12 14.5C9 28.500 4 23.500 4 16.500v-10z" /><path d="M16 11l5 2.900v5.800L16 22.600l-5-2.900v-5.800z" fill="#6366F1" opacity=".6" /></svg></div>;
  return <div ref={host} className="h-full w-full" />;
}
