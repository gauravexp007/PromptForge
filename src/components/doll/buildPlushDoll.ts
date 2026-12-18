import * as THREE from 'three';
import type { DollTextureBundle } from './dollTextures';

export interface PlushDollRig {
  root: THREE.Group;
  bodyBounceGroup: THREE.Group;
  torsoGroup: THREE.Group;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftEyePivot: THREE.Group;
  rightEyePivot: THREE.Group;
  smileMesh: THREE.Mesh;
  contactShadowMesh: THREE.Mesh;
  dispose: () => void;
}

/**
 * Assigns warm ambient-occlusion vertex shading to a geometry using a callback
 * returning brightness (0.65..1.0) for each vertex (x, y, z, nx, ny, nz).
 * Gives soft sculptural shadow boundaries between torso, arms, hood, and legs.
 */
function applyAmbientOcclusionVertexColors(
  geom: THREE.BufferGeometry,
  computeShade: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => number
) {
  geom.computeVertexNormals();
  const pos = geom.attributes.position;
  const norm = geom.attributes.normal;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const shade = THREE.MathUtils.clamp(
      computeShade(
        pos.getX(i),
        pos.getY(i),
        pos.getZ(i),
        norm.getX(i),
        norm.getY(i),
        norm.getZ(i)
      ),
      0.42,
      1.0
    );
    // Rich warm cream-to-caramel-umber sculptural shadow gradient
    const r = Math.min(1, shade * 1.015);
    const g = shade * (0.89 + 0.11 * shade);
    const b = shade * (0.78 + 0.22 * shade);
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/**
 * Inflates a BufferGeometry smoothly along its vertex normals to create
 * concentric translucent plush fur shell layers around the silhouette.
 * Preserves vertex colors for seamless AO shading on outer fur tips.
 */
function createInflatedShellGeometry(
  source: THREE.BufferGeometry,
  offset: number
): THREE.BufferGeometry {
  const geom = source.clone();
  geom.computeVertexNormals();
  const pos = geom.attributes.position;
  const norm = geom.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) + norm.getX(i) * offset,
      pos.getY(i) + norm.getY(i) * offset,
      pos.getZ(i) + norm.getZ(i) * offset
    );
  }
  pos.needsUpdate = true;
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Builds the plump pear-bell lower torso silhouette (LatheGeometry)
 * with subtle armpit, under-belly, and collar ambient occlusion shading.
 */
function createTorsoGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.22),
    new THREE.Vector2(0.24, 0.23),
    new THREE.Vector2(0.46, 0.30),
    new THREE.Vector2(0.60, 0.44),
    new THREE.Vector2(0.67, 0.64),
    new THREE.Vector2(0.66, 0.86),
    new THREE.Vector2(0.58, 1.08),
    new THREE.Vector2(0.48, 1.26),
    new THREE.Vector2(0.36, 1.38),
    new THREE.Vector2(0.0, 1.43),
  ];
  const geom = new THREE.LatheGeometry(pts, 48);
  geom.scale(1.0, 1.0, 0.88);
  geom.computeVertexNormals();
  geom.computeTangents();

  applyAmbientOcclusionVertexColors(geom, (x, y, _z, _nx, ny, nz) => {
    let s = 0.99;
    // Deeper underside belly shadow for stronger 3D volume
    if (y < 0.62) {
      s -= (0.62 - y) * 0.78;
    }
    // Sculptural downward-facing curvature shading
    if (ny < 0) {
      s -= -ny * 0.22;
    }
    // Crisp arm-to-torso crease shading along left/right flanks
    const flankDist = Math.abs(x);
    if (flankDist > 0.34 && y > 0.42 && y < 1.2) {
      const sideFactor = Math.min(1, (flankDist - 0.34) / 0.32);
      s -= sideFactor * 0.3;
    }
    // Sculpted neck/chin shadow beneath hood
    if (y > 1.1) {
      s -= Math.min(1, (y - 1.1) / 0.28) * 0.22;
    }
    // Stronger outer silhouette rim shading so roundness reads unmistakably in 3D
    const edge = 1 - Math.abs(nz);
    s -= edge * 0.18;
    return s;
  });

  return geom;
}

/**
 * Builds the rounded plush hood dome for the articulated head group.
 * Smoothly overlaps inside the torso collar and carves a recessed front face pocket.
 */
function createHeadHoodGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.26),
    new THREE.Vector2(0.35, -0.22),
    new THREE.Vector2(0.51, -0.06),
    new THREE.Vector2(0.545, 0.14),
    new THREE.Vector2(0.525, 0.34),
    new THREE.Vector2(0.45, 0.52),
    new THREE.Vector2(0.31, 0.64),
    new THREE.Vector2(0.14, 0.70),
    new THREE.Vector2(0.0, 0.72),
  ];
  const geom = new THREE.LatheGeometry(pts, 52);
  geom.scale(1.0, 1.0, 0.90);

  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (z > 0.14) {
      const nx = x / 0.39;
      const ny = (y - 0.22) / 0.30;
      const d2 = nx * nx + ny * ny;
      if (d2 < 1.15) {
        const factor = Math.cos(Math.min(1, Math.sqrt(d2 / 1.15)) * Math.PI * 0.5);
        const targetZ = Math.min(z, 0.315);
        pos.setZ(i, THREE.MathUtils.lerp(z, targetZ, factor * factor));
      }
    }
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  geom.computeTangents();

  applyAmbientOcclusionVertexColors(geom, (x, y, z, _nx, ny, nz) => {
    let s = 1.0;
    // Deeper collar shadow meeting torso
    if (y < 0.06) {
      s -= Math.min(1, (0.06 - y) / 0.28) * 0.26;
    }
    // Deep recessed pocket shadow behind face
    if (z > 0.22 && Math.hypot(x / 0.4, (y - 0.22) / 0.31) < 1.0) {
      s -= 0.3;
    }
    if (ny < 0) s -= -ny * 0.2;
    // Stronger spherical rim shading for 3D hood volume
    s -= (1 - Math.abs(nz)) * 0.18;
    return s;
  });

  return geom;
}

/**
 * Builds the smooth curved squircle/oval bisque face plate recessed into the hood.
 */
function createFacePlateGeometry(): THREE.BufferGeometry {
  const segsU = 36;
  const segsV = 28;
  const rx = 0.368;
  const ry = 0.278;
  const depth = 0.135;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segsV; iv++) {
    const vNorm = iv / segsV;
    const theta = (vNorm - 0.5) * Math.PI;
    for (let iu = 0; iu <= segsU; iu++) {
      const uNorm = iu / segsU;
      const phi = (uNorm - 0.5) * Math.PI;

      const sx = Math.sin(phi);
      const sy = Math.sin(theta);
      const cx = Math.cos(phi);
      const cy = Math.cos(theta);

      const rawX = sx * (0.74 + 0.26 * cy);
      const rawY = sy * (0.78 + 0.22 * cx);
      const r2 = Math.min(1, rawX * rawX + rawY * rawY);
      const z = Math.pow(Math.max(0, 1 - r2 * 0.88), 0.58) * depth;

      positions.push(rawX * rx, rawY * ry, z);
      uvs.push(uNorm, vNorm);
    }
  }

  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * (segsU + 1) + iu;
      const b = a + 1;
      const c = a + (segsU + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds the thick soft plush hood rim encircling the recessed face plate
 * with subtle inner-lip crevice shading so the face window pops cleanly.
 */
function createHoodRimGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const count = 48;
  const rx = 0.372;
  const ry = 0.282;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.78) * rx;
    const sy = Math.sign(sa) * Math.pow(Math.abs(sa), 0.82) * ry;
    const sz = 0.088 - sx * sx * 0.38 - sy * sy * 0.14;
    pts.push(new THREE.Vector3(sx, sy, sz));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  const geom = new THREE.TubeGeometry(curve, 64, 0.082, 16, true);
  geom.computeVertexNormals();

  applyAmbientOcclusionVertexColors(geom, (x, y, _z, nx, ny) => {
    let s = 0.96;
    // Shade the inner ring facing toward the center of the face slightly deeper
    const inwardDot = -(x * nx + y * ny) / Math.max(0.001, Math.hypot(x, y));
    if (inwardDot > 0) {
      s -= inwardDot * 0.18;
    }
    if (ny < 0) s -= -ny * 0.1;
    return s;
  });

  return geom;
}

