// Renders a design to a PNG data URL with the stage's look (start-screen
// template cards). Uses one shared offscreen renderer.
import * as THREE from 'three';
import type { Design } from '../model/types';
import { frameMatrix, panelShape, shapeGeometry, slabOutline } from './three-geom';
import { stageColors } from './palette';
import { partRoles } from '../model/names';
import { foldDisplay } from './foldView';
import { bandGeometry } from './bandMesh';
import { bowGeometry, bowLift, bulgeSigns, pillowOf } from './bowMesh';
import { openBases } from '../model/place';
import { buildFoldFillets, computeFoldPullbacks } from './foldFillet';

let renderer: THREE.WebGLRenderer | null = null;

export function renderThumbnail(d: Design, w: number, h: number): string | null {
  try {
    renderer ??= new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9dee6, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(250, 500, 350);
  scene.add(key);
  const disposables: { dispose(): void }[] = [];
  const box = new THREE.Box3();
  // as the stage shows it (milestone 106): folds at rest, bent walls drawn as their bands
  const shown = foldDisplay(d, 1);
  const foldData = computeFoldPullbacks(d);
  const roles = partRoles(d);
  const IDM = new THREE.Matrix4();
  // a pillow pack bowed open (L13), resting where it lay shut
  const pl = pillowOf(d);
  const signs = pl ? bulgeSigns(d, pl, shown.xf) : null;
  const bowed = pl ? new Map(pl.boards.map((b, i) => [b.id, bowGeometry(d, d.panels[b.id], b, 1, signs![i])])) : null;
  const lift = new THREE.Matrix4().makeTranslation(0, pl && bowed ? bowLift(d, pl, shown.xf, [...bowed.values()]) : 0, 0);
  const guides = openBases(d);
  d.order.forEach((id, i) => {
    const p = d.panels[id];
    if (!p || guides.has(id)) return;
    const bowG = bowed?.get(id);
    const shape = bowG ? null : panelShape(d, p, { extraNotches: foldData.extraNotches.get(id) });
    const g = bowG ?? shapeGeometry(shape!);
    const c = stageColors(d, id, i, roles.get(id) ?? 'body');
    const mats = [
      new THREE.MeshStandardMaterial({ color: c.face, roughness: 0.9, metalness: 0 }),
      new THREE.MeshStandardMaterial({ color: c.edge, roughness: 0.92, metalness: 0 }),
    ];
    const mesh = new THREE.Mesh(g, mats);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(lift.clone().multiply(shown.xf.get(id) ?? IDM).multiply(frameMatrix(p.frame)));
    const eg = bowG ? new THREE.EdgesGeometry(bowG, 25) : slabOutline(shape!, 25, foldData.skipSegments.get(id));
    const lm = new THREE.LineBasicMaterial({ color: 0x3a3530, transparent: true, opacity: 0.5 });
    const lines = new THREE.LineSegments(eg, lm);
    lines.matrixAutoUpdate = false;
    lines.matrix.copy(mesh.matrix);
    scene.add(mesh, lines);
    mesh.updateMatrixWorld(true);
    box.expandByObject(mesh);
    disposables.push(g, eg, lm, ...mats);
  });
  const fillets = buildFoldFillets(d, shown.xf, 1, undefined, foldData);
  const filletFaceMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9, metalness: 0 });
  disposables.push(filletFaceMat);
  for (const f of fillets) {
    disposables.push(f.geom);
    if (f.key.startsWith('flap:') || bowed?.has(f.panelA) || bowed?.has(f.panelB)) continue;
    const edgeColor = stageColors(d, f.panelA, f.indexA, f.roleA).edge;
    const edgeMat = new THREE.MeshStandardMaterial({ color: edgeColor, roughness: 0.92, metalness: 0 });
    const mesh = new THREE.Mesh(f.geom, [filletFaceMat, edgeMat]);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(lift);
    scene.add(mesh);
    mesh.updateMatrixWorld(true);
    box.expandByObject(mesh);
    disposables.push(edgeMat);
  }
  for (const b of shown.bands) {
    const g = bandGeometry(b);
    const parentIdx = Math.max(0, d.order.indexOf(b.band.parent));
    const mat = new THREE.MeshStandardMaterial({ color: stageColors(d, b.band.parent, parentIdx, roles.get(b.band.parent) ?? 'body').face, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, mat);
    mesh.matrixAutoUpdate = false;
    const m = shown.xf.get(b.band.parent) ?? IDM;
    mesh.matrix.copy(b.pre ? m.clone().multiply(b.pre) : m);
    scene.add(mesh);
    mesh.updateMatrixWorld(true);
    box.expandByObject(mesh);
    disposables.push(g, mat);
  }
  if (box.isEmpty()) {
    disposables.forEach((x) => x.dispose());
    return null;
  }
  const center = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  const cam = new THREE.PerspectiveCamera(30, w / h, 1, 10000);
  const dir = new THREE.Vector3(0.75, 0.85, 1).normalize();
  cam.position.copy(center).addScaledVector(dir, (radius * 1.08) / Math.tan((15 * Math.PI) / 180));
  cam.lookAt(center);
  renderer.render(scene, cam);
  const url = renderer.domElement.toDataURL('image/png');
  disposables.forEach((x) => x.dispose());
  return url;
}
