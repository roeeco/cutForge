// The stage's light, after pacxio's 3D preview: a soft daylight (a cool sky above, a warm floor bounce below, a warm
// key light from the front left that wraps round the faces), the tone mapping that keeps white card white, a
// board a little darker near the floor, and a soft shadow on the floor round what stands on it: a dark line where
// it touches, and a wide faint shade thrown away from the light. Nothing on the stage is a real shadow-casting
// light: the floor's shadow is drawn from a picture of the solid parts seen from below, blurred.
import { useEffect, useMemo, useRef } from 'react';
import { createPortal, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/** The renderer's tone mapping: Neutral keeps light colours light (ACES turned white card grey). */
export const STAGE_TONE = {
  toneMapping: THREE.NeutralToneMapping,
  toneMappingExposure: 1.04,
};

/** The key light's place: front left, high (its direction gives the floor shade's offset). */
const KEY: [number, number, number] = [-360, 650, 380];
const KEY_DIR = new THREE.Vector3(...KEY).normalize();
const lin = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
// pacxio's daylight, in light units (three divides a light by π on a matte face)
const SKY = lin(0.64, 0.66, 0.7);
const GROUND = lin(0.36, 0.33, 0.29);
const SUN = lin(1, 0.97, 0.92);

/** Per-scene registry of the active shadow-casting key light so `GroundShadow` fits and refreshes it on demand. */
const STAGE_KEY_LIGHTS = new WeakMap<THREE.Scene, THREE.DirectionalLight>();

const _shadowCenter = new THREE.Vector3();
const _shadowSize = new THREE.Vector3();

/** Fit a directional key light's orthographic shadow frustum tightly around `box` along `KEY`. */
export function fitStageShadowLight(light: THREE.DirectionalLight, box: THREE.Box3): void {
  box.getCenter(_shadowCenter);
  box.getSize(_shadowSize);
  const radius = Math.max(_shadowSize.length() * 0.5, 20);
  const pad = radius * 1.15 + 4;
  light.target.position.copy(_shadowCenter);
  light.target.updateMatrixWorld();
  light.position.copy(_shadowCenter).addScaledVector(KEY_DIR, radius * 2.5 + 40);
  light.updateMatrixWorld();
  const sc = light.shadow.camera;
  sc.left = -pad;
  sc.right = pad;
  sc.top = pad;
  sc.bottom = -pad;
  sc.near = Math.max(1, radius * 1.2);
  sc.far = radius * 4.0 + 80;
  sc.updateProjectionMatrix();
}

/**
 * The stage's lights. When `shadows` is enabled, the key light casts a cached `512 × 512` soft PCF shadow map
 * that `GroundShadow` fits tightly to the model and updates only when geometry changes (free while orbiting).
 */
export function StageLights({ shadows = false }: { shadows?: boolean } = {}) {
  const { gl, scene, invalidate } = useThree();
  const keyRef = useRef<THREE.DirectionalLight | null>(null);
  const keyTarget = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    const light = keyRef.current;
    if (!shadows || !light) {
      STAGE_KEY_LIGHTS.delete(scene);
      return;
    }
    const prevEnabled = gl.shadowMap.enabled;
    const prevAuto = gl.shadowMap.autoUpdate;
    const prevType = gl.shadowMap.type;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFShadowMap;
    gl.shadowMap.autoUpdate = false;
    STAGE_KEY_LIGHTS.set(scene, light);
    invalidate();
    return () => {
      STAGE_KEY_LIGHTS.delete(scene);
      gl.shadowMap.enabled = prevEnabled;
      gl.shadowMap.autoUpdate = prevAuto;
      gl.shadowMap.type = prevType;
      invalidate();
    };
  }, [shadows, gl, scene, invalidate]);

  return (
    <>
      <hemisphereLight args={[SKY, GROUND, Math.PI]} />
      {/* the key light's wrap (a face turned a little away still gets some): part as light from everywhere */}
      <ambientLight color={SUN} intensity={0.1 * Math.PI} />
      <primitive object={keyTarget} />
      <directionalLight
        ref={keyRef}
        target={keyTarget}
        color={SUN}
        position={KEY}
        intensity={0.48 * Math.PI}
        castShadow={shadows}
        shadow-mapSize={[512, 512]}
        shadow-bias={-0.0008}
        shadow-normalBias={0.6}
        shadow-radius={3.0}
      />
      <directionalLight color={SKY} position={[420, 300, -360]} intensity={0.1 * Math.PI} />
    </>
  );
}

