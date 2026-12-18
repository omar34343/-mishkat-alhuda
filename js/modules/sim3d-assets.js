// =====================================================================
//  أصول المحاكاة ثلاثية الأبعاد: تحميل مجسمات GLB المنفصلة عن الكود
//  (assets/models/*.glb — مبنية في Blender عبر tools/blender ومضغوطة بـ Draco)
//   • loadModel: تحميل مع ذاكرة مؤقتة وتقدّم ومعالجة أخطاء
//   • Person: شخص مُحرّك بهيكل عظمي، ملابس الإحرام أو ثوب الصلاة،
//     ووضعيات الصلاة والنسك تُشغَّل عبر AnimationMixer بانتقالات ناعمة
//   • groundAlign: توحيد المقياس والمحاور حتى لا تطير المجسمات أو تغوص
// =====================================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const BASE = new URL('../../assets/models/', import.meta.url).href;
const VER = '1';
let loader = null;
const cache = new Map();

function getLoader() {
  if (loader) return loader;
  const draco = new DRACOLoader();
  draco.setDecoderPath(new URL('../../vendor/three/addons/libs/draco/gltf/', import.meta.url).href);
  loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  return loader;
}

/** تحميل ملف GLB مرة واحدة؛ onProgress(نسبة 0..1). يرمي خطأ واضحاً عند الفشل. */
export function loadModel(name, onProgress) {
  if (cache.has(name)) { onProgress?.(1); return cache.get(name); }
  const p = new Promise((res, rej) => {
    getLoader().load(`${BASE}${name}?v=${VER}`, (g) => { onProgress?.(1); res(g); },
      (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); },
      (err) => { cache.delete(name); rej(new Error(`تعذّر تحميل المجسم ${name}: ${err?.message || err}`)); });
  });
  cache.set(name, p);
  return p;
}

/** تحميل عدة مجسمات مع نسبة تقدّم إجمالية. */
export async function loadAll(names, onProgress) {
  const prog = Object.fromEntries(names.map(n => [n, 0]));
  const tick = () => onProgress?.(Object.values(prog).reduce((a, b) => a + b, 0) / names.length);
  const out = await Promise.all(names.map(n => loadModel(n, (k) => { prog[n] = k; tick(); })));
  return Object.fromEntries(names.map((n, i) => [n, out[i]]));
}

/** بيئة إضاءة محيطية (انعكاسات واقعية) من غرفة إجرائية عبر PMREM — تُنشأ مرة لكل مُصيِّر. */
const envCache = new WeakMap();
export function roomEnvironment(renderer) {
  if (envCache.has(renderer)) return envCache.get(renderer);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  envCache.set(renderer, tex);
  return tex;
}

/** يضع المجسم على الأرض (أدنى نقطة = y0) ويوسّطه أفقياً إن طُلب، ويُفعّل الظلال. */
export function groundAlign(obj, { y0 = 0, center = false, shadows = true } = {}) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (isFinite(box.min.y)) obj.position.y += y0 - box.min.y;
  if (center) { const c = box.getCenter(new THREE.Vector3()); obj.position.x -= c.x; obj.position.z -= c.z; }
  if (shadows) obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return obj;
}

/** نسخة مستقلة من مشهد GLB (تشارك الهندسة والأنسجة لتوفير الذاكرة). */
export function instance(gltf, name) {
  const src = name ? gltf.scene.getObjectByName(name) : gltf.scene;
  if (!src) throw new Error(`لا يوجد عنصر باسم ${name}`);
  const o = src.clone(true);
  o.position.set(0, 0, 0);
  return o;
}

/** هندسة ومادة عنصر واحد — لبناء InstancedMesh للحشود والأعمدة. */
export function meshPart(gltf, name) {
  let mesh = null;
  gltf.scene.getObjectByName(name)?.traverse(o => { if (!mesh && o.isMesh) mesh = o; });
  if (!mesh) throw new Error(`لا توجد هندسة باسم ${name}`);
  mesh.updateWorldMatrix(true, false);
  const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  return { geo, mat: mesh.material };
}