/**
 * Builds a plump, softly curved plush arm pivoted at the shoulder (origin 0,0,0)
 * with subtle inner-side AO shading so arms clearly separate from the torso.
 */
function createArmGeometry(side: 'left' | 'right'): THREE.BufferGeometry {
  const sign = side === 'right' ? 1 : -1;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.08),
    new THREE.Vector2(0.145, 0.04),
    new THREE.Vector2(0.165, -0.10),
    new THREE.Vector2(0.16, -0.32),
    new THREE.Vector2(0.145, -0.52),
    new THREE.Vector2(0.125, -0.64),
    new THREE.Vector2(0.085, -0.71),
    new THREE.Vector2(0.0, -0.73),
  ];
  const geom = new THREE.LatheGeometry(pts, 28);

  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, -y / 0.73));
    const bowOut = Math.sin(t * Math.PI) * 0.065 * sign;
    const forward = Math.sin(t * Math.PI * 0.85) * 0.045;
    pos.setXYZ(i, x + bowOut, y, z * 0.92 + forward);
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  geom.computeTangents();

  applyAmbientOcclusionVertexColors(geom, (_x, y, _z, nx, ny, nz) => {
    let s = 0.98;
    // Inner face of arm toward torso gets rich contact shadow
    const facingInward = -nx * sign;
    if (facingInward > 0) {
      s -= facingInward * 0.32;
    }
    // Crease at top shoulder joint & paw tip underside
    if (y > -0.14) {
      s -= Math.min(1, (y + 0.14) / 0.22) * 0.22;
    }
    if (ny < 0) s -= -ny * 0.2;
    // Sculptural rim shade so moving arms stand out cleanly in 3D
    s -= (1 - Math.abs(nz)) * 0.16;
    return s;
  });

  return geom;
}

/**
 * Builds a cute stubby plush leg pivoted at the hip (y=0) down to sole (y=-0.34).
 */
function createLegGeometry(side: 'left' | 'right'): THREE.BufferGeometry {
  const sign = side === 'right' ? 1 : -1;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.08),
    new THREE.Vector2(0.18, 0.04),
    new THREE.Vector2(0.19, -0.08),
    new THREE.Vector2(0.175, -0.22),
    new THREE.Vector2(0.155, -0.30),
    new THREE.Vector2(0.12, -0.335),
    new THREE.Vector2(0.0, -0.34),
  ];
  const geom = new THREE.LatheGeometry(pts, 28);
  geom.scale(1.0, 1.0, 1.06);
  geom.computeVertexNormals();
  geom.computeTangents();

  applyAmbientOcclusionVertexColors(geom, (_x, y, _z, nx, ny, nz) => {
    let s = 0.96;
    // Shadow where leg tucks under belly and between thighs
    if (y > -0.12) s -= Math.min(1, (y + 0.12) / 0.2) * 0.26;
    const facingInward = -nx * sign;
    if (facingInward > 0) s -= facingInward * 0.28;
    if (y < -0.24) s -= Math.min(1, (-0.24 - y) / 0.1) * 0.18;
    if (ny < 0) s -= -ny * 0.18;
    s -= (1 - Math.abs(nz)) * 0.14;
    return s;
  });

  return geom;
}