/** A floor grid's ref: its depth is not kept (the floor's shadow, just over it, flickered through its lines, which came out nearer by a rounding). */
export const gridKeepsNoDepth = (m: THREE.Mesh | null) => {
  if (m) (m.material as THREE.Material).depthWrite = false;
};

/** The height of what stands on the stage (mm), for the shading near the floor; set each frame by `GroundShadow`. */
const STAGE_H = { value: 100 };

/** A three.js shader chunk's include line. */
function chunk(name: string) {
  return ['#include <', name, '>'].join('');
}

/** Extra single-pass shading options for `groundShaded`. */
export type GroundShadeOpts = {
  /** Read per-vertex `aCreaseAO` attribute to darken interior folds/creases analytically. */
  creaseAO?: boolean;
  /** Lightweight procedural cut-edge variation (anti-aliased via `fwidth`, zero textures). */
  edgeKind?: 'plain' | 'corrugated' | 'plywood';
  /** Subtle contact-cavity multiplier (default `1.0`, e.g. `0.94` for tucked flaps/liners). */
  cavity?: number;
};

/**
 * A board's material on the stage: a little darker near the floor, as pacxio's preview (the floor takes some of the
 * sky): 78 % at the floor, back to full over a fifth of the height (at most 30 mm), and a gentle 10 % over the whole
 * height, with soft wrap-diffuse terminator fill, optional analytical crease AO, procedural cut-edge detail, and
 * contact cavity shading.
 */
