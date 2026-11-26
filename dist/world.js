import * as THREE from './vendor/three.module.min.js';
import { pathPoint, scenarios, vehicle } from './driving.js';

const materials = new Map();
function material(color) {
  if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.82 }));
  return materials.get(color);
}

function mesh(parent, geometry, surface, x, y, z, shadow = false) {
  const object = new THREE.Mesh(geometry, surface);
  object.position.set(x, y, z);
  object.castShadow = shadow;
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

function box(parent, x, y, z, width, height, length, color, shadow = false) {
  return mesh(parent, new THREE.BoxGeometry(width, height, length), material(color), x, y, z, shadow);
}

function flat(parent, x, z, width, length, color, height = 0.008) {
  const object = mesh(parent, new THREE.PlaneGeometry(width, length), material(color), x, height, z);
  object.rotation.x = -Math.PI / 2;
  return object;
}

function randomGenerator(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function asphaltTexture() {
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = textureCanvas.height = 256;
  const context = textureCanvas.getContext('2d');
  const data = context.createImageData(256, 256);
  const random = randomGenerator(618);
  for (let offset = 0; offset < data.data.length; offset += 4) {
    const value = 89 + Math.round((random() + random() + random() - 1.5) * 28);
    data.data.set([value, value + 1, value, 255], offset);
  }
  context.putImageData(data, 0, 0);
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(21, 16);
  texture.anisotropy = 4;
  return texture;
}

function createSky(scene) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(190, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: {
        zenith: { value: new THREE.Color(0x4b9bc6) },
        horizon: { value: new THREE.Color(0xdde9e5) },
      },
      vertexShader: `
        varying vec3 skyPosition;
        void main() {
          skyPosition = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 skyPosition;
        uniform vec3 zenith;
        uniform vec3 horizon;
        float hashAt(vec2 cell) {
          vec3 n = fract(cell.xyx * vec3(.1031, .1030, .0973));
          n += dot(n, n.yzx + 33.33);
          return fract((n.x + n.y) * n.z);
        }
        float noise(vec2 p) {
          vec2 cell = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          vec4 hash = vec4(hashAt(cell), hashAt(cell + vec2(1.,0.)), hashAt(cell + vec2(0.,1.)), hashAt(cell + vec2(1.)));
          return mix(mix(hash.x, hash.y, f.x), mix(hash.z, hash.w, f.x), f.y);
        }
        void main() {
          vec3 direction = normalize(skyPosition);
          float height = max(0.0, direction.y);
          float sunlight = pow(max(0.0, dot(direction, normalize(vec3(-0.8, 0.32, 0.44)))), 16.0);
          vec3 gradient = mix(horizon, zenith, smoothstep(0.0, 0.53, height));
          vec2 p = direction.xz / max(.09, height + .08) * vec2(2.2, 3.8);
          float cloud = .62 * noise(p) + .26 * noise(p * 2.1) + .12 * noise(p * 4.5);
          gradient = mix(gradient, vec3(.92, .94, .95), .38 * smoothstep(.30, .82, cloud) * smoothstep(.02, .18, height));
          gl_FragColor = vec4(mix(gradient, vec3(1.0, 0.88, 0.71), sunlight * 0.24), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
  );
  scene.add(sky);
}

function distantRidge(parent, radius, base, color, seed) {
  const random = randomGenerator(seed);
  const positions = [];
  const count = 130;
  const top = index => {
    const angle = 2 * Math.PI * (index % count) / count;
    const height = base + 3.2 * Math.sin(angle * 3 + seed) + 2.5 * Math.sin(angle * 7) + random() * 2.15;
    return [radius * Math.sin(angle), height, radius * Math.cos(angle)];
  };
  const ridge = Array.from({ length: count }, (_, index) => top(index));
  const floor = p => [p[0], -3, p[2]];
  ridge.forEach((p, index) => {
    const q = ridge[(index + 1) % count];
    positions.push(...p, ...q, ...floor(p), ...q, ...floor(q), ...floor(p));
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  parent.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false })));
}

function cone(parent, x, z) {
  box(parent, x, 0.032, z, 0.39, 0.064, 0.39, 0x262d2a, true);
  mesh(parent, new THREE.CylinderGeometry(0.029, 0.154, 0.45, 16), material(0xf07637), x, 0.267, z, true);
  mesh(parent, new THREE.CylinderGeometry(0.067, 0.09, 0.079, 16), material(0xf6ead4), x, 0.329, z);
}

function pine(parent, x, z, scale, shade) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.scale.setScalar(scale);
  parent.add(group);
  mesh(group, new THREE.CylinderGeometry(0.052, 0.105, 2.5, 7), material(0x554b39), 0, 1.25, 0);
  const random = randomGenerator(Math.round(x * 73 + z * 51));
  const branches = [];
  for (let level = 0; level < 8; level++) {
    const base = .68 + level * .30;
    const radius = 1.12 - level * .115;
    const count = 9 + Math.floor(random() * 4);
    const phase = random() * Math.PI;
    for (let branch = 0; branch < count; branch++) {
      const angle = phase + 2 * Math.PI * branch / count;
      const reach = radius * (.85 + random() * .23);
      const tip = [reach * Math.cos(angle), base - random() * .18, reach * Math.sin(angle)];
      const crown = [0, base + radius * .75 + .19, 0];
      for (const side of [-1, 1]) {
        const edge = angle + side * Math.PI / count;
        const flank = [.66 * radius * Math.cos(edge), base + .07, .66 * radius * Math.sin(edge)];
        if (side < 0) branches.push(...crown, ...tip, ...flank);
        else branches.push(...crown, ...flank, ...tip);
      }
    }
  }
  const foliage = new THREE.BufferGeometry();
  foliage.setAttribute('position', new THREE.Float32BufferAttribute(branches, 3));
  foliage.computeVertexNormals();
  mesh(group, foliage, material(shade), 0, 0, 0, true);
}

function tree(parent, x, z, scale, seed) {
  const random = randomGenerator(seed);
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.scale.setScalar(scale);
  parent.add(group);
  mesh(group, new THREE.CylinderGeometry(0.083, 0.14, 3.4, 9), material(0x5c5140), 0, 1.7, 0, true);
  const greens = [0x365845, 0x527553, 0x597f58, 0x47674b, 0x658458];
  for (let index = 0; index < 9; index++) {
    const angle = index * 2.4;
    const radius = index < 2 ? 0.35 : 0.75 + random() * 0.43;
    const crown = mesh(group, new THREE.IcosahedronGeometry(0.91 + random() * 0.37, 1), material(greens[index % greens.length]),
      Math.cos(angle) * radius, 2.86 + random() * 1.03, Math.sin(angle) * radius, true);
    crown.rotation.set(random() * 2, random() * 2, random() * 2);
    crown.scale.y = 0.78 + random() * 0.39;
  }
}

function lamp(parent, x, z, orientation = 0) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = orientation;
  parent.add(group);
  box(group, 0, 0.18, 0, 0.23, 0.36, 0.23, 0x697879, true);
  mesh(group, new THREE.CylinderGeometry(0.038, 0.07, 5.9, 9), material(0x465558), 0, 2.95, 0, true);
  box(group, 0, 5.82, 0.45, 0.068, 0.075, 0.9, 0x465558);
  box(group, 0, 5.8, 0.91, 0.28, 0.095, 0.56, 0x3d4a4c);
  box(group, 0, 5.744, 0.91, 0.22, 0.02, 0.4, 0xd7dcca);
}

function paintText(parent, label, x, z, width, length, color, yaw = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  context.font = '800 75px sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = color;
  context.fillText(label, 256, 66, 485);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const surface = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  const patch = mesh(parent, new THREE.PlaneGeometry(width, length), surface, x, 0.034, z);
  patch.rotation.set(-Math.PI / 2, 0, yaw);
}

function goalPaint(parent, target) {
  const { x, z, width, length, yaw } = target;
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = yaw;
  parent.add(group);
  const fill = mesh(group, new THREE.PlaneGeometry(width, length),
    new THREE.MeshBasicMaterial({ color: 0x388c73, transparent: true, opacity: 0.22, depthWrite: false }), 0, 0.015, 0);
  fill.rotation.x = -Math.PI / 2;
  for (const side of [-1, 1]) {
    flat(group, side * width / 2, 0, 0.105, length + 0.09, 0x69dbac, 0.024);
    for (const end of [-1, 1]) {
      flat(group, side * (width / 2 - 0.24), end * length / 2, 0.53, 0.105, 0x69dbac, 0.024);
    }
  }
  paintText(group, 'P', 0, -0.55, 2.3, 0.95, '#9af1c5', Math.PI);
}

function wheel(parent, x, z, radius, width) {
  const tire = mesh(parent, new THREE.CylinderGeometry(radius, radius, width, 22), material(0x232829), x, radius, z, true);
  tire.rotation.z = Math.PI / 2;
  const side = Math.sign(x);
  const hub = mesh(parent, new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, 0.025, 14),
    material(0x777e7d), x + side * width * 0.51, radius, z);
  hub.rotation.z = Math.PI / 2;
  const center = mesh(parent, new THREE.CylinderGeometry(radius * 0.25, radius * 0.25, 0.018, 12),
    material(0x353c3c), x + side * width * 0.56, radius, z);
  center.rotation.z = Math.PI / 2;
}

function profile(parent, outline, width, y, color, shadow = true) {
  const shape = new THREE.Shape();
  outline.forEach(([z, height], index) => {
    if (index === 0) shape.moveTo(z, height);
    else shape.lineTo(z, height);
  });
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelSize: 0.072, bevelThickness: 0.066, bevelSegments: 2, steps: 1, curveSegments: 2 });
  geometry.translate(0, 0, -width / 2);
  geometry.rotateY(-Math.PI / 2);
  return mesh(parent, geometry, material(color), 0, y, 0, shadow);
}

function parkedCar(parent, car) {
  const group = new THREE.Group();
  group.position.set(car.x, 0, car.z);
  group.rotation.y = car.yaw;
  parent.add(group);
  const half = car.length / 2;
  const sedan = [
    [-half + .13, .13], [-half + .04, .30], [-half + .13, .59], [-1.26, .72],
    [0.93, .73], [half - .36, .66], [half - .07, .54], [half - .07, .2], [half - .26, .12],
  ];
  profile(group, sedan, car.width - .21, .22, car.color);
  profile(group, [[-1.29, 0], [-0.74, .50], [-0.55, .58], [.43, .58], [.66, .49], [1.18, 0]],
    car.width * 0.79, .907, 0x273b41);
  profile(group, [[-.83, 0], [-.58, .144], [-.48, .16], [.40, .16], [.60, .06], [.68, 0]],
    car.width * .78, 1.365, car.color);
  for (const side of [-1, 1]) {
    for (const z of [-half * .63, half * .64]) wheel(group, side * (car.width / 2 - .105), z, .34, .20);
    box(group, side * car.width * .413, 1.159, -.12, .038, .43, .084, 0x172527);
    box(group, side * car.width * .429, 1.227, .73, .19, .10, .24, car.color);
    box(group, side * car.width * .314, .661, half - .05, .45, .105, .065, 0xe0e6df);
    box(group, side * car.width * .311, .679, -half + .04, .44, .10, .084, 0xac3b32);
    box(group, side * car.width * .31, .65, -half + .014, .25, .034, .018, 0xd7755d);
  }
  box(group, 0, .412, half - .007, .87, .126, .055, 0x242a29);
  box(group, 0, .531, -half + .005, .43, .121, .036, 0xb7bfb4);
  box(group, 0, .531, half + .006, .43, .114, .02, 0xb7bfb4);
}

function industrialBuilding(parent, x, z, width, depth, yaw, wallColor) {
  const building = new THREE.Group();
  building.position.set(x, 0, z);
  building.rotation.y = yaw;
  parent.add(building);
  box(building, 0, 2.28, 0, width, 4.56, depth, wallColor, true);
  box(building, 0, 4.61, 0, width + .29, .26, depth + .27, 0x556b68, true);
  box(building, 0, .21, depth / 2 + .005, width, .42, .08, 0x9da9a0);
  const sections = Math.round(width / 3.65);
  const step = width / sections;
  for (let index = 0; index <= sections; index++) {
    box(building, -width / 2 + step * index, 2.39, depth / 2 + .035, .094, 4.2, .14, 0x9ea9a3);
  }
  for (let index = 0; index < sections; index++) {
    const sectionX = (index + .5) * step - width / 2;
    const front = depth / 2;
    if (index % 3 === 1) {
      box(building, sectionX, 1.47, front + .059, step * .73, 2.94, .10, 0x646e6b);
      box(building, sectionX, 1.44, front + .124, step * .66, 2.78, .08, 0x84918c);
      for (let seam = 0.24; seam < 2.8; seam += .22) {
        box(building, sectionX, seam, front + .168, step * .65, .017, .012, 0x697b76);
      }
      for (const side of [-1, 1]) {
        box(building, sectionX + side * step * .39, .38, front + .28, .13, .76, .13, 0xe8b154, true);
      }
      box(building, sectionX, 3.08, front + .31, step * .85, .11, .62, 0x586c67, true);
    } else {
      box(building, sectionX, 1.91, front + .08, step * .78, 1.13, .12, 0x627773);
      for (const side of [-1, 1]) {
        box(building, sectionX + side * step * .19, 1.92, front + .15, step * .355, .98, .07,
          index % 2 ? 0x506e73 : 0x607e7f);
        box(building, sectionX + side * step * .19, 2.20, front + .193, step * .355, .30, .019, 0x729396);
      }
      box(building, sectionX, 1.32, front + .16, step * .81, .09, .25, 0x788987, true);
    }
  }
  box(building, 0, 3.76, depth / 2 + .09, width, .11, .16, 0x96a6a0, true);
}

function buildLot(parent) {
  flat(parent, 0, -8.88, 45, .9, 0xaeb4a8);
  box(parent, 0, .075, -8.51, 45, .15, .19, 0xc7c9bb, true);
  for (let index = -5; index <= 5; index++) {
    const x = index * 2.86;
    if (index !== 0 && index !== 1) flat(parent, x - 1.43, -4.63, .084, 5.33, 0xd9d9c9);
    if (index) flat(parent, x, -7.26, 2.8, .085, 0xd9d9c9);
  }
  for (let x = -19; x < 20; x += 3.7) flat(parent, x, 3.7, 1.85, .085, 0xc1ba96);
  for (let index = 0; index < 8; index++) flat(parent, -14.6 + index * .32, -1.85, .125, 1, 0xd6d6c5);
  industrialBuilding(parent, -4, -12.2, 31, 5, 0, 0xc4c9be);
  industrialBuilding(parent, -26, 0.6, 21, 6, Math.PI / 2, 0xbfc8c0);
  box(parent, -15, .15, -8.18, 3.1, .3, .48, 0x818778, true);
  box(parent, -15, .28, -8.18, 2.89, .08, .33, 0x45644b);
  for (const [x, z, orientation] of [[-11.6, -7.8, 0], [1.45, -7.85, 0], [-19, 5.9, Math.PI], [12.8, -7.8, 0]]) {
    lamp(parent, x, z, orientation);
  }
  const random = randomGenerator(79);
  for (let index = 0; index < 49; index++) {
    const x = -43 + random() * 86;
    const z = index < 30 ? -16 - random() * 12 : 12 + random() * 13;
    pine(parent, x, z, 0.9 + random() * 1.3, 0x415f49 + Math.floor(random() * 5) * 0x020403);
  }
  for (const x of [-19.9, -9.98, -4.31, 4.3, 12.86, 18.56]) {
    box(parent, x, .15, -6.88, .8, .11, .15, 0x8e9690);
  }
}

function storefront(parent, x, z, width, height, bodyColor, accent) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  parent.add(group);
  box(group, 0, height / 2, 0, width, height, 4.7, bodyColor, true);
  box(group, 0, height + .07, 0, width + .14, .18, 4.83, accent);
  for (let y = 2.25; y < height - .15; y += 2.2) {
    box(group, 0, y, -2.37, width + .09, .13, .14, accent);
  }
  const columns = Math.max(2, Math.floor(width / 1.9));
  for (let column = 0; column < columns; column++) {
    const localX = ((column + .5) / columns - .5) * width;
    box(group, localX, 1.22, -2.375, width / columns * .88, 1.8, .11, 0x405956);
    box(group, localX, 1.48, -2.442, width / columns * .76, 1.05, .035, 0x607f7a);
    box(group, localX, .7, -2.442, width / columns * .76, .45, .031, 0x3d5754);
    if (height > 3.5) box(group, localX, 3.22, -2.395, .84, 1.12, .10, 0x53686b);
    if (height > 5.5) box(group, localX, 5.38, -2.395, .8, 1.09, .10, 0x53686b);
  }
  box(group, 0, 2.24, -2.62, width * .92, .15, .62, accent, true);
}

function buildStreet(parent) {
  for (const z of [-8.04, 3.06]) box(parent, 0, .088, z, 54, .176, .36, 0xc6c5b5, true);
  box(parent, 0, .064, 4.3, 54, .128, 2.4, 0xb9b9aa);
  box(parent, 0, .062, -9.45, 54, .125, 2.7, 0xa8b1a3);
  for (let index = -26; index < 27; index += 1.5) {
    flat(parent, index, 4.2, .026, 2.16, 0x969e91, .137);
  }
  for (let x = -23; x < 24; x += 4) flat(parent, x, -4.1, 2.02, .095, 0xd5ceae);
  flat(parent, 0, -7.73, 51, .06, 0xd4d5c7);
  for (const x of [-18.8, 17.5]) {
    for (let stripe = 0; stripe < 7; stripe++) flat(parent, x, -6.64 + stripe * 1.34, 2.4, .44, 0xd6d9ca);
  }
  for (let index = 0; index < 9; index++) {
    const x = -25 + index * 6.4;
    tree(parent, x, 4.22, .83 + (index % 3) * .14, 139 + index);
    tree(parent, x + 2.45, -9.65, 1.18, 159 + index);
    if (index % 2 === 0) lamp(parent, x + 1.2, 3.63, Math.PI);
    const walls = [0xc6b7a1, 0xc1c8bb, 0xc9b9a4, 0xadbdad];
    storefront(parent, x + .6, 8.32, 6.18, 4.65 + (index % 3) * .82, walls[index % walls.length],
      [0x686f60, 0x8c8778, 0x7a8777][index % 3]);
  }
  for (const x of [-20, -12.5, -5, 2.5, 10, 17.5, 25]) {
    industrialBuilding(parent, x, -14.1, 7.2, 4.1, 0, x % 2 === 0 ? 0xb7c4bb : 0xd1c7ae);
  }
}

function createGuides(parent) {
  const group = new THREE.Group();
  parent.add(group);
  const segmentCount = 22;
  const colors = [0x64e0b4, 0x7de7bd, 0xf2d879];
  const lines = Array.from({ length: 2 }, () => Array.from({ length: segmentCount }, (_, index) =>
    flat(group, 0, 0, .05, .115, colors[index > 16 ? 0 : index > 7 ? 1 : 2], .042)));
  return { group, lines };
}

export function createWorld(element) {
  const scene = new THREE.Scene();
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.17;
  element.appendChild(renderer.domElement);

  scene.fog = new THREE.FogExp2(0xc0d2cc, .013);
  scene.add(new THREE.HemisphereLight(0xe5f4ff, 0xa5a99a, 2.1));
  const sun = new THREE.DirectionalLight(0xffedcf, 2.15);
  sun.position.set(-20, 24, 13);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -29, right: 29, top: 24, bottom: -24, near: 1, far: 75 });
  sun.shadow.normalBias = .027;
  sun.shadow.bias = -.0002;
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(52, 1, .058, 210);
  createSky(scene);
  distantRidge(scene, 117, 12, 0x88a9a9, 1);
  distantRidge(scene, 91, 7, 0x82a297, 2);
  distantRidge(scene, 64, 3.8, 0x728f7c, 4);
  flat(scene, 0, 0, 280, 280, 0x7e8c70, -.025);
  const pavement = mesh(scene, new THREE.PlaneGeometry(57, 42),
    new THREE.MeshStandardMaterial({ color: 0xf2efeb, map: asphaltTexture(), roughness: .95 }), 0, 0, 0);
  pavement.rotation.x = -Math.PI / 2;

  const zones = {};
  for (const [key, scenario] of Object.entries(scenarios)) {
    const group = new THREE.Group();
    scene.add(group);
    if (key === 'bay') buildLot(group);
    else buildStreet(group);
    goalPaint(group, scenario.target);
    scenario.parked.forEach(car => parkedCar(group, car));
    scenario.cones.forEach(item => cone(group, item.x, item.z));
    zones[key] = group;
  }
  const guides = createGuides(scene);
  let scenarioKey = 'bay';

  function resize() {
    const { clientWidth: width, clientHeight: height } = element;
    if (!width || !height) return;
    const aspect = width / height;
    camera.aspect = aspect;
    // Favor peripheral vision on narrow screens and ease into a milder wide lens on desktop.
    camera.fov = THREE.MathUtils.clamp(85 - 12 * aspect, 58, 76);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }
  resize();

  return {
    resize,
    setScenario(key) {
      if (scenarioKey !== key) renderer.shadowMap.needsUpdate = true;
      scenarioKey = key;
    },
    draw(drive, reverseView) {
      zones.bay.visible = scenarioKey === 'bay';
      zones.street.visible = scenarioKey === 'street';
      const direction = reverseView ? -1 : 1;
      const headingX = Math.sin(drive.yaw);
      const headingZ = Math.cos(drive.yaw);
      const cameraOffset = reverseView ? -.55 : .43;
      const height = reverseView ? 1.67 : 1.61;
      camera.position.set(drive.x + headingX * cameraOffset, height, drive.z + headingZ * cameraOffset);
      const glance = drive.yaw + (reverseView ? -.14 : 0);
      camera.lookAt(camera.position.x + Math.sin(glance) * direction * 10, height - (reverseView ? 1.43 : .91),
        camera.position.z + Math.cos(glance) * direction * 10);

      guides.group.visible = reverseView && !drive.complete;
      if (guides.group.visible) {
        guides.lines.forEach((line, rail) => line.forEach((mark, index) => {
          const pose = pathPoint(drive, -vehicle.length / 2 - .32 - index * .19);
          const edge = rail ? .79 : -.79;
          mark.position.x = pose.x + Math.cos(pose.yaw) * edge;
          mark.position.z = pose.z - Math.sin(pose.yaw) * edge;
          mark.rotation.z = pose.yaw;
        }));
      }
      renderer.render(scene, camera);
    },
  };
}
