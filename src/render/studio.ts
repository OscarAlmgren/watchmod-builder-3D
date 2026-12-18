/** The studio view: softbox reflections, shadows and contact shading. Real time, not path traced. */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";

/** A dark room with a few bright panels: what polished steel and glass need to look like themselves. */
function softboxes(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0.09, 0.095, 0.105);
  const panel = new THREE.PlaneGeometry(1, 1);
  const materials: THREE.Material[] = [];
  const box = (x: number, y: number, z: number, width: number, height: number, power: number) => {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    material.color.setScalar(power);
    const mesh = new THREE.Mesh(panel, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, 1);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
    materials.push(material);
  };
  box(-8, 2, 3, 3, 12, 4.5); // strip, left
  box(8, -1, 3, 2, 12, 3); // strip, right
  box(0, 9, 2, 12, 4, 2.5); // overhead
  box(-3, 6, 8, 5, 3, 1.6); // glint on the crystal
  box(2, -5, 9, 9, 6, 0.7); // soft front fill
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(room, 0.02);
  pmrem.dispose();
  panel.dispose();
  for (const material of materials) material.dispose();
  return target;
}

function backdrop(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(256, 200, 20, 256, 256, 400);
  gradient.addColorStop(0, "#777b82");
  gradient.addColorStop(0.55, "#3b3e44");
  gradient.addColorStop(1, "#141518");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createStudio(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  const environment = softboxes(renderer);
  const background = backdrop();

  const key = new THREE.DirectionalLight("#fff6ec", 1.4);
  key.position.set(-35, 45, 80);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 20, far: 220 });
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.12;
  key.shadow.radius = 4;

  const size = renderer.getSize(new THREE.Vector2());
  const composer = new EffectComposer(
    renderer,
    new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }),
  );
  composer.addPass(new RenderPass(scene, camera));
  const occlusion = new GTAOPass(scene, camera, size.x, size.y);
  occlusion.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1, thickness: 2, scale: 1.2, samples: 16 });
  // Glass and lettering must not shade what is under them.
  const shade = occlusion.render.bind(occlusion);
  occlusion.render = (...args) => {
    const hidden: THREE.Object3D[] = [];
    scene.traverseVisible((child) => {
      if (child instanceof THREE.Mesh && !Array.isArray(child.material) && child.material.transparent) hidden.push(child);
    });
    for (const object of hidden) object.visible = false;
    shade(...args);
    for (const object of hidden) object.visible = true;
  };
  composer.addPass(occlusion);
  composer.addPass(new OutputPass());

  return {
    key,
    background,
    environment: environment.texture,
    setSize(width: number, height: number, pixelRatio: number) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
    },
    /** Contact shading is the costly part, so it is left out while things move. */
    render(still: boolean) {
      occlusion.enabled = still;
      composer.render();
    },
  };
}