export function groundShaded<M extends THREE.MeshStandardMaterial>(m: M, opts?: GroundShadeOpts): M {
  const creaseAO = !!opts?.creaseAO;
  const edgeKind = opts?.edgeKind ?? 'plain';
  const cavity = opts?.cavity ?? 1;
  const hasEdgeDetail = edgeKind === 'corrugated' || edgeKind === 'plywood';
  const hasCavity = cavity !== 1;
  const cacheKey = `groundShaded:${creaseAO ? 1 : 0}:${edgeKind}:${hasCavity ? cavity.toFixed(3) : '1'}`;

  const vertDecls = [
    'varying float vGroundY;',
    'varying vec3 vWorldNormal;',
    creaseAO ? 'attribute float aCreaseAO;\nvarying float vCreaseAO;' : '',
    hasEdgeDetail ? 'varying vec3 vLocalPos;' : '',
  ]
    .filter(Boolean)
    .join('\n');

  const vertBody = [
    '  vGroundY = (modelMatrix * vec4(transformed, 1.0)).y;',
    '  vWorldNormal = mat3(modelMatrix) * objectNormal;',
    creaseAO ? '  vCreaseAO = aCreaseAO;' : '',
    hasEdgeDetail ? '  vLocalPos = transformed;' : '',
  ]
    .filter(Boolean)
    .join('\n');

  const fragDecls = [
    'uniform float uStageH;',
    'varying float vGroundY;',
    'varying vec3 vWorldNormal;',
    creaseAO ? 'varying float vCreaseAO;' : '',
    hasEdgeDetail ? 'varying vec3 vLocalPos;' : '',
  ]
    .filter(Boolean)
    .join('\n');

  const edgeDetailChunk =
    edgeKind === 'corrugated'
      ? `
  float cfU = vLocalPos.x * 1.45 + vLocalPos.y * 0.85;
  float cfZ = vLocalPos.z * 2.2;
  float cfFadeU = 1.0 - smoothstep(0.6, 2.4, fwidth(cfU));
  float cfFadeZ = 1.0 - smoothstep(0.6, 2.4, fwidth(cfZ));
  diffuseColor.rgb *= 1.0 + 0.10 * (0.75 * sin(cfU) * cfFadeU + 0.25 * cos(cfZ) * cfFadeZ);`
      : edgeKind === 'plywood'
        ? `
  float plyBand = vLocalPos.z * 2.0944;
  float plyFine = vLocalPos.z * 6.2832;
  float plyFadeB = 1.0 - smoothstep(0.6, 2.4, fwidth(plyBand));
  float plyFadeF = 1.0 - smoothstep(0.6, 2.4, fwidth(plyFine));
  diffuseColor.rgb *= 1.0 + 0.07 * (0.65 * cos(plyBand) * plyFadeB + 0.35 * cos(plyFine) * plyFadeF);`
        : '';

  const shadeAOExpr = [
    '  float shadeAO = gAO;',
    creaseAO ? '  shadeAO *= vCreaseAO;' : '',
    hasCavity ? `  shadeAO *= ${cavity.toFixed(4)};` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const keyDirLiteral = `vec3(${KEY_DIR.x.toFixed(5)}, ${KEY_DIR.y.toFixed(5)}, ${KEY_DIR.z.toFixed(5)})`;

  m.onBeforeCompile = (sh) => {
    sh.uniforms.uStageH = STAGE_H;
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', `${vertDecls}\nvoid main() {`)
      .replace(chunk('project_vertex'), `${chunk('project_vertex')}\n${vertBody}`);
    let frag = sh.fragmentShader.replace('void main() {', `${fragDecls}\nvoid main() {`);
    if (edgeDetailChunk) {
      frag = frag.replace(chunk('color_fragment'), `${chunk('color_fragment')}${edgeDetailChunk}`);
    }
    frag = frag.replace(
      chunk('aomap_fragment'),
      `${chunk('aomap_fragment')}
  float gsNLen = length(vWorldNormal);
  vec3 gsNormal = (gsNLen > 1e-5 ? vWorldNormal / gsNLen : vec3(0.0, 1.0, 0.0)) * (gl_FrontFacing ? 1.0 : -1.0);
  float gsNdotL = dot(gsNormal, ${keyDirLiteral});
  float gsWrap = max(0.0, clamp((gsNdotL + 0.45) / 1.45, 0.0, 1.0) - max(gsNdotL, 0.0));
  float gsBounce = 0.02 * (0.5 + 0.5 * gsNormal.y);
  reflectedLight.indirectDiffuse += material.diffuseColor * (vec3(1.0, 0.97, 0.92) * (0.14 * gsWrap) + vec3(0.95, 0.94, 0.92) * gsBounce);
  float gAO = mix(0.78, 1.0, smoothstep(0.0, max(min(0.2 * uStageH, 30.0), 0.01), vGroundY)) * mix(0.9, 1.0, clamp(vGroundY / max(uStageH, 1.0), 0.0, 1.0));
${shadeAOExpr}
  reflectedLight.directDiffuse *= shadeAO;
  reflectedLight.indirectDiffuse *= shadeAO;`,
    );
    sh.fragmentShader = frag;
  };
  m.customProgramCacheKey = () => cacheKey;
  return m;
}

/** What the floor's shadow, the ambient occlusion's depth and the grid's depth leave out: lines, see-through helpers, widgets drawn on top. */
export function notSolid(o: THREE.Object3D): boolean {
  const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
  const mm = Array.isArray(m) ? m[0] : m;
  return (
    !!o.userData.noAO ||
    !!(o as THREE.Line).isLine ||
    !!(o as THREE.Points).isPoints ||
    !!(o as unknown as { isLineSegments2?: boolean }).isLineSegments2 ||
    !!(mm && (mm.transparent || !mm.depthWrite || !mm.depthTest || !mm.colorWrite || !mm.visible))
  );
}

/** Hide what is not solid; returns the call that shows it again. */
export function hideNotSolid(scene: THREE.Object3D): () => void {
  const hidden: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (o.visible && o !== scene && notSolid(o)) {
      o.visible = false;
      hidden.push(o);
    }
  });
  return () => hidden.forEach((o) => (o.visible = true));
}

const RES = 256,
  WIDE = 64;