// ---------------------------------------------------------------------
//  الشخص المُحرّك
// ---------------------------------------------------------------------
const JOINTS = ['spine', 'neck', 'armL', 'armR', 'foreL', 'foreR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
const PARENT = { spine: 'hips', neck: 'spine', armL: 'spine', armR: 'spine', foreL: 'armL', foreR: 'armR', thighL: 'hips', thighR: 'hips', shinL: 'thighL', shinR: 'thighR', footL: 'shinL', footR: 'shinR' };
// ما يظهر من الملابس وأجزاء الجسم مع كل لباس (الأجزاء المغطاة تُخفى حتى لا تبرز من القماش)
const BODY = ['B_Neck', 'B_Torso', 'B_UpperArmL', 'B_UpperArmR', 'B_Forearms', 'B_Hands', 'B_Thighs', 'B_Shins', 'B_Feet'];
const OUTFITS = {
  ihram: ['Izar', 'Rida', 'Sandals', 'B_Neck', 'B_Forearms', 'B_Hands', 'B_Shins', 'B_Feet'],
  idtiba: ['Izar', 'RidaIdtiba', 'Sandals', 'B_Neck', 'B_Torso', 'B_UpperArmR', 'B_Forearms', 'B_Hands', 'B_Shins', 'B_Feet'],
  thobe: ['Thobe', 'Taqiyah', 'B_Neck', 'B_Hands', 'B_Feet'],
};
const CLOTHES = ['Izar', 'Rida', 'RidaIdtiba', 'Sandals', 'Thobe', 'Taqiyah', ...BODY];

export class Person {
  /**
   * @param gltf  نتيجة تحميل person.glb
   * @param opts  { outfit: 'ihram'|'idtiba'|'thobe', skin: لون البشرة, robe: لون الثوب }
   */
  constructor(gltf, { outfit = 'thobe', skin = null, robe = null, beard = true } = {}) {
    const root = skClone(gltf.scene);
    ['CrowdIhram', 'CrowdThobe'].forEach(n => { const o = root.getObjectByName(n); o?.parent?.remove(o); });
    this.root = new THREE.Group();
    this.root.add(root);
    this.model = root;
    this.bones = {};
    root.traverse(o => {
      if (o.isBone) this.bones[o.name] = o;
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
    });
    // ألوان مخصّصة لكل شخص (تنويع الحشد والصفوف)
    root.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material; if (!m) return;
      if (skin != null && /Skin/.test(m.name)) { o.material = m.clone(); o.material.color.set(skin); }
      if (robe != null && /Thobe/.test(m.name)) { o.material = m.clone(); o.material.color.set(robe); }
    });
    this.beard = beard;
    this.setOutfit(outfit);
    // الاتجاهات المرجعية لكل عظمة (في فضاء الشخص) لتحويل زوايا المفاصل
    root.updateMatrixWorld(true);
    const rootInv = new THREE.Quaternion();
    this.A = {};
    for (const [n, b] of Object.entries(this.bones)) { const q = new THREE.Quaternion(); b.getWorldQuaternion(q); this.A[n] = rootInv.clone().multiply(q); }
    this.restQ = Object.fromEntries(Object.entries(this.bones).map(([n, b]) => [n, b.quaternion.clone()]));
    const hips = this.bones.hips;
    this.hipsRest = hips.position.clone();
    this.hipsParentInv = new THREE.Matrix4().copy(hips.parent.matrixWorld).invert();
    // نقطة الرأس بإطار المفاصل الأصلي (لمنظور المصلّي)
    const head = new THREE.Object3D();
    const invN = this.A.neck.clone().invert();
    head.quaternion.copy(invN);
    head.position.copy(new THREE.Vector3(0, 0.13, 0).applyQuaternion(invN));
    this.bones.neck.add(head);
    this.J = { head, hips };
    this.mixer = new THREE.AnimationMixer(root);
    this.clips = new Map();
    this.cur = null;
    this.walk = null;
    this.root.add(blobShadow());
  }

  setOutfit(outfit) {
    const show = new Set(OUTFITS[outfit] || OUTFITS.thobe);
    if (this.beard) show.add('Beard');
    this.model.traverse(o => { if (CLOTHES.includes(o.name) || o.name === 'Beard') o.visible = show.has(o.name); });
    this.outfit = outfit;
  }

  /** حساب دوران العظمة المحلي من زوايا المفصل (أويلر XYZ في إطار الأب كما في المحاكاة الأصلية). */
  localQuat(n, euler, out = new THREE.Quaternion()) {
    const R = new THREE.Quaternion().setFromEuler(new THREE.Euler(euler[0], euler[1], euler[2], 'XYZ'));
    return out.copy(this.A[PARENT[n]]).invert().multiply(R).multiply(this.A[n]);
  }

  hipsPos(y, z, out = new THREE.Vector3()) {
    return out.set(0, y, z).applyMatrix4(this.hipsParentInv);
  }

  /** مقطع حركة من وضعية واحدة (أو عدة إطارات) — تُشغَّل بـ AnimationMixer. */
  clipFor(pose) {
    if (this.clips.has(pose)) return this.clips.get(pose);
    const tracks = [];
    const hp = this.hipsPos(pose.y, pose.z);
    tracks.push(new THREE.VectorKeyframeTrack('hips.position', [0], hp.toArray()));
    for (const n of JOINTS) {
      if (!this.bones[n]) continue;
      tracks.push(new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, [0], this.localQuat(n, pose[n]).toArray()));
    }
    const clip = new THREE.AnimationClip(pose.name || 'pose', 0.001, tracks);
    this.clips.set(pose, clip);
    return clip;
  }

  walkClip(walkFn) {
    if (this.walk) return this.walk;
    const N = 24, times = [], tr = {};
    const hp = [];
    for (let i = 0; i <= N; i++) {
      const ph = i / N * Math.PI * 2, p = walkFn(ph);
      times.push(i / N);
      hp.push(...this.hipsPos(p.y, p.z).toArray());
      for (const n of JOINTS) (tr[n] ||= []).push(...this.localQuat(n, p[n]).toArray());
    }
    const tracks = [new THREE.VectorKeyframeTrack('hips.position', times, hp), ...JOINTS.map(n => new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, tr[n]))];
    this.walk = this.mixer.clipAction(new THREE.AnimationClip('walk', 1, tracks));
    this.walk.timeScale = 0;
    return this.walk;
  }

  /** انتقال ناعم إلى وضعية (مدة d ثانية). */
  pose(p, d = 0.8) {
    const a = this.mixer.clipAction(this.clipFor(p));
    if (a === this.cur && a.isRunning()) return;
    a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.enabled = true; a.setEffectiveWeight(1); a.play();
    if (this.cur && this.cur !== a) this.cur.crossFadeTo(a, Math.max(0.01, d), false);
    else if (this.walk?.isRunning()) this.walk.crossFadeTo(a, Math.max(0.01, d), false);
    this.cur = a;
  }

  /** وضعية فورية بلا انتقال. */
  now(p) {
    this.mixer.stopAllAction();
    const a = this.mixer.clipAction(this.clipFor(p));
    a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.setEffectiveWeight(1); a.play();
    this.cur = a;
    this.mixer.update(0);
  }

  /** دورة المشي عند الطور phase (بالراديان). */
  walkAt(phase, walkFn) {
    const w = this.walkClip(walkFn);
    if (!w.isRunning()) {
      w.reset(); w.timeScale = 0; w.setEffectiveWeight(1); w.play();
      if (this.cur) this.cur.crossFadeTo(w, 0.25, false);
      this.cur = null;
    }
    w.time = ((phase / (Math.PI * 2)) % 1 + 1) % 1;
  }

  update(dt) { this.mixer.update(dt); }
}

