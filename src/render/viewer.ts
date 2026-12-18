/** The Three.js scene: keeps meshes in step with the store, picks, marks the selection and makes thumbnails. */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { poses } from "../model/animation";
import { emptyBuild } from "../model/build";
import { getPart, type Catalog } from "../model/catalog";
import { partKey } from "../model/diff";
import type { Store } from "../model/store";
import { buildTree, findNode, nodeIdForPick, type Pick, type TreeNode } from "../model/tree";
import type { Customisation, SequenceEntry, SlotId, Template } from "../model/types";
import { caseInfo, type CaseInfo, type Vec3 } from "./layout";
import { outline } from "./outlines";
import { buildPart, disposeObject, type BuildContext } from "./parts";
import { Scope } from "./resources";
import { createStudio } from "./studio";

interface Shown {
  object: THREE.Group;
  content: THREE.Object3D;
  scope: Scope;
  signature: string;
  slot: SlotId;
  mount: Vec3;
}

/** How far out a part is when it starts its way in. */
const APPROACH: Record<SlotId, Vec3> = {
  case: [0, 0, -50], movement: [0, 0, 40], dial: [0, 0, 40], chapterRing: [0, 0, 38],
  hourHand: [0, 0, 40], minuteHand: [0, 0, 42], secondHand: [0, 0, 44], crystal: [0, 0, 45],
  crown: [25, 0, 0], bezel: [0, 0, 48], strap: [0, 45, 0],
};
const HOME = new THREE.Vector3(0, -68, 142);
const DEFAULT_CASE = "case-srpg31";

function stage(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04);
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.45;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.85;
  room.dispose();
  pmrem.dispose();
  const sun = new THREE.DirectionalLight("#ffffff", 0.9);
  sun.position.set(-30, 40, 80);
  scene.add(sun);
  return { scene, sun, environment: environment.texture };
}