const QUAD_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// a 9-tap gaussian in 5 reads (linear sampling), on the alpha only
const BLUR_FRAG = `uniform sampler2D tMap; uniform vec2 step; varying vec2 vUv;
void main() {
  float a = texture2D(tMap, vUv).a * 0.2270270270;
  a += (texture2D(tMap, vUv + step * 1.3846153846).a + texture2D(tMap, vUv - step * 1.3846153846).a) * 0.3162162162;
  a += (texture2D(tMap, vUv + step * 3.2307692308).a + texture2D(tMap, vUv - step * 3.2307692308).a) * 0.0702702703;
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}`;
const SHADE_VERT = `uniform vec4 area; varying vec2 vUv;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  // the picture from below: its right is the stage's -x, its up the stage's -z
  vUv = vec2(0.5 - (wp.x - area.x) / area.z, 0.5 - (wp.z - area.y) / area.z);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const SHADE_FRAG = `uniform sampler2D tTight; uniform sampler2D tWide; uniform vec2 off; uniform float strength; varying vec2 vUv;
void main() {
  float near = min(texture2D(tTight, vUv).a * 2.0, 1.0);
  float wide = min(texture2D(tWide, vUv + off).a * 2.0, 1.0);
  gl_FragColor = vec4(0.0, 0.0, 0.0, strength * min(0.42 * near + 0.26 * wide, 0.6));
}`;

/**
 * The soft shadow on the floor. The solid parts are drawn from below into a small picture (darker the nearer the
 * floor), blurred a little for the line where they touch and a lot, smaller, for the wide shade; a plane just over the
 * grid shows both. It is drawn again only when something moved (turning the view does not change it). When cached
 * self-shadows are active on `StageLights`, it also fits the key light's shadow frustum and marks the shadow map dirty
 * on the same change check. `into`: the scene its plane goes in (Rich quality draws it with the grid, after the
 * ambient occlusion).
 */
export function GroundShadow({ into, strength = 1 }: { into?: THREE.Scene; strength?: number }) {
  const { gl, scene } = useThree();
  const r = useMemo(() => {
    const target = (n: number) => {
      const t = new THREE.WebGLRenderTarget(n, n, {
        type: THREE.HalfFloatType,
      });
      t.texture.generateMipmaps = false;
      return t;
    };
    const tight = target(RES),
      tightB = target(RES),
      wide = target(WIDE),
      wideB = target(WIDE);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    cam.up.set(0, 0, -1);
    const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    depth.depthTest = depth.depthWrite = false;
    depth.transparent = true;
    depth.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('vec4( vec3( 1.0 - fragCoordZ ), opacity );', 'vec4( vec3( 0.0 ), 1.0 - fragCoordZ );');
    };
    const blur = new THREE.ShaderMaterial({
      uniforms: { tMap: { value: null }, step: { value: new THREE.Vector2() } },
      vertexShader: QUAD_VERT,
      fragmentShader: BLUR_FRAG,
      blending: THREE.NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blur);
    quad.frustumCulled = false;
    const quadCam = new THREE.Camera();
    const shade = new THREE.ShaderMaterial({
      uniforms: {
        tTight: { value: tight.texture },
        tWide: { value: wide.texture },
        area: { value: new THREE.Vector4(0, 0, 1, 1) },
        off: { value: new THREE.Vector2() },
        strength: { value: 1 },
      },
      vertexShader: SHADE_VERT,
      fragmentShader: SHADE_FRAG,
      transparent: true,
      depthWrite: false,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shade);
    plane.renderOrder = 1;
    plane.raycast = () => {};
    plane.castShadow = false;
    plane.receiveShadow = false;
    plane.userData.noAO = true;
    plane.visible = false;
    return {
      tight,
      tightB,
      wide,
      wideB,
      cam,
      depth,
      blur,
      quad,
      quadCam,
      shade,
      plane,
      sig: NaN,
    };
  }, []);
  useEffect(
    () => () => {
      for (const x of [r.tight, r.tightB, r.wide, r.wideB, r.depth, r.blur, r.shade, r.quad.geometry, r.plane.geometry]) x.dispose();
    },
    [r],
  );
  const pass = (from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, dx: number, dy: number) => {
    r.blur.uniforms.tMap.value = from.texture;
    r.blur.uniforms.step.value.set(dx, dy);
    gl.setRenderTarget(to);
    gl.render(r.quad, r.quadCam);
  };
  useFrame(() => {
    r.shade.uniforms.strength.value = strength;
    scene.updateMatrixWorld();
    const show = hideNotSolid(scene);
    // what stands on the stage, and whether it moved since the last picture
    const box = new THREE.Box3(),
      bb = new THREE.Box3();
    let sig = 0;
    scene.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      bb.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld);
      if (bb.isEmpty()) return;
      box.union(bb);
      const e = m.matrixWorld.elements;
      sig = (sig * 31 + m.geometry.id + e[12] * 7 + e[13] * 13 + e[14] * 17 + e[0] + e[5] * 3 + e[10] * 5) % 1e9;
    });
    if (box.isEmpty()) {
      show();
      r.plane.visible = false;
      return;
    }
    const size = box.getSize(new THREE.Vector3());
    STAGE_H.value = Math.max(size.y, box.max.y, 1);
    const span = Math.max(size.x, size.z),
      big = Math.max(span, size.y, 20);
    const w = span + 2 * (0.35 * big + 12);
    const cx = (box.min.x + box.max.x) / 2,
      cz = (box.min.z + box.max.z) / 2;
    const keyLight = STAGE_KEY_LIGHTS.get(scene);
    const shadowsActive = !!(keyLight && keyLight.castShadow && gl.shadowMap.enabled);
    sig = (sig + w * 0.37 + big + (shadowsActive ? 13 : 0)) % 1e9;
    if (sig !== r.sig) {
      r.sig = sig;
      const y0 = -0.04,
        far = Math.max(40, 0.6 * big);
      Object.assign(r.cam, {
        left: -w / 2,
        right: w / 2,
        top: w / 2,
        bottom: -w / 2,
        near: 0,
        far,
      });
      r.cam.position.set(cx, y0, cz);
      r.cam.lookAt(cx, y0 + 1, cz);
      r.cam.updateProjectionMatrix();
      r.cam.updateMatrixWorld();
      const bg = scene.background,
        ov = scene.overrideMaterial,
        rt = gl.getRenderTarget(),
        clear = gl.getClearColor(new THREE.Color()),
        ca = gl.getClearAlpha(),
        smEnabled = gl.shadowMap.enabled;
      const planeShown = r.plane.visible;
      r.plane.visible = false;
      gl.shadowMap.enabled = false;
      scene.background = null;
      scene.overrideMaterial = r.depth;
      gl.setClearColor(0x000000, 0);
      gl.setRenderTarget(r.tight);
      gl.clear();
      gl.render(scene, r.cam);
      scene.overrideMaterial = ov;
      scene.background = bg;
      // the line where it touches: about 3 % of its size; the wide shade: about 12 %, in a picture a quarter the size
      const k = Math.max(2.5, 0.03 * big) / (w / RES) / 2.2;
      for (let i = 0; i < 2; i++) {
        pass(r.tight, r.tightB, k / RES, 0);
        pass(r.tightB, r.tight, 0, k / RES);
      }
      const kw = Math.max(8, 0.1 * big) / (w / WIDE) / 2.2;
      pass(r.tight, r.wideB, kw / WIDE, 0);
      pass(r.wideB, r.wide, 0, kw / WIDE);
      pass(r.wide, r.wideB, kw / WIDE, 0);
      pass(r.wideB, r.wide, 0, kw / WIDE);
      gl.setRenderTarget(rt);
      gl.setClearColor(clear, ca);
      gl.shadowMap.enabled = smEnabled;
      r.plane.visible = planeShown;
      if (shadowsActive && keyLight) {
        fitStageShadowLight(keyLight, box);
        gl.shadowMap.autoUpdate = false;
        gl.shadowMap.needsUpdate = true;
      }
    }
    show();
    // the wide shade falls away from the key light: 4 % of the size
    const lx = KEY[0],
      lz = KEY[2],
      ll = Math.hypot(lx, lz);
    r.shade.uniforms.area.value.set(cx, cz, w, 0);
    r.shade.uniforms.off.value.set((-(lx / ll) * 0.04 * big) / w, (-(lz / ll) * 0.04 * big) / w);
    r.plane.position.set(cx, -0.04, cz);
    r.plane.scale.set(w, 1, w);
    r.plane.visible = true;
  });
  return into ? createPortal(<primitive object={r.plane} />, into) : <primitive object={r.plane} />;
}