export function buildPlushDoll(
  textures: DollTextureBundle,
  isSoftwareGl: boolean
): PlushDollRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeom = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // --- PBR Materials with Vertex-AO Sculpted Shading ---
  // 1. Primary plush fur core (warm oatmeal-cream, high normal relief, subtle velvety sheen)
  const furCoreMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0xecdcc4),
      vertexColors: true,
      map: textures.furAlbedo,
      normalMap: textures.furNormal,
      normalScale: new THREE.Vector2(1.65, 1.65),
      roughnessMap: textures.furRoughness,
      roughness: 0.95,
      metalness: 0.0,
      sheen: 0.65,
      sheenRoughness: 0.68,
      sheenColor: new THREE.Color(0xf6e6cd),
      envMapIntensity: 0.32,
    })
  );

  // 2. Concentric translucent outer fur fuzz shells (warm tinted, never pure blown-out white)
  const shellOffsets = [0.013, 0.026, 0.039];
  const shellOpacities = [0.54, 0.34, 0.19];
  const shellColors = [0xdfc9a8, 0xe7d4b8, 0xefe0c9];
  const furShellMats = textures.furShellAlphas.map((alphaMap, idx) =>
    trackMat(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(shellColors[idx]),
        vertexColors: true,
        map: textures.furAlbedo,
        alphaMap,
        transparent: true,
        opacity: shellOpacities[idx],
        roughness: 0.97,
        metalness: 0.0,
        sheen: 0.55,
        sheenRoughness: 0.72,
        sheenColor: new THREE.Color(0xf5e5cc),
        depthWrite: false,
        envMapIntensity: 0.28,
      })
    )
  );

  // 2b. Dense warm-umber BackSide inverted-hull outline material for crisp 3D contour definition
  const outlineMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x523926),
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.82,
    })
  );

  const addFurryMesh = (
    parent: THREE.Object3D,
    geom: THREE.BufferGeometry,
    castShadow = true,
    shellCount = isSoftwareGl ? 2 : 3,
    outlineThickness = 0.025
  ) => {
    const core = new THREE.Mesh(geom, furCoreMat);
    core.castShadow = castShadow && !isSoftwareGl;
    core.receiveShadow = !isSoftwareGl;
    parent.add(core);

    if (outlineThickness > 0) {
      const oGeom = trackGeom(createInflatedShellGeometry(geom, outlineThickness));
      const outlineMesh = new THREE.Mesh(oGeom, outlineMat);
      outlineMesh.renderOrder = 1;
      parent.add(outlineMesh);
    }

    for (let i = 0; i < shellCount; i++) {
      const sGeom = trackGeom(createInflatedShellGeometry(geom, shellOffsets[i]));
      const shell = new THREE.Mesh(sGeom, furShellMats[i]);
      shell.renderOrder = 2 + i;
      parent.add(shell);
    }
    return core;
  };

  // 3. Smooth matte-satin warm peach face plate
  const faceMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0xffffff),
      map: textures.faceAlbedo,
      roughnessMap: textures.faceRoughness,
      roughness: 0.54,
      metalness: 0.0,
      clearcoat: 0.06,
      clearcoatRoughness: 0.5,
      sheen: 0.18,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color(0xf8cfb9),
      envMapIntensity: 0.45,
    })
  );

  // 4. Glossy obsidian bead eyes
  const eyeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0x0b090c),
      roughness: 0.04,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      ior: 1.65,
      envMapIntensity: 1.85,
    })
  );

  const glintMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffffff),
    })
  );

  // 5. Smile dark espresso matte-satin material
  const smileMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x1f1716),
      roughness: 0.38,
      metalness: 0.0,
    })
  );

  // --- Hierarchical Character Assembly (bottom-center grounded at y = 0) ---
  const root = new THREE.Group();
  const bodyBounceGroup = new THREE.Group();
  root.add(bodyBounceGroup);

  const torsoGroup = new THREE.Group();
  bodyBounceGroup.add(torsoGroup);

  // 1. Lower plush belly/torso
  const torsoGeom = trackGeom(createTorsoGeometry());
  addFurryMesh(torsoGroup, torsoGeom, true);

  // 2. Articulated Head & Hood Group
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.24, 0);
  torsoGroup.add(headPivot);

  const headHoodGeom = trackGeom(createHeadHoodGeometry());
  addFurryMesh(headPivot, headHoodGeom, true);

  // Face assembly nestled cleanly into the recessed hood cavity
  const faceContainer = new THREE.Group();
  faceContainer.position.set(0, 0.22, 0.33);
  headPivot.add(faceContainer);

  const hoodRimGeom = trackGeom(createHoodRimGeometry());
  addFurryMesh(faceContainer, hoodRimGeom, false, isSoftwareGl ? 1 : 2);

  const faceGeom = trackGeom(createFacePlateGeometry());
  const faceMesh = new THREE.Mesh(faceGeom, faceMat);
  faceMesh.position.set(0, 0, 0.0);
  faceMesh.receiveShadow = !isSoftwareGl;
  faceContainer.add(faceMesh);

  // Glossy black bead eyes
  const eyeGeom = trackGeom(new THREE.SphereGeometry(0.044, 24, 20));
  const glintBigGeom = trackGeom(new THREE.SphereGeometry(0.012, 12, 10));
  const glintSmallGeom = trackGeom(new THREE.SphereGeometry(0.0055, 10, 8));

  const createEye = (x: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.018, 0.118);

    const bead = new THREE.Mesh(eyeGeom, eyeMat);
    bead.scale.set(1.0, 1.04, 0.86);
    pivot.add(bead);

    const glint1 = new THREE.Mesh(glintBigGeom, glintMat);
    glint1.position.set(-0.014, 0.015, 0.034);
    pivot.add(glint1);

    const glint2 = new THREE.Mesh(glintSmallGeom, glintMat);
    glint2.position.set(0.012, -0.012, 0.035);
    pivot.add(glint2);

    return pivot;
  };

  const leftEyePivot = createEye(-0.148);
  const rightEyePivot = createEye(0.148);
  faceContainer.add(leftEyePivot);
  faceContainer.add(rightEyePivot);

  // Tiny curved happy smile
  const smileCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.054, -0.042, 0.132),
    new THREE.Vector3(0.0, -0.084, 0.137),
    new THREE.Vector3(0.054, -0.042, 0.132)
  );
  const smileGeom = trackGeom(new THREE.TubeGeometry(smileCurve, 24, 0.0105, 10, false));
  const smileMesh = new THREE.Mesh(smileGeom, smileMat);
  faceContainer.add(smileMesh);

  const capGeom = trackGeom(new THREE.SphereGeometry(0.0105, 10, 8));
  const leftCap = new THREE.Mesh(capGeom, smileMat);
  leftCap.position.set(-0.054, -0.042, 0.132);
  const rightCap = new THREE.Mesh(capGeom, smileMat);
  rightCap.position.set(0.054, -0.042, 0.132);
  smileMesh.add(leftCap, rightCap);

  // 3. Articulated Plush Arms with cute inner mitten thumbs
  const createArmAssembly = (side: 'left' | 'right'): THREE.Group => {
    const sign = side === 'right' ? 1 : -1;
    const pivot = new THREE.Group();
    pivot.position.set(sign * 0.50, 1.07, 0.02);

    const armGeom = trackGeom(createArmGeometry(side));
    addFurryMesh(pivot, armGeom, true, isSoftwareGl ? 1 : 2);

    const thumbGeom = trackGeom(new THREE.SphereGeometry(0.062, 16, 14));
    thumbGeom.scale(0.85, 1.25, 0.85);
    applyAmbientOcclusionVertexColors(thumbGeom, (_x, _y, _z, nx) => 0.94 - Math.max(0, -nx * sign) * 0.14);
    const thumbPivot = new THREE.Group();
    thumbPivot.position.set(-sign * 0.055, -0.585, 0.068);
    thumbPivot.rotation.z = sign * 0.42;
    addFurryMesh(thumbPivot, thumbGeom, false, 1);
    pivot.add(thumbPivot);

    pivot.rotation.z = sign * 0.24;
    return pivot;
  };

  const leftArmPivot = createArmAssembly('left');
  const rightArmPivot = createArmAssembly('right');
  torsoGroup.add(leftArmPivot, rightArmPivot);

  // 4. Stubby Plush Legs grounded flush at y = 0
  const leftLegGeom = trackGeom(createLegGeometry('left'));
  const rightLegGeom = trackGeom(createLegGeometry('right'));

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.23, 0.34, 0.01);
  addFurryMesh(leftLegPivot, leftLegGeom, true, isSoftwareGl ? 1 : 2);
  bodyBounceGroup.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.23, 0.34, 0.01);
  addFurryMesh(rightLegPivot, rightLegGeom, true, isSoftwareGl ? 1 : 2);
  bodyBounceGroup.add(rightLegPivot);

  // 5. Soft radial contact shadow grounded beneath feet (y = 0.004)
  const shadowGeom = trackGeom(new THREE.PlaneGeometry(1.58, 1.24));
  shadowGeom.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    })
  );
  const contactShadowMesh = new THREE.Mesh(shadowGeom, shadowMat);
  contactShadowMesh.position.set(0, 0.004, 0.02);
  contactShadowMesh.renderOrder = 0;
  root.add(contactShadowMesh);

  return {
    root,
    bodyBounceGroup,
    torsoGroup,
    headPivot,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    leftEyePivot,
    rightEyePivot,
    smileMesh,
    contactShadowMesh,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
