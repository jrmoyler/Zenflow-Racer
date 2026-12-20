/* Skylark flight team. The spline crosses the grid at green, then banks over
   the outer islands. All geometry and materials belong to the map lifecycle. */
const FESTIVAL_PAINT = {
  cherry:     [0xfff1d5, 0xea275c, 0x302447, 0xffc954, 0x137990, 0x85123e, 0xfff8c8, 0x75faff],
  stormforge: [0xdde4ee, 0xf59216, 0x182842, 0xf6db85, 0x3964c5, 0x6f3242, 0xfff9ef, 0xffb731],
  canopy:     [0xfff8de, 0x009f77, 0x112d43, 0xf9b446, 0x147294, 0x164f5d, 0xfff9bc, 0x58f7fe]
};
let festivalFlight = null;

function festivalAircraft(root, colors, count) {
  const { positions, triangles, palette } = SKYLARK;
  const metal = { xyz: [], rgb: [] }, lamp = { xyz: [], rgb: [] };
  const luminous = palette.indexOf('core');
  for (let i = 0; i < triangles.length; i += 4) {
    const slot = triangles[i], target = slot < luminous ? metal : lamp;
    for (let j = 1; j <= 3; j++) {
      const v = triangles[i+j]*3;
      target.xyz.push(positions[v]/1000, positions[v+1]/1000, positions[v+2]/1000);
      colors[slot].toArray(target.rgb, target.rgb.length);
    }
  }
  return [metal, lamp].map(part => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(part.xyz, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(part.rgb, 3));
    const material = part === lamp ? new THREE.MeshBasicMaterial({ vertexColors:true })
      : new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.37, metalness:.24 });
    if (part === metal) geometry.computeVertexNormals();
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.name = part === lamp ? 'Skylark plasma liners' : 'Skylark formation';
    mesh.frustumCulled = false;
    root.add(mesh);
    return mesh;
  });
}

// Equidistant precomputed frames let the contrails sample each engine's
// actual curved path at any frame rate, including the closed spline seam.
function festivalRoute() {
  const cherry = activeMap.id === 'cherry';
  const path = new THREE.CatmullRomCurve3([
    ...(cherry ? [[18,27,100],[96,37,72]] : [[84,26,40],[145,39,-6]]),
    [204,75,-63], [306,130,-31], [477,126,-116], [380,133,-349],
    [200,123,-254], [62,118,-151], [-95,140,-310], [-263,133,-121],
    [-170,111,82], cherry ? [-60,43,83] : [-25,50,73]
  ].map(p => new THREE.Vector3(...p)), true);
  path.arcLengthDivisions = 1024;
  const frames = [], n = 512, up = new THREE.Vector3(0,1,0);
  const attitude = new THREE.Matrix4(), bank = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const u = i/n, point = path.getPointAt(u);
    const ahead = path.getPointAt((u+.003)%1);
    const turn = path.getTangentAt((u+.99)%1).cross(path.getTangentAt((u+.01)%1)).y;
    attitude.lookAt(point, ahead, up).multiply(bank.makeRotationZ(turn*.86));
    frames.push({ point, rotation:new THREE.Quaternion().setFromRotationMatrix(attitude) });
  }
  const position = new THREE.Vector3(), offset = new THREE.Vector3();
  const q = new THREE.Quaternion(), scale = new THREE.Vector3();
  const metre = n/path.getLength();
  return function pose(matrix, distance, wing) {
    const f = THREE.MathUtils.euclideanModulo((distance-(wing ? 19 : 0))*metre, n);
    const k = Math.floor(f), a = frames[k], b = frames[(k+1)%n];
    q.copy(a.rotation).slerp(b.rotation, f-k);
    // Stagger the crossing formation vertically for the sideways view at the Cherry grid.
    const altitude = cherry ? wing*5+12 : 1;
    offset.set(wing*19, wing ? altitude : 0, 0).applyQuaternion(q);
    position.lerpVectors(a.point, b.point, f-k).add(offset);
    matrix.compose(position, q, scale.setScalar(wing ? .83 : 1));
  };
}