let _blob = null;
function blobShadow(r = 0.45) {
  if (!_blob) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,.42)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    _blob = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2.4), new THREE.MeshBasicMaterial({ map: _blob, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.012; m.renderOrder = 1;
  return m;
}

/** حشد من نسخة خفيفة للشخص (InstancedMesh واحد). */
export function crowdFrom(gltf, n, { kind = 'CrowdIhram', mixed = false } = {}) {
  const { geo, mat } = meshPart(gltf, kind);
  geo.translate(-geo.boundingBox?.getCenter?.(new THREE.Vector3())?.x || 0, 0, 0);
  geo.computeBoundingBox();
  const c = geo.boundingBox.getCenter(new THREE.Vector3());
  geo.translate(-c.x, -geo.boundingBox.min.y, -c.z);
  const m = Array.isArray(mat) ? mat.map(x => x.clone()) : mat.clone();
  const mesh = new THREE.InstancedMesh(geo, m, n);
  mesh.castShadow = false; mesh.receiveShadow = true; mesh.frustumCulled = false;
  if (mixed) {
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) { col.setHSL(0.07, 0.25, 0.55 + Math.random() * 0.45); mesh.setColorAt(i, col); }
  }
  const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  return {
    mesh, n,
    set(i, x, y, z, rot = 0, sc = 1) { q.setFromAxisAngle(up, rot); s.setScalar(sc); p.set(x, y, z); M4.compose(p, q, s); mesh.setMatrixAt(i, M4); },
    commit() { mesh.instanceMatrix.needsUpdate = true; },
  };
}