export function createViewer(host: HTMLElement, store: Store, catalog: Catalog, templates: Template[]) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  host.appendChild(renderer.domElement);
  // Costs nothing until a light casts a shadow, which only the studio's key light does.
  renderer.shadowMap.enabled = true;
  const plain = stage(renderer);
  const { scene } = plain;
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 1000);
  camera.position.copy(HOME);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.minDistance = 55;
  controls.maxDistance = 320;

  let dirty = true;
  const invalidate = () => void (dirty = true);
  controls.addEventListener("change", invalidate);

  const shown = new Map<string, Shown>();
  const outlines = new Map<SlotId, { line: THREE.LineSegments; signature: string }>();
  const marked: THREE.LineSegments[] = [];
  const edgeCache = new Map<THREE.BufferGeometry, THREE.EdgesGeometry>();
  const edgeMaterial = new THREE.LineBasicMaterial({ color: "#ff7a1a" });
  let lastCase = DEFAULT_CASE;

  const context = (
    entry: SequenceEntry, layout: CaseInfo, customisation: Customisation, scope: Scope, studio = false,
  ): BuildContext => ({
    scope, slot: entry.slot, options: entry.options ?? {}, layout, customisation, studio,
  });
  let studio: ReturnType<typeof createStudio> | null = null;
  let studioOn = false;

  function make(entry: SequenceEntry, layout: CaseInfo, customisation: Customisation, signature: string): Shown {
    const part = getPart(catalog, entry.partId);
    const scope = new Scope();
    const own = entry.slot === "case" ? caseInfo(part) : layout;
    const content = buildPart(part, context(entry, layout, customisation, scope, studioOn), own);
    if (studioOn) {
      content.traverse((child) => {
        if (!(child instanceof THREE.Mesh) || child.userData.glass) return;
        child.castShadow = !(child.material instanceof THREE.MeshBasicMaterial);
        child.receiveShadow = true;
      });
    }
    const object = new THREE.Group();
    object.add(content);
    object.userData.slot = entry.slot;
    scene.add(object);
    return { object, content, scope, signature, slot: entry.slot, mount: layout.point(entry.slot) };
  }

  function remove(key: string) {
    const item = shown.get(key);
    if (!item) return;
    disposeObject(item.object);
    item.scope.dispose();
    shown.delete(key);
  }

  function place(item: Shown, presence: number) {
    const away = 1 - presence;
    const [dx, dy, dz] = APPROACH[item.slot];
    const [x, y, z] = item.mount;
    item.object.scale.setScalar(Math.min(1, presence * 3));
    if (item.slot === "strap") {
      // Each half comes in along its own lug.
      item.object.position.set(x, y, z);
      for (const half of item.content.children) half.children[0]!.position.set(dx * away, dy * away, dz * away);
      return;
    }
    const offset = new THREE.Vector3(dx, dy, dz);
    if (item.slot === "crown") offset.applyAxisAngle(new THREE.Vector3(0, 0, 1), item.content.rotation.z);
    item.object.position.set(x, y, z).addScaledVector(offset, away);
  }

  function unmark() {
    for (const line of marked.splice(0)) line.removeFromParent();
  }

  function edgesOf(geometry: THREE.BufferGeometry): THREE.EdgesGeometry {
    const cached = edgeCache.get(geometry);
    if (cached) return cached;
    const edges = new THREE.EdgesGeometry(geometry, 30);
    edgeCache.set(geometry, edges);
    const release = () => {
      geometry.removeEventListener("dispose", release);
      edgeCache.delete(geometry);
      edges.dispose();
    };
    geometry.addEventListener("dispose", release);
    return edges;
  }

  // Selection is drawn as edge lines: the part keeps its own colour, so colour edits stay true.
  function mark(root: THREE.Object3D) {
    const meshes: THREE.Mesh[] = [];
    root.traverse((child) => {
      if (child instanceof THREE.Mesh) meshes.push(child);
    });
    for (const mesh of meshes) {
      const count = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
      for (let i = 0; i < count; i++) {
        const line = new THREE.LineSegments(edgesOf(mesh.geometry), edgeMaterial);
        line.raycast = () => {}; // picking must hit the part itself
        if (mesh instanceof THREE.InstancedMesh) {
          mesh.getMatrixAt(i, line.matrix);
          line.matrixAutoUpdate = false;
        }
        mesh.add(line);
        marked.push(line);
      }
    }
  }

  function highlight(node: TreeNode | undefined) {
    if (!node) return;
    for (const item of shown.values()) {
      if (!node.slots.includes(item.slot)) continue;
      if (node.targetId) {
        for (const child of item.content.children) {
          const pick = child.userData.pick as Pick | undefined;
          if (pick && nodeIdForPick(pick) === node.id) mark(child);
        }
      } else if (node.id === "dial:base") mark(item.content.children[0]!);
      else if (node.id === "dial:indices") {
        for (const child of item.content.children) if ((child.userData.pick as Pick | undefined)?.indexId) mark(child);
      } else mark(item.content);
    }
  }

  function sync() {
    const { anim, history, selection } = store.getState();
    const build = history.present;
    const committed = new Map(build.sequence.map((e) => [partKey(e), e]));
    lastCase = build.sequence.find((e) => e.slot === "case")?.partId ?? lastCase;
    const layout = caseInfo(getPart(catalog, lastCase));
    unmark();

    const seen = new Set<string>();
    const occupied = new Set<SlotId>();
    for (const pose of poses(anim)) {
      if (pose.presence <= 0) continue;
      seen.add(pose.key);
      occupied.add(pose.entry.slot);
      // A part on its way out keeps its own look: only committed parts are rebuilt.
      const current = committed.get(pose.key);
      const entry = current ?? pose.entry;
      const signature = JSON.stringify([
        entry.partId, entry.options, layout.part.id, studioOn,
        entry.slot === "dial" ? build.customisation : build.customisation.luminous,
      ]);
      let item = shown.get(pose.key);
      if (!item || (current && item.signature !== signature)) {
        // Build before disposing, so textures and geometries both versions use are kept.
        const next = make(entry, layout, build.customisation, signature);
        remove(pose.key);
        shown.set(pose.key, (item = next));
      }
      place(item, pose.presence);
    }
    for (const key of [...shown.keys()]) if (!seen.has(key)) remove(key);

    const node = selection ? findNode(buildTree(build, catalog), selection) : undefined;
    // Building from blank shows every empty slot. A template only shows what you have taken away.
    const expected = templates.find((x) => x.id === build.templateId)?.build.sequence.map((e) => e.slot);
    for (const slot of catalog.rules.slots) {
      const picked = node?.slots.includes(slot.id) ?? false;
      const wanted = !occupied.has(slot.id) && (!expected || picked || expected.includes(slot.id));
      const signature = wanted ? `${layout.part.id}:${picked}` : "";
      const existing = outlines.get(slot.id);
      if (existing?.signature === signature) continue;
      if (existing) {
        existing.line.removeFromParent();
        existing.line.geometry.dispose();
        outlines.delete(slot.id);
      }
      if (!signature) continue;
      const line = outline(slot.id, layout, picked);
      scene.add(line);
      outlines.set(slot.id, { line, signature });
    }
    // The studio view is for looking: no outlines or selection lines in the picture.
    for (const { line } of outlines.values()) line.visible = !studioOn;
    if (!studioOn) highlight(node);
  }

  // --- Picking ---------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  let down: { x: number; y: number } | null = null;
  renderer.domElement.addEventListener("pointerdown", (e) => (down = { x: e.clientX, y: e.clientY }));
  renderer.domElement.addEventListener("pointerup", (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    const rect = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(
      new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1),
      camera,
    );
    const hits = raycaster.intersectObjects([...shown.values()].map((s) => s.object), true);
    // Glass is only picked when there is nothing behind it.
    const hit = hits.find((h) => !h.object.userData.glass) ?? hits[0];
    let object: THREE.Object3D | null = hit?.object ?? null;
    while (object && !object.userData.pick && !object.userData.slot) object = object.parent;
    if (!object) return store.select(null);
    const pick = (object.userData.pick as Pick | undefined) ?? { slot: object.userData.slot as SlotId };
    store.select(nodeIdForPick(pick));
  });

  // --- Keyboard --------------------------------------------------------------
  renderer.domElement.tabIndex = 0;
  renderer.domElement.addEventListener("keydown", (e) => {
    const spherical = new THREE.Spherical().setFromVector3(new THREE.Vector3(camera.position.x, camera.position.z, -camera.position.y));
    if (e.key === "ArrowLeft") spherical.theta -= 0.15;
    else if (e.key === "ArrowRight") spherical.theta += 0.15;
    else if (e.key === "ArrowUp") spherical.phi -= 0.15;
    else if (e.key === "ArrowDown") spherical.phi += 0.15;
    else if (e.key === "+") spherical.radius *= 0.9;
    else if (e.key === "-") spherical.radius *= 1.1;
    else if (e.key === "0") return resetView();
    else return;
    e.preventDefault();
    spherical.makeSafe();
    const v = new THREE.Vector3().setFromSpherical(spherical);
    camera.position.set(v.x, -v.z, v.y);
    controls.update();
    invalidate();
  });

  function resetView() {
    camera.position.copy(HOME);
    controls.update();
    invalidate();
  }

  // --- Loop ------------------------------------------------------------------
  const screenRatio = Math.min(window.devicePixelRatio, 2);
  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    renderer.setSize(w, h);
    studio?.setSize(w, h, screenRatio);
    camera.aspect = w / h;
    // Widen the view in narrow windows so the whole watch stays in frame.
    camera.fov = camera.aspect < 1 ? 30 / camera.aspect ** 0.8 : 30;
    camera.updateProjectionMatrix();
    invalidate();
  });
  resize.observe(host);

  let changed = true;
  let movedAt = 0;
  let settled = false;
  store.subscribe(() => (changed = true));

  function setStudio(on: boolean) {
    if (on === studioOn) return;
    studioOn = on;
    if (on && !studio) studio = createStudio(renderer, scene, camera);
    if (!studio) return;
    const size = renderer.getSize(new THREE.Vector2());
    studio.setSize(size.x, size.y, screenRatio);
    scene.environment = on ? studio.environment : plain.environment;
    scene.environmentIntensity = on ? 1 : 0.45;
    scene.background = on ? studio.background : null;
    renderer.toneMappingExposure = on ? 1 : 0.85;
    plain.sun.removeFromParent();
    studio.key.removeFromParent();
    scene.add(on ? studio.key : plain.sun);
    changed = true;
  }
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dtMs = Math.min(100, now - last);
    last = now;
    const { phase } = store.getState().anim;
    if (phase === "playing" || phase === "transition") store.animate({ type: "TICK", dtMs });
    if (changed) {
      changed = false;
      sync();
      dirty = true;
    }
    if (dirty) {
      dirty = false;
      movedAt = now;
      settled = false;
      if (studioOn) studio!.render(false);
      else renderer.render(scene, camera);
    } else if (studioOn && !settled && now - movedAt > 120) {
      // Nothing has moved for a moment: draw the full-quality picture once.
      settled = true;
      studio!.render(true);
    }
  });

  // --- Thumbnails ------------------------------------------------------------
  const cache = new Map<string, string>();
  let booth: { renderer: THREE.WebGLRenderer; scene: THREE.Scene } | null = null;

  function thumbnail(partId: string): string {
    const known = cache.get(partId);
    if (known) return known;
    if (!booth) {
      const small = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      small.setSize(128, 128);
      booth = { renderer: small, scene: stage(small).scene };
    }
    const part = getPart(catalog, partId);
    const slot = catalog.rules.slots.find((s) => s.categories.includes(part.category))!.id;
    // A strap is drawn as it would sit on a case of its own width.
    const caseId =
      part.category === "strap"
        ? [...catalog.parts.values()].find((p) => p.category === "case" && p.lugWidthMm === part.lugWidthMm)?.id
        : undefined;
    const layout = caseInfo(getPart(catalog, part.category === "case" ? part.id : (caseId ?? DEFAULT_CASE)));
    const customisation = { ...emptyBuild().customisation, ...part.dialDefaults };
    const scope = new Scope();
    const object = buildPart(part, context({ uid: "", partId, slot }, layout, customisation, scope), layout);
    booth.scene.add(object);
    const box = new THREE.Box3().setFromObject(object);
    const centre = box.getCenter(new THREE.Vector3());
    const reach = box.getSize(new THREE.Vector3()).length() / 2;
    const view = new THREE.PerspectiveCamera(30, 1, 1, 2000);
    const direction = new THREE.Vector3(0.25, -0.55, 0.8).normalize();
    view.position.copy(centre).addScaledVector(direction, reach * 3.4);
    view.lookAt(centre);
    booth.renderer.render(booth.scene, view);
    const url = booth.renderer.domElement.toDataURL();
    disposeObject(object);
    scope.dispose();
    cache.set(partId, url);
    return url;
  }

  return { canvas: renderer.domElement, thumbnail, resetView, setStudio, isStudio: () => studioOn };
}

export type Viewer = ReturnType<typeof createViewer>;
