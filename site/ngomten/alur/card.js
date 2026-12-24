// Boards and prints: the two things everything on the desk is made of.
import { BufferAttribute, BufferGeometry, Mesh } from "three";

const TURN = 8; // segments per rounded corner
const RING = 4 * (TURN + 1);
const BEVEL = 0.014;
const RAD = Math.PI / 180;

const corners = [];
for (let c = 0; c < 4; c++) {
  const sx = c === 0 || c === 3 ? 1 : -1;
  const sy = c < 2 ? 1 : -1;
  for (let s = 0; s <= TURN; s++) {
    const a = (c * 90 + (s / TURN) * 90) * RAD;
    corners.push([sx, sy, Math.cos(a), Math.sin(a)]);
  }
}

// Rings of vertices, each RING long: face, bevel top, bevel foot, side top, side foot, back.
const FACE = 0, BEVEL_TOP = 1, BEVEL_FOOT = 2, SIDE_TOP = 3, SIDE_FOOT = 4, BACK = 5;
const COUNT = 6 * RING + 2;
const FACE_CENTRE = 6 * RING, BACK_CENTRE = FACE_CENTRE + 1;

const index = [];
for (let i = 0; i < RING; i++) index.push(FACE_CENTRE, i, (i + 1) % RING);
const faceCount = index.length;
const band = (top, foot) => {
  for (let i = 0; i < RING; i++) {
    const j = (i + 1) % RING;
    index.push(top * RING + i, foot * RING + i, foot * RING + j, top * RING + i, foot * RING + j, top * RING + j);
  }
};
band(BEVEL_TOP, BEVEL_FOOT);
band(SIDE_TOP, SIDE_FOOT);
for (let i = 0; i < RING; i++) index.push(BACK_CENTRE, BACK * RING + ((i + 1) % RING), BACK * RING + i);
const INDEX = new BufferAttribute(new Uint16Array(index), 1);

/**
 * A board with rounded corners. Its back lies at z = 0, its face at z = depth, so `position.z` is
 * the height it lies at. `setSize` moves the vertices it has: a card can change shape on its way.
 */
export class Card extends Mesh {
  constructor(w, h, { r = 0.14, depth = 0.05, face, edge }) {
    const geometry = new BufferGeometry();
    const normal = new Float32Array(COUNT * 3);
    const n = (at, x, y, z) => normal.set([x, y, z], at * 3);
    corners.forEach(([, , dx, dy], i) => {
      n(FACE * RING + i, 0, 0, 1);
      for (const ring of [BEVEL_TOP, BEVEL_FOOT]) n(ring * RING + i, dx * 0.707, dy * 0.707, 0.707);
      for (const ring of [SIDE_TOP, SIDE_FOOT]) n(ring * RING + i, dx, dy, 0);
      n(BACK * RING + i, 0, 0, -1);
    });
    n(FACE_CENTRE, 0, 0, 1);
    n(BACK_CENTRE, 0, 0, -1);
    geometry.setIndex(INDEX);
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(COUNT * 3), 3));
    geometry.setAttribute("normal", new BufferAttribute(normal, 3));
    geometry.setAttribute("uv", new BufferAttribute(new Float32Array(COUNT * 2), 2));
    geometry.addGroup(0, faceCount, 0);
    geometry.addGroup(faceCount, index.length - faceCount, 1);
    super(geometry, [face, edge]);
    this.depth = depth;
    this.castShadow = this.receiveShadow = true;
    this.frustumCulled = false;
    this.setSize(w, h, r);
  }

  setSize(w, h, r = this.r) {
    if (w === this.w && h === this.h && r === this.r) return this;
    Object.assign(this, { w, h, r });
    const { position, uv } = this.geometry.attributes;
    const d = this.depth;
    const lip = Math.min(BEVEL, d / 3);
    corners.forEach(([sx, sy, dx, dy], i) => {
      const cx = sx * (w / 2 - r), cy = sy * (h / 2 - r);
      const x = cx + dx * r, y = cy + dy * r;
      const ix = cx + dx * (r - lip), iy = cy + dy * (r - lip);
      position.setXYZ(FACE * RING + i, ix, iy, d);
      position.setXYZ(BEVEL_TOP * RING + i, ix, iy, d);
      position.setXYZ(BEVEL_FOOT * RING + i, x, y, d - lip);
      position.setXYZ(SIDE_TOP * RING + i, x, y, d - lip);
      position.setXYZ(SIDE_FOOT * RING + i, x, y, 0);
      position.setXYZ(BACK * RING + i, x, y, 0);
      uv.setXY(FACE * RING + i, ix / w + 0.5, iy / h + 0.5);
    });
    position.setXYZ(FACE_CENTRE, 0, 0, d);
    position.setXYZ(BACK_CENTRE, 0, 0, 0);
    uv.setXY(FACE_CENTRE, 0.5, 0.5);
    position.needsUpdate = uv.needsUpdate = true;
    return this;
  }
}

/**
 * A flat print (text, a marker stroke) that can be uncovered from left to right. `box` is the part
 * of the material's texture it shows: [left, bottom, right, top], 0 to 1. It takes no part in the
 * shadows: with variance shadow maps whatever receives a shadow also casts one.
 */
export class Print extends Mesh {
  constructor(w, h, material, box = [0, 0, 1, 1]) {
    const geometry = new BufferGeometry();
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(12), 3));
    geometry.setAttribute("normal", new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
    geometry.setAttribute("uv", new BufferAttribute(new Float32Array(8), 2));
    super(geometry, material);
    this.frustumCulled = false;
    this.box = box;
    this.w = w;
    this.h = h;
    this.shown = -1;
    this.reveal(1);
  }

  reveal(p) {
    this.visible = p > 0.002;
    if (p === this.shown) return this;
    this.shown = p;
    const { position, uv } = this.geometry.attributes;
    const [l, b, r, t] = this.box;
    const x0 = -this.w / 2, x1 = x0 + this.w * p, y = this.h / 2, u = l + (r - l) * p;
    position.setXYZ(0, x0, -y, 0).setXYZ(1, x1, -y, 0).setXYZ(2, x1, y, 0).setXYZ(3, x0, y, 0);
    uv.setXY(0, l, b).setXY(1, u, b).setXY(2, u, t).setXY(3, l, t);
    position.needsUpdate = uv.needsUpdate = true;
    return this;
  }

  /** Shows another part of the texture at another size (a new language has other line lengths). */
  setBox(w, h, box) {
    this.w = w;
    this.h = h;
    this.box = box;
    const p = this.shown;
    this.shown = -1;
    return this.reveal(p);
  }
}
