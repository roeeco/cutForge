// The Shapes card's tiles, drawn by the real renderer from the real kernel
// shapes (WAFFLE_MODE.md §5.2), once per shape kind.
import * as THREE from 'three';
import { buildShape } from '../build';
import { kernelNow } from '../kernel';
import { addShape, createWaffleDesign, primitiveShape, type Primitive } from '../ops';
import { toGeometry } from './geom';

/** A tile's picture (px): over twice the size it is shown, so it stays sharp when it grows under the pointer. */
const W = 208;
const H = 168;
/** Clear space round the shape, as a share of the picture. */
const MARGIN = 0.05;

let renderer: THREE.WebGLRenderer | null = null;
const cache = new Map<string, string | null>();

/** The camera moved and zoomed so the shape fills the picture, whatever its size: a ring is as easy to see as a box. */
function fit(cam: THREE.OrthographicCamera, geo: THREE.BufferGeometry) {
  cam.position.set(70, 72, 105);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(cam.matrixWorldInverse));
  const cx = (box.min.x + box.max.x) / 2, cy = (box.min.y + box.max.y) / 2;
  const half = Math.max((box.max.x - box.min.x) / W, (box.max.y - box.min.y) / H) / 2 / (1 - 2 * MARGIN);
  cam.left = cx - half * W;
  cam.right = cx + half * W;
  cam.top = cy + half * H;
  cam.bottom = cy - half * H;
  cam.updateProjectionMatrix();
}

export function shapeTile(kind: Primitive, color: string): string | null {
  const key = `${kind}:${color}`;
  if (cache.has(key)) return cache.get(key)!;
  const k = kernelNow();
  if (!k) return null;
  let url: string | null = null;
  try {
    renderer ??= new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    renderer.setClearColor(0x000000, 0);
    const d = createWaffleDesign();
    const id = addShape(d, primitiveShape(kind, { x: 0, z: 0, w: 40, d: 40 }, kind === 'torus' ? 12 : kind === 'halfsphere' ? 20 : 40));
    const geo = toGeometry(buildShape(k, d.sculpt!, id));
    const scene = new THREE.Scene();
    // three tones that are easy to tell apart: the top light, the front the colour itself, the side dark
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const top = new THREE.DirectionalLight(0xffffff, 6);
    top.position.set(-20, 100, 30);
    scene.add(top);
    const front = new THREE.DirectionalLight(0xffffff, 1.1);
    front.position.set(-45, 10, 100);
    scene.add(front);
    const mat = new THREE.MeshLambertMaterial({ color });
    scene.add(new THREE.Mesh(geo, mat));
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -500, 1000);
    fit(cam, geo);
    renderer.render(scene, cam);
    url = renderer.domElement.toDataURL('image/png');
    geo.dispose();
    mat.dispose();
  } catch {
    url = null;
  }
  cache.set(key, url);
  return url;
}

/**
 * A tile's shape swelling and fading where it was clicked. A copy over the page: the click puts the shape on the stage
 * and closes the tiles, so the tile itself is gone before it could be seen to grow.
 */
export function popTile(tile: Element | null) {
  const img = tile?.querySelector('img');
  if (!img || !img.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = img.getBoundingClientRect();
  const el = img.cloneNode() as HTMLImageElement;
  el.className = 'shape-tile-pop';
  el.setAttribute('aria-hidden', 'true');
  Object.assign(el.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  document.body.appendChild(el);
  const a = el.animate(
    [
      { transform: 'scale(1)', opacity: 1 },
      { transform: 'scale(1.3)', opacity: 1, offset: 0.45 },
      { transform: 'scale(1.4)', opacity: 0 },
    ],
    { duration: 340, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
  );
  a.onfinish = a.oncancel = () => el.remove();
}
