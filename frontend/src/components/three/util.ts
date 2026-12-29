import * as THREE from "three";

export function hasWebGL(): boolean {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
}
export const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function disposeObject(o: THREE.Object3D) {
  o.traverse((c: any) => {
    c.geometry?.dispose?.();
    const m = c.material; if (!m) return;
    (Array.isArray(m) ? m : [m]).forEach((x: any) => { x.map?.dispose?.(); x.dispose?.(); });
  });
}
export function latLon(lat: number, lon: number, r = 1): THREE.Vector3 {
  const phi = ((90 - lat) * Math.PI) / 180, theta = ((lon + 180) * Math.PI) / 180;
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
}
export function glowTexture(color = "#38BDF8", size = 128): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d")!; const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, color + "ff"); grd.addColorStop(0.25, color + "66"); grd.addColorStop(1, color + "00");
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function textSprite(text: string, sub = "", color = "#E2E8F0"): THREE.Sprite {
  const c = document.createElement("canvas"); c.width = 512; c.height = 128;
  const g = c.getContext("2d")!; g.textAlign = "center";
  g.font = "600 34px Inter, system-ui, sans-serif"; g.fillStyle = color; g.shadowColor = "rgba(0,0,0,.9)"; g.shadowBlur = 8;
  g.fillText(text.length > 26 ? text.slice(0, 25) + "…" : text, 256, sub ? 52 : 74);
  if (sub) { g.font = "500 26px Inter, system-ui, sans-serif"; g.fillStyle = "#94A3B8"; g.fillText(sub.length > 30 ? sub.slice(0, 29) + "…" : sub, 256, 92); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false }));
  s.scale.set(1.6, 0.4, 1); s.renderOrder = 10; return s;
}
/** Runs a render loop only while the canvas is on screen and the tab is visible. */
export function visibleLoop(el: HTMLElement, tick: (dt: number, t: number) => void) {
  let raf = 0, visible = true, last = performance.now(), t = 0, stopped = false;
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
  io.observe(el);
  const frame = (now: number) => {
    if (stopped) return;
    raf = requestAnimationFrame(frame);
    if (!visible || document.hidden) { last = now; return; }
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt; tick(dt, t);
  };
  raf = requestAnimationFrame(frame);
  return () => { stopped = true; cancelAnimationFrame(raf); io.disconnect(); };
}