function festivalVapour(root, colors, count, segments) {
  const rgba = [], indices = [], sides = 6;
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const pigment = colors[[1,0,7][i]];
    for (let j = 0; j <= segments; j++) {
      const t = j/segments;
      c.copy(colors[7]).lerp(pigment, Math.min(t*6,1));
      for (let engine = 0; engine < 2; engine++) {
        const start = rgba.length/4;
        for (let k = 0; k < sides; k++) {
          rgba.push(c.r,c.g,c.b, .86*(1-t)**2);
          if (j === segments) continue;
          const a = start+k, b = start+(k+1)%sides, stride = sides*2;
          indices.push(a,b,a+stride, b,b+stride,a+stride);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry(), m = new THREE.MeshBasicMaterial({
    vertexColors:true, side:THREE.DoubleSide, transparent:true, depthWrite:false
  });
  const vertices = new THREE.BufferAttribute(new Float32Array(rgba.length/4*3),3);
  vertices.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position',vertices);
  g.setAttribute('color',new THREE.Float32BufferAttribute(rgba,4));
  g.setIndex(indices);
  const mesh = new THREE.Mesh(g,m);
  mesh.name = 'Skylark twin vapour trails';
  mesh.frustumCulled = false;
  root.add(mesh);
  const p = new THREE.Vector3();
  const ring = Array.from({length:sides}, (_,k) => {
    const angle = k*Math.PI*2/sides;
    return new THREE.Vector2(Math.cos(angle), Math.sin(angle));
  });
  return function section(i, j, transform, time) {
    const t = j/segments;
    const radius = (.37 + t*1.24) * (1 + t*.13*Math.sin(time*4 - t*17 + i));
    let v = (i*(segments+1)+j)*sides*2;
    for (let engine = -1; engine <= 1; engine += 2) {
      for (let k = 0; k < sides; k++) {
        p.set(engine*1.98 + radius*ring[k].x, .05 + radius*ring[k].y, 4.7)
          .applyMatrix4(transform);
        vertices.setXYZ(v++,p.x,p.y+t*t*1.3,p.z);
      }
    }
    if (j === segments && i === count-1) vertices.needsUpdate = true;
  };
}

function buildFestival() {
  festivalFlight = null;
  if (typeof FALLBACK_GRAPHICS !== 'undefined' && FALLBACK_GRAPHICS) return;
  const root = new THREE.Group();
  root.name = 'Skylark flight team';
  world.add(root);
  const colors = FESTIVAL_PAINT[activeMap.id].map(hex => new THREE.Color(hex).convertSRGBToLinear());
  const lean = MOBILEFX || LOWFX, wings = lean ? [0] : [0,-1,1], segments = lean ? 10 : 18;
  const meshes = festivalAircraft(root, colors, wings.length);
  const vapour = festivalVapour(root, colors, wings.length, segments);
  const pose = festivalRoute(), matrix = new THREE.Matrix4();
  const reduce = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  let time = 0;
  festivalFlight = dt => {
    root.visible = !reduce?.matches && globalThis.AAA?.state.quality !== 'performance';
    if (!root.visible) return;
    if (typeof game !== 'undefined' && game.state === 'countdown') time = -game.countdown;
    else if (typeof game !== 'undefined' && game.state === 'race') time = game.raceTime;
    else time += dt;
    for (let i = 0; i < wings.length; i++) {
      for (let j = 0; j <= segments; j++) {
        pose(matrix, time*58 - j*56/segments, wings[i]);
        if (!j) for (const mesh of meshes) mesh.setMatrixAt(i,matrix);
        vapour(i,j,matrix,time);
      }
    }
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    meshes[1].material.color.setScalar(1.65 + Math.sin(time*5)*.16);
  };
  festivalFlight(0);
}

function updateFestival(dt) {
  if (festivalFlight && Number.isFinite(dt) && dt > 0) festivalFlight(Math.min(.1,dt));
}
