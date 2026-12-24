// The create-to-publish film of the public site: one piece of content on a desk, from raw material
// to three platforms. `createFlow` builds it, `draw(t)` shows any second of it.
import {
  AmbientLight, Color, DirectionalLight, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh,
  MeshLambertMaterial, MultiplyBlending, Object3D, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, ShadowMaterial,
  Shape, Vector3, VSMShadowMap, WebGLRenderer,
} from "three";
import { artMaterial } from "./art.js";
import { Card, Print } from "./card.js";
import { clamp01, DURATION, fall, hold, keys, lerp, linear, move, out, ramp, STEPS, stepAt, swing } from "./motion.js";
import { captionLines, drawings, FONTS, LINK, lineWidth, markBox, palette, pill, Sheet, WORDS } from "./prints.js";

export { DURATION, STEPS, stepAt };

const DEG = Math.PI / 180;
const REEL = { w: 2.4, h: 4.267 };
const COVER = { w: 2.6, h: 3.25 };
const QUOTE = { w: 2.8, h: 2.8 };
const PAGE = { w: 3.4, h: 4.04 };
const PLATFORMS = ["facebook", "instagram", "tiktok"];

// ── Poses ────────────────────────────────────────────────────────────────────────────────────
// Things lie flat on the desk, so a pose is [x, y, height, turn in degrees, scale].

/** `q` as it lies on something posed at `p`. */
function on(p, q) {
  const c = Math.cos(p[3] * DEG), s = Math.sin(p[3] * DEG);
  return [p[0] + p[4] * (q[0] * c - q[1] * s), p[1] + p[4] * (q[0] * s + q[1] * c), p[2] + p[4] * q[2], p[3] + q[3], p[4] * q[4]];
}
/** From one pose to another, over an arc `lift` high. */
function between(a, b, p, lift = 0) {
  const r = a.map((v, i) => lerp(v, b[i], p));
  r[2] += lift * Math.sin(Math.PI * clamp01(p));
  return r;
}
function put(object, p) {
  object.position.set(p[0], p[1], p[2]);
  object.rotation.set(0, 0, p[3] * DEG);
  object.scale.setScalar(Math.max(p[4], 0.0001));
  object.visible = p[4] > 0.004;
}

// ── The scene ────────────────────────────────────────────────────────────────────────────────

/** Loads the logo with a size of its own: Firefox draws nothing from an SVG that has only a viewBox. */
async function loadLogo(url) {
  const svg = await (await fetch(url)).text();
  const [, , w, h] = svg.match(/viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/).slice(1).map(Number);
  const image = new Image(w * 2, h * 2);
  image.src = `data:image/svg+xml;utf8,${encodeURIComponent(svg.replace("<svg ", `<svg width="${w * 2}" height="${h * 2}" `))}`;
  await image.decode();
  return image;
}

export async function createFlow(canvas, { lang = "id", dark = false, brand = "assets/brand/" } = {}) {
  const [logoOnDark, logoOnLight] = await Promise.all([
    loadLogo(`${brand}ngomten-logo-dark.svg`).catch(() => null),
    loadLogo(`${brand}ngomten-logo.svg`).catch(() => null),
    ...FONTS.map((f) => document.fonts.load(f).catch(() => null)),
  ]);

  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = VSMShadowMap;
  const scene = new Scene();
  const camera = new PerspectiveCamera(26, 1, 1, 80);

  // Light from the upper left, tuned so a card that lies flat shows exactly its own colour.
  const sun = new DirectionalLight(0xffffff, (Math.PI * 0.4) / 0.814);
  sun.position.set(-6, 8, 14);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { near: 7, far: 25 });
  sun.shadow.blurSamples = 16;
  sun.shadow.bias = -0.0024;
  scene.add(sun, sun.target, new AmbientLight(0xffffff, Math.PI * 0.6));
  const desk = new Mesh(new PlaneGeometry(70, 50), new ShadowMaterial({ opacity: 0.2 }));
  desk.receiveShadow = true;
  desk.renderOrder = -1;
  const mat = new Mesh(desk.geometry, dotGrid());
  mat.position.z = -0.002;
  mat.renderOrder = -2;
  scene.add(desk, mat);

  // ── Materials and prints ──
  let look = null;
  const sheets = [];
  const tints = []; // [material, (palette) => colour]
  const sheet = (drawing, density) => { const s = new Sheet(...drawing, density); sheets.push(s); return s; };
  const plain = (tone, extra) => { const m = new MeshLambertMaterial(extra); tints.push([m, tone]); return m; };
  const printed = (s, extra) => new MeshLambertMaterial({ map: s.texture, ...extra });
  const clear = (s, extra) => printed(s, { transparent: true, depthWrite: false, ...extra });
  const edges = {
    paper: plain(() => "#F3EBDD"), ink: plain((C) => (C.front === "#1A1A1A" ? "#2E2A25" : "#E6DAC2")), black: plain(() => "#2E2A25"),
    yellow: plain(() => "#EDB02A"), orange: plain(() => "#E9682F"), green: plain(() => "#17653A"),
  };
  const add = (...objects) => { scene.add(...objects); return objects[0]; };
  const card = (w, h, face, edge = edges.paper, r = 0.14, depth = 0.05) => add(new Card(w, h, { r, depth, face, edge }));
  const print = (w, h, material, box) => add(new Print(w, h, material, box));
  const shadowless = (object) => { object.castShadow = object.receiveShadow = false; return object; };

  // Raw material
  const videoArt = artMaterial(reelColours(false));
  const media = card(REEL.w, REEL.h, videoArt, edges.ink, 0.2, 0.07);
  const groove = print(1.96, 0.045, plain(() => "#8F857A"));
  const played = print(1.96, 0.045, plain((C) => C.yellow));
  const play = card(0.64, 0.64, printed(sheet(drawings.play)), edges.orange, 0.32, 0.05);
  const photo = card(2, 2.3, printed(sheet(drawings.photo)), edges.paper, 0.07);
  const photoArt = card(1.72, 1.74, artMaterial(PHOTO, [-0.05, -0.36, 0.7]), edges.paper, 0.03, 0.006);
  photoArt.material[0].art.uSize.value.set(1.72, 1.74);
  const note = card(1.9, 1.9, printed(sheet(drawings.note)), edges.yellow, 0.05, 0.03);
  const feed = card(2.4, 1.56, printed(sheet(drawings.feed)), edges.paper, 0.13);
  const bar = card(LINK.w / 100, LINK.h / 100, printed(sheet(drawings.bar)), edges.paper, LINK.h / 200, 0.09);
  const go = card(1.04, 0.58, printed(sheet(drawings.go)), edges.black, 0.29, 0.06);
  const address = clear(sheet(drawings.address));
  const paste = print(LINK.text[1] / 100, 0.36, address, [0, 0.5, 1, 1]);
  const typed = print(LINK.text[1] / 100, 0.36, address, [0, 0, 1, 0.5]);
  const caret = shadowless(card(0.035, 0.27, plain((C) => C.orange), edges.orange, 0.017, 0.012));

  // Caption
  const page = card(PAGE.w, PAGE.h, printed(sheet(drawings.sheet)), edges.paper, 0.16);
  const textSheet = sheet(drawings.text, 2.2);
  const text = clear(textSheet);
  const lines = captionLines(WORDS.id).map(() => print(1, 1, text));
  const marker = plain((C) => C.yellow, { transparent: true, depthWrite: false, blending: MultiplyBlending, premultipliedAlpha: true });
  const marks = [0, 1].map(() => print(1, 0.26, marker));
  const factPrint = printed(sheet(drawings.fact));
  const tickPrint = printed(sheet(drawings.tick));
  const facts = [0, 1].map(() => ({ tag: card(1.5, 0.34, factPrint, edges.yellow, 0.17, 0.045), coin: card(0.36, 0.36, tickPrint, edges.yellow, 0.18, 0.045) }));

  // Design
  const title = card(2.12, 1.04, printed(sheet(drawings.title, 2.6)), edges.paper, 0.13);
  const plate = card(1.34, 0.4, plain((C) => C.front), edges.ink, 0.11, 0.03);
  const logo = print(1.06, 0.25, clear(sheet(drawings.logo, 3.4)));
  const ring = print(2.36, 1.28, clear(sheet(drawings.ring)));
  const guide = shadowless(card(0.022, 4.7, plain((C) => C.orange), edges.orange, 0.011, 0.01));
  const paneSheet = sheet(drawings.pane);
  const panes = [0, 1].map(() => print(REEL.w, REEL.h, clear(paneSheet)));
  const tags = ["title", "logo", "video"].map((name) =>
    shadowless(card(1.36, 0.36, printed(sheet(pill(136, 36, (C) => [C.front, C.frontText], ({ T }) => ({ text: T.layers[name] })))), edges.ink, 0.18, 0.03)));
  const board = card(5, 2.08, printed(sheet(drawings.board)), edges.paper, 0.14, 0.06);
  const clips = {
    title: card(3.8, 0.27, plain((C) => C.ink), edges.black, 0.07, 0.11),
    logo: card(3.8, 0.27, plain(() => "#DCCFB8"), edges.paper, 0.07, 0.11),
    video: card(2.36, 0.27, plain((C) => C.orange), edges.orange, 0.07, 0.11),
    cut: card(1.44, 0.27, plain((C) => C.orange), edges.orange, 0.07, 0.11),
    music: card(3.8, 0.27, plain((C) => C.yellow), edges.yellow, 0.07, 0.11),
  };
  const wave = print(3.8, 0.26, clear(sheet(drawings.wave)));
  const needle = card(0.04, 1.74, plain((C) => C.rust), edges.orange, 0.02, 0.17);
  const hand = add(pointer(plain((C) => C.front), plain((C) => (C.front === C.ink ? "#FFFFFF" : C.ink))));

  // Render
  const scan = card(2.86, 0.075, plain((C) => C.orange), edges.orange, 0.037, 0.05);
  const glow = print(REEL.w, 1.1, clear(sheet([8, 64, (ctx, w, h, { C }) => {
    const g = ctx.createLinearGradient(0, h, 0, 0);
    g.addColorStop(0, `${C.orange}B0`);
    g.addColorStop(1, `${C.orange}00`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }])));
  let percent = 0;
  const meterSheet = sheet(pill(168, 52, (C) => [C.front, C.frontText], ({ T }) => ({ text: `${T.render} ${percent}%` })));
  const readySheet = sheet(pill(204, 52, (C) => [C.green, "#FFFFFF"], ({ T }) => ({ icon: "check", text: T.ready })));
  const meter = coin(1.68, printed(meterSheet), edges.ink, 2.04, printed(readySheet), edges.green);

  // The other two designs
  const coverArt = artMaterial(COVER_COLOURS, [0.42, 0.3, 0.86]);
  const cover = card(COVER.w, COVER.h, coverArt, edges.orange, 0.2, 0.07);
  const coverText = print(COVER.w, COVER.h, clear(sheet(drawings.cover)));
  const quote = card(QUOTE.w, QUOTE.h, printed(sheet(drawings.quote)), edges.yellow, 0.2, 0.07);

  // Out in the world
  const phones = PLATFORMS.map((name) => ({
    name,
    body: card(2.56, 5.16, plain((C) => C.phone), edges.black, 0.36, 0.16),
    screen: card(2.32, 4.92, printed(sheet(drawings[name])), edges.black, 0.27, 0.012),
    chip: coin(1.5, printed(sheet(pill(150, 50, (C) => [C.paper, C.ink], ({ T }) => ({ icon: name, text: T.at })))), edges.paper,
      1.5, printed(sheet(pill(150, 50, (C) => [C.green, "#FFFFFF"], ({ T }) => ({ icon: name, text: T.live })))), edges.green),
  }));
  const over = print(2.32, 4.12, clear(sheet(drawings.tiktokOver)));
  const hearts = heartRain();

  /** Two pills back to back; turning it over shows the second. */
  function coin(w1, face1, edge1, w2, face2, edge2) {
    const group = new Group();
    const front = new Card(w1, w1 === w2 ? 0.5 : 0.52, { r: 0.25, depth: 0.03, face: face1, edge: edge1 });
    const back = new Card(w2, w1 === w2 ? 0.5 : 0.52, { r: 0.25, depth: 0.03, face: face2, edge: edge2 });
    back.rotation.x = Math.PI;
    group.add(front, back);
    scene.add(group);
    return { group, front, back };
  }
  function flip(c, p, turned) {
    put(c.group, p);
    c.group.rotation.order = "ZXY";
    c.group.rotation.x = turned * Math.PI;
    c.front.visible = turned < 0.5;
    c.back.visible = turned >= 0.5;
  }

  function heartRain() {
    const shape = new Shape();
    shape.moveTo(0, -0.12);
    shape.bezierCurveTo(-0.2, 0.02, -0.17, 0.16, -0.075, 0.16);
    shape.bezierCurveTo(-0.03, 0.16, 0, 0.13, 0, 0.1);
    shape.bezierCurveTo(0, 0.13, 0.03, 0.16, 0.075, 0.16);
    shape.bezierCurveTo(0.17, 0.16, 0.2, 0.02, 0, -0.12);
    const geometry = new ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1, curveSegments: 7 });
    const mesh = new InstancedMesh(geometry, new MeshLambertMaterial(), 18);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    for (let i = 0; i < mesh.count; i++) mesh.setColorAt(i, new Color(["#FF7A45", "#FFC53D", "#FF7A45"][i % 3]));
    scene.add(mesh);
    return mesh;
  }

  // ── The film ─────────────────────────────────────────────────────────────────────────────
  let k = 1; // 0 on a phone held upright, 1 on a wide screen
  let film = null;
  const pick = (tall, wide) => (Array.isArray(tall) ? tall.map((v, i) => lerp(v, wide[i], k)) : lerp(tall, wide, k));

  function direct() {
    const aspect = camera.aspect;
    k = clamp01((aspect - 1) / 0.75);
    // [x, y, height in view, tilt, swing]: at least `need` wide and high whatever the shape of the canvas.
    const shot = (x, y, need, tilt, swingAngle = 0) => [x, y, Math.max(need[1], need[0] / aspect), tilt, swingAngle];
    const shots = {
      buat: shot(0, pick(0, -0.05), pick([5.2, 6.1], [10.4, 5.5]), 18),
      caption: shot(pick(0, -0.1), pick(0.2, -0.02), pick([4.5, 5.5], [9.6, 4.95]), 9),
      desain: shot(pick(0.45, 0.4), pick(0.35, 0.12), pick([6.3, 7.6], [11, 6.5]), 42, -28),
      render: shot(0, pick(-0.12, -0.16), pick([4.6, 6], [8.6, 5.7]), 6),
      // On a wide screen the phones rise from the lower edge, cut off by it, so the posts are large.
      tayang: shot(0, pick(0.28, 0.98), pick([5.7, 6.3], [10.2, 5.5]), 12),
    };
    // Just out of view on either side, however wide the screen is.
    const beyond = (step, more = 3) => (shots[step][2] * aspect) / 2 + more;
    const side = beyond("buat");
    const away = { video: [-side, 4, 1.5, 50, 1], photo: [side, 5, 1.5, -60, 1], feed: [-side, -5, 1.5, -50, 1], note: [side, -5, 1.5, 60, 1], bar: [0, -7, 1, 0, 1] };
    const rest = {
      video: pick([-1.02, 1.55, 0, 6, 0.9], [-3.05, 1.12, 0, 7, 1.16]),
      photo: pick([1.42, 1.5, 0, -8, 0.88], [2.95, 1.05, 0, -8, 1.1]),
      feed: pick([-1.12, -1.55, 0, -5, 1.0], [-2.5, -1.5, 0, -5, 1.18]),
      note: pick([1.36, -1.62, 0, 7, 0.98], [2.72, -1.6, 0, 7, 1.08]),
      bar: pick([0, 0.02, 0.08, 0, 0.98], [0, 0, 0.08, 0, 1.2]),
    };
    const off = beyond("desain", 4) * 1.2;
    film = {
      rest, away, off, edge: beyond("render"),
      camera: keys([
        [0, shots.buat], [4.5, shots.buat], [5.7, shots.caption], [9.7, shots.caption], [11, shots.desain], [13.9, shots.desain],
        [15.1, shots.render], [18.9, shots.render], [20.1, shots.tayang], [DURATION, shots.tayang],
      ]),
      reel: keys([
        [4.7, [0, 0, 0, 0, 1]],
        [5.7, pick([-1.02, 1.0, 0, 5, 0.8], [-2.35, 0.02, 0, 3, 1.04]), move],
        [9.8, pick([-1.02, 1.0, 0, 5, 0.8], [-2.35, 0.02, 0, 3, 1.04])],
        [10.9, pick([-0.15, 1.05, 0, 0, 0.9], [-2.75, 0.5, 0, 0, 1])],
        [14.1, pick([-0.15, 1.05, 0, 0, 0.9], [-2.75, 0.5, 0, 0, 1])],
        [15.1, pick([0, 0.12, 0, 0, 1], [0, 0.12, 0, 0, 1])],
        [16.95, pick([0, 0.12, 0, 0, 1], [0, 0.12, 0, 0, 1])],
        [18, pick([0.74, 0.12, 0.24, -6, 0.9], [1.75, 0.1, 0.24, -6, 1.04]), swing],
      ]),
      cover: keys([[16.95, [0, 0.12, 0, 0, 0.84]], [18.05, pick([-0.42, 0.34, 0.12, 5, 0.9], [-0.65, 0.16, 0.12, 4, 1.04]), swing]]),
      quote: keys([[16.95, [0, 0.12, 0, 0, 0.8]], [18.1, pick([-0.92, 0.86, 0, 14, 0.9], [-2.75, 0.3, 0, 13, 1.04]), swing]]),
      page: keys([
        [4.9, [beyond("caption", 3.5), -2, 1.2, -32, 1.08]], [5.9, pick([0.48, -0.42, 0.1, -1.4, 1], [1.72, -0.02, 0, -1.6, 1.1]), out],
        [10.1, pick([0.48, -0.42, 0.1, -1.4, 1], [1.72, -0.02, 0, -1.6, 1.1])], [11, [off, -3, 0.6, -24, 1.05], fall],
      ]),
      board: keys([
        [10.3, pick([0.6, -9, 0, 0, 0.9], [off, -5, 0, 0, 1])], [11.2, pick([-0.15, -2.1, 0, 0, 0.8], [2.85, -1.25, 0, 0, 1.1]), out],
        [14, pick([-0.15, -2.1, 0, 0, 0.8], [2.85, -1.25, 0, 0, 1.1])], [14.8, pick([0.6, -10, 0, 0, 0.9], [off, -8, 0, 0, 1]), fall],
      ]),
      phones: PLATFORMS.map((_, i) => {
        const stand = pick([[-1.72, 0.12, 0, 5, 0.74], [0, -0.22, 0.24, 0, 0.84], [1.72, 0.12, 0, -5, 0.74]][i], [[-3.3, -0.1, 0, 4, 1], [0, 0, 0, 0, 1], [3.3, -0.1, 0, -4, 1]][i]);
        const under = [stand[0] * 1.15, -9.5, stand[2], stand[3] * 3, stand[4]];
        const late = [0.12, 0, 0.24][i];
        return keys([[18.9 + late, under], [20 + late, stand, out], [23.75 + late * 0.6, stand], [24.45 + late * 0.6, under, fall]]);
      }),
    };
  }

  const aim = new Vector3(), across = new Vector3();
  const mover = new Object3D(), matrix = new Matrix4();
  let sway = [0, 0];

  function shoot(t) {
    const [x, y, high, tilt, angle] = film.camera(t);
    const a = (tilt + sway[1]) * DEG, b = (angle + sway[0]) * DEG;
    const far = high / (2 * Math.tan((camera.fov / 2) * DEG));
    camera.position.set(x + far * Math.sin(a) * Math.sin(b), y - far * Math.sin(a) * Math.cos(b), far * Math.cos(a));
    camera.up.set(-Math.sin(b), Math.cos(b), 0);
    camera.lookAt(aim.set(x, y, 0));
    camera.updateMatrixWorld();
  }

  function stage(t) {
    const { rest, away } = film;
    const dealt = (name, at) => between(away[name], rest[name], ramp(t, at, at + 0.95, out));

    // 1 · Buat: material is dealt onto the desk, the link is pasted, everything gathers into one reel
    const morph = ramp(t, 3.35, 4.45);
    const slip = between(dealt("video", 0.1), [0, 0, 0, 0, 1], morph, 1.1);
    const reel = t < 4.6 ? slip : film.reel(t);
    media.setSize(lerp(3, REEL.w, morph), lerp(1.7, REEL.h, morph), lerp(0.12, 0.2, morph));
    videoArt.art.uSize.value.set(media.w, media.h);
    videoArt.art.uView.value.set(lerp(-0.2, 0, morph), lerp(-0.42, -0.02, morph), lerp(0.62, 1, morph));

    const tuck = (name, at, order) => {
      const p = ramp(t, 3.3 + order * 0.07, 4.25 + order * 0.07);
      const pose = between(dealt(name, at), [0, 0, 0, 0, 0.32], p, 0.35);
      if (p >= 1) pose[4] = 0;
      return pose;
    };
    put(play, on(slip, [0, 0, 0.07, 0, 1 - ramp(t, 3.3, 3.7)]));
    const picture = tuck("photo", 0.32, 1);
    put(photo, picture);
    put(photoArt, on(picture, [0, 0.14, 0.05, 0, 1]));
    put(feed, tuck("feed", 0.54, 2));
    put(note, tuck("note", 0.76, 3));
    const pasted = tuck("bar", 0.95, 0);
    put(bar, pasted);
    const pressed = hold(t, 2.72, 3.0, 0.1, 0.14);
    put(go, on(pasted, [LINK.w / 200 - 0.66, 0, 0.09 - pressed * 0.05, 0, 1 - pressed * 0.04]));
    const typing = ramp(t, 1.85, 2.5, linear);
    const field = on(pasted, [LINK.text[0] / 100 - LINK.w / 200 + LINK.text[1] / 200, 0, 0.096, 0, 1]);
    put(paste, field);
    paste.reveal(typing > 0 ? 0 : 1);
    put(typed, field);
    typed.reveal(Math.ceil(typing * 27) / 27);

    // 2 · Caption: written line by line, then the facts are marked and get their source
    const paper = film.page(t);
    put(page, paper);
    const { C } = look;
    let head = null;
    look.lines.forEach((line, i) => {
      const p = ramp(t, line.from, line.to, linear);
      put(lines[i], on(paper, [-1.7 + 0.24 + line.width / 200, PAGE.h / 2 - (line.y - line.size * 0.32) / 100, 0.054, 0, 1]));
      lines[i].reveal(p);
      if (p > 0 && p < 1) head = [-1.7 + 0.27 + (line.width / 100) * p, PAGE.h / 2 - (line.y - line.size * 0.32) / 100];
    });
    look.marks.forEach((mark, i) => {
      put(marks[i], on(paper, [-1.7 + (mark.x + mark.w / 2) / 100, PAGE.h / 2 - (mark.y - 5.6) / 100, 0.052, 0, 1]));
      marks[i].reveal(ramp(t, 7.95 + i * 0.4, 8.3 + i * 0.4, move));
      const land = ramp(t, 8.2 + i * 0.4, 8.65 + i * 0.4, out);
      const roomy = k > 0.4;
      const seat = on(paper, [roomy ? 1.74 : 1.5, PAGE.h / 2 - (mark.y + (roomy ? [-22, 21][i] : -6)) / 100, 0.056, [-3, 2.5][i], roomy ? 1 : 0.74]);
      const nowhere = [0, 0, 0, 0, 0];
      const landing = land > 0 ? between(on(paper, [film.edge, PAGE.h / 2 - mark.y / 100, 1.2, -30, 1]), seat, land) : nowhere;
      put(facts[i].tag, roomy ? landing : nowhere);
      put(facts[i].coin, roomy ? nowhere : landing);
    });
    // One caret for both fields: the pasted link and the caption.
    const blink = Math.floor(t * 2.4) % 2 === 0;
    if (t > 1.2 && t < 3.2) put(caret, on(field, [-LINK.text[1] / 200 + 0.03 + (look.linkWidth / 100) * Math.ceil(typing * 27) / 27, 0, 0, 0, (typing > 0 && typing < 1) || blink ? 1 : 0]));
    else if (head) put(caret, on(paper, [head[0], head[1], 0.054, 0, 1]));
    else put(caret, [0, 0, 0, 0, 0]);

    // 3 · Desain: the title leaves the caption for the design, which comes apart into its layers
    const apart = Math.min(ramp(t, 10.2, 11.2), 1 - ramp(t, 14.15, 14.85, fall));
    const layer = (height) => 0.075 + apart * height;
    const lifted = ramp(t, 9.75, 10.9);
    const dragged = ramp(t, 11.75, 12.4);
    const offered = on(paper, [0, PAGE.h / 2 - 1.1, 0.06, 0, 1.5]);
    const loose = [0.5, 0.5, layer(1.15), -8, 1];
    const seated = [0, -0.8, layer(1.15), 0, 1];
    const hung = between(loose, seated, dragged);
    const reelNow = contentPose(2, t, reel);
    put(media, reelNow);
    put(title, t < 9.6 ? [0, 0, 0, 0, 0] : between(offered.map((v, i) => (i === 4 ? v * ramp(t, 9.6, 9.85, out) : v)), on(reelNow, hung), lifted, 0.9));
    const stamp = ramp(t, 10.5, 11.1, out);
    const hanger = on(reelNow, [0, 1.9, layer(2.1) + (1 - stamp) * 1.2, (1 - stamp) * 14, stamp]);
    put(logo, hanger);
    put(plate, on(hanger, [0, 0, -0.034, 0, ramp(apart, 0.06, 0.4, linear)]));
    const grabbed = hold(t, 11.55, 12.75, 0.15, 0.2);
    panes.forEach((pane, i) => {
      put(pane, on(reelNow, [0, 0, layer([1.15, 2.1][i]) - 0.012, 0, apart > 0.01 ? 1 : 0]));
      pane.material.opacity = clamp01(apart * 1.6 - 0.3);
    });
    // How far the clip has played: the same line runs through the whole film.
    const clock = on(reelNow, [0, -1.93, 0.074, 0, ramp(t, 4.2, 4.6, out)]);
    put(groove, clock);
    put(played, [clock[0], clock[1], clock[2] + 0.004, clock[3], clock[4]]);
    played.reveal(clamp01((t - 4) / 18));
    put(ring, on(on(reelNow, hung), [0, 0, 0.06, 0, grabbed > 0 ? 1 : 0]));
    ring.material.opacity = grabbed;
    const snap = hold(t, 12.2, 12.75, 0.1, 0.2);
    put(guide, on(reelNow, [0, 0, layer(1.15) + 0.004, 0, snap > 0 ? 1 : 0]));
    guide.scale.y *= snap;

    const named = hold(t, 11.0, 14.1, 0.4, 0.25);
    // Labels beside each layer, always facing the viewer; the title's on the side the hand leaves free.
    across.setFromMatrixColumn(camera.matrixWorld, 0);
    const free = k > 0.4 ? -1 : 1;
    [[1.15, free < 0 ? -0.55 : 0.75, free], [2.1, 1.3, 1], [0, -1.75, 1]].forEach(([height, y, hand], i) => {
      const edge = on(reelNow, [(hand * REEL.w) / 2, y, layer(height), 0, named * pick(1, 1.04)]);
      const gap = hand * pick(0.5, 0.62) * named;
      put(tags[i], [edge[0] + across.x * gap, edge[1] + across.y * gap, edge[2] + across.z * gap + 0.12, 0, edge[4]]);
      tags[i].quaternion.copy(camera.quaternion);
    });

    const table = film.board(t);
    put(board, table);
    const cut = ramp(t, 13.05, 13.2, out);
    const thrown = ramp(t, 13.25, 13.75, fall);
    const trim = ramp(t, 13.4, 13.85);
    const row = (i) => 0.42 - i * 0.39;
    const lay = (clip, i, from, to) => {
      clip.setSize(Math.max(to - from, 0.2) * 0.38, 0.27);
      put(clip, on(table, [-1.5 + ((from + to) / 2) * 0.38, row(i), 0.06, 0, 1]));
    };
    const end = lerp(10, 6.2, trim);
    lay(clips.title, 0, 0, end);
    lay(clips.logo, 1, 0, end);
    lay(clips.video, 2, 0, 6.2);
    lay(clips.music, 3, 0, end);
    put(wave, on(table, [-1.5 + 1.9, row(3), 0.172, 0, 1]));
    wave.reveal(end / 10);
    const rest2 = on(table, [-1.5 + 8.1 * 0.38 + cut * 0.14 + thrown * film.off, row(2) - thrown * 1.2, 0.06 + cut * 0.25 + thrown * 1.4, -cut * 5 - thrown * 50, 1]);
    put(clips.cut, thrown < 1 ? rest2 : [0, 0, 0, 0, 0]);
    put(needle, on(table, [-1.5 + lerp(0, 6.2, ramp(t, 11.1, 14.1, linear)) * 0.38, -0.12, 0.06, 0, 1]));

    // The hand that moves the title and cuts the video
    const corner = on(on(reelNow, hung), [0.85, -0.3, 0.3, 0, 1]);
    const blade = on(table, [-1.5 + 6.2 * 0.38, row(2) - 0.05, 0.3, 0, 1]);
    const outside = pick([4, -4, 2, 0, 1], [film.off, -5, 2, 0, 1]);
    const taken = ramp(t, 11, 11.6), gone = ramp(t, 13.6, 14.3, fall);
    let grip = between(outside, corner, taken);
    if (t > 12.5) grip = between(corner, blade, ramp(t, 12.5, 12.98), 0.5);
    if (t > 13.6) grip = between(blade, outside, gone);
    const click = Math.max(hold(t, 11.6, 12.45, 0.12, 0.12), hold(t, 13, 13.2, 0.06, 0.12));
    grip[2] -= click * 0.16;
    grip[4] = t > 10.9 && t < 14.3 ? pick(1, 1.15) * (1 - click * 0.07) : 0;
    put(hand, grip);

    // 4 · Render: the server reads the layers top to bottom, then hands out three designs
    const pass = ramp(t, 15.45, 16.85, (p) => p * p * (3 - 2 * p));
    const y = lerp(REEL.h / 2 + 0.12, -REEL.h / 2 - 0.12, pass);
    const enter = 1 - ramp(t, 15.05, 15.45, out), leave = ramp(t, 16.85, 17.2, fall);
    const scanning = t > 15.05 && t < 17.2;
    put(scan, on([0, 0.12, 0, 0, 1], [(enter - leave) * film.edge, y, 0.2, 0, scanning ? 1 : 0]));
    const trail = Math.min(1.1, REEL.h / 2 - y);
    glow.setBox(REEL.w, Math.max(trail, 0.001), [0, 0, 1, 1]);
    put(glow, [0, 0.12 + y + trail / 2, 0.135, 0, trail > 0.02 && pass < 1 ? 1 : 0]);
    glow.material.opacity = 1 - ramp(t, 16.6, 16.85, linear);
    const now = Math.round(pass * 100);
    if (now !== percent) { percent = now; meterSheet.paint(look); }
    const beside = pick([0.92, y, 0.34, 0, 0.92], [2.25, y, 0.2, 0, 1.1]);
    const below = pick([0, -2.5, 0.42, 0, 0.98], [0, -2.42, 0.42, 0, 1.06]);
    const shown = ramp(t, 15.2, 15.6, out) * (1 - ramp(t, 18.85, 19.2, fall));
    const settle = ramp(t, 16.9, 17.6);
    flip(meter, on([0, 0.12, 0, 0, 1], between(beside, below, settle, 0.5)).map((v, i) => (i === 4 ? v * shown : v)), ramp(t, 17.2, 17.65));

    const born = t > 16.9;
    const coverNow = contentPose(1, t, film.cover(t));
    const quoteNow = contentPose(0, t, film.quote(t));
    if (!born) coverNow[4] = quoteNow[4] = 0;
    put(cover, coverNow);
    coverArt.art.uSize.value.set(COVER.w, COVER.h);
    put(coverText, on(coverNow, [0, 0, 0.074, 0, 1]));
    put(quote, quoteNow);

    // 5 · Tayang: three phones, three appointments, three landings
    phones.forEach(({ body, screen, chip }, i) => {
      const stand = film.phones[i](t);
      put(body, stand);
      put(screen, on(stand, [0, 0, 0.158, 0, 1]));
      const at = LANDING[i];
      const chipIn = ramp(t, 19.75 + i * 0.12, 20.2 + i * 0.12, swing);
      flip(chip, on(stand, [0, 2.95, 0.12, 0, chipIn * pick(1.24, 1.12)]), ramp(t, at + 0.05, at + 0.5));
    });
    put(over, on(reelNow, [0, 0.015, 0.14, 0, t > LANDING[2] ? 1 / 0.967 : 0]));
    over.material.opacity = ramp(t, LANDING[2] + 0.45, LANDING[2] + 0.8, linear);

    for (let i = 0; i < hearts.count; i++) {
      const p = i % 3, n = Math.floor(i / 3);
      const from = LANDING[p] + 0.6 + n * 0.3;
      const life = clamp01((t - from) / 1.8);
      const home = on(film.phones[p](t), [0.98 + 0.16 * Math.sin(n * 2.4 + p), -0.95 + 0.25 * Math.cos(n * 1.9 + p * 2), 0.3, 0, 1]);
      const size = life <= 0 || life >= 1 ? 0 : Math.min(ramp(life, 0, 0.16, out), 1 - ramp(life, 0.72, 1, move)) * (0.8 + 0.4 * Math.abs(Math.sin(i * 3.3))) * pick(0.82, 1);
      mover.position.set(home[0] + (0.1 + life * 0.3) * Math.sin(i * 1.3 + life * 5), home[1] + life * 2.9, home[2] + life * 1.3);
      mover.rotation.set(-0.15, Math.sin(i + life * 4) * 0.6, Math.sin(i * 2.7 + life * 3) * 0.35);
      mover.scale.setScalar(Math.max(size * home[4], 0.0001));
      mover.updateMatrix();
      hearts.setMatrixAt(i, matrix.copy(mover.matrix));
    }
    hearts.instanceMatrix.needsUpdate = true;
    hearts.visible = t > LANDING[0];

    // The picture itself: water runs, the glass fills up to the moment of publishing.
    const fill = lerp(0.04, 0.92, ramp(t, 1, 21, linear));
    for (const m of [videoArt, coverArt]) { m.art.uTime.value = t; m.art.uFill.value = fill; }
  }

  // The moments the three designs land on Facebook, Instagram and TikTok.
  const LANDING = [20.45, 20.8, 21.15];
  const SEAT = [[0, 0.18, 0.172, 0, 0.829], [0, 0.39, 0.172, 0, 0.892], [0, 0.4, 0.172, 0, 0.967]];
  /** Where design `i` is: in the fan until step 5, then over its phone, then on its screen. */
  function contentPose(i, t, fan) {
    if (t < 19) return fan;
    const stand = film.phones[i](t);
    const above = on(stand, [0, -0.02, 1.5, [8, -4, -7][i], SEAT[i][4] * 0.94]);
    const wait = between(fan, above, ramp(t, 19 + i * 0.1, 20.2 + i * 0.1), 0.6);
    return between(wait, on(stand, SEAT[i]), ramp(t, LANDING[i], LANDING[i] + 0.42, fall));
  }

  // ── Look: language and theme ──
  function setLook(next) {
    const C = palette(next.dark), T = WORDS[next.lang] || WORDS.id;
    look = { C, T, dark: next.dark, lang: next.lang, logo: next.dark ? logoOnLight : logoOnDark };
    for (const [material, tone] of tints) material.color.set(tone(C));
    mat.material.uniforms.ink.value.set(C.dots);
    desk.material.color.set(C.shadow);
    desk.material.opacity = next.dark ? 0.62 : 0.24;
    videoArt.paint(reelColours(next.dark));
    for (const s of sheets) s.paint(look);

    // The caption's lines: where they are, how long they are, when they are written.
    const ctx = textSheet.canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    look.lines = captionLines(T).map((line) => ({ ...line, width: lineWidth(ctx, line) + 4 }));
    const letters = look.lines.reduce((sum, line) => sum + line.text.length + 5, 0);
    let at = 5.95;
    for (const [i, line] of look.lines.entries()) {
      line.from = at;
      at += ((line.text.length + 5) / letters) * 2.15;
      line.to = at - 0.03;
      const top = line.y - line.size, high = line.size * 1.36;
      lines[i].setBox(line.width / 100, high / 100, [24 / 340, 1 - (top + high) / (PAGE.h * 100), (24 + line.width) / 340, 1 - top / (PAGE.h * 100)]);
    }
    look.marks = T.marks.map(([n, part], i) => {
      const line = look.lines[2 + n];
      const [x, w] = markBox(ctx, line, part);
      marks[i].setBox(w / 100, 0.235, [0, 0, 1, 1]);
      return { x, w, y: line.y };
    });
    ctx.font = '500 23px "Inter"';
    look.linkWidth = ctx.measureText(T.link).width;
  }

  // ── What the player uses ──
  let quality = 2, shadowSize = "";
  /** The shadow map covers what can be seen: a phone needs half the desk, and a quarter of the pixels. */
  function fitShadows() {
    const [w, h] = k < 0.4 ? [5.2, 5.2] : [10.5, 7];
    const density = quality > 1 ? 73 : 40;
    const size = `${w}x${h}@${density}`;
    if (size === shadowSize) return;
    shadowSize = size;
    Object.assign(sun.shadow.camera, { left: -w, right: w, top: h, bottom: -h });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.mapSize.set(Math.round(w * 2 * density), Math.round(h * 2 * density));
    sun.shadow.radius = quality > 1 ? 9 : 5;
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    // Never more than 2.4 million pixels: a 4K screen gets a slightly softer film, not a slower one.
    const ratio = Math.min(devicePixelRatio || 1, quality, Math.sqrt(2.4e6 / (w * h)));
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    direct();
    fitShadows();
  }

  setLook({ lang, dark });
  resize();
  if (!film) { direct(); fitShadows(); }
  const draw = (t) => { shoot(t); stage(t); renderer.render(scene, camera); };
  shoot(0);
  stage(0);
  await renderer.compileAsync(scene, camera);

  return {
    draw, resize, setLook,
    /** A small swing of the camera, in degrees, for a pointer that moves over the scene. */
    setSway(x, y) { sway = [x, y]; },
    /** Fewer pixels when a device can't keep up. Returns false when there is nothing left to give. */
    slower() {
      if (quality <= 1) return false;
      quality = quality > 1.5 ? 1.5 : 1;
      resize();
      return true;
    },
    info: renderer.info,
    dispose() { renderer.dispose(); },
  };
}

/** Fine dots on the desk that fade out towards the edges: they show the plane when the camera moves. */
function dotGrid() {
  return new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { ink: { value: new Color() } },
    vertexShader: `varying vec2 at; varying vec4 seen;
      void main() { at = position.xy; seen = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = seen; }`,
    fragmentShader: `uniform vec3 ink; varying vec2 at; varying vec4 seen;
      void main() {
        vec2 near = (fract(at / 0.42 + 0.5) - 0.5) * 0.42;
        float d = length(near) - 0.017, aa = max(length(fwidth(at)) * 0.7, 0.001);
        vec2 s = abs(seen.xy / seen.w);
        float fade = (1.0 - smoothstep(0.25, 0.92, s.x)) * (1.0 - smoothstep(0.45, 0.98, s.y));
        gl_FragColor = vec4(ink, (1.0 - smoothstep(-aa, aa, d)) * fade);
        #include <colorspace_fragment>
      }`,
  });
}

// ── Colours of the picture ───────────────────────────────────────────────────────────────────
function reelColours(dark) {
  return dark
    ? { Bg: "#FFF6E5", Sun: "#FFC53D", Table: "#EFE1C8", Pot: "#FF7A45", Spout: "#1A1A1A", Water: "#FFFFFF", Coffee: "#4A2614" }
    : { Bg: "#1A1A1A", Sun: "#FF7A45", Table: "#2A2420", Pot: "#FFF6E5", Spout: "#FFC53D", Water: "#FFFBF3", Coffee: "#6B3519" };
}
const COVER_COLOURS = { Bg: "#FF7A45", Sun: "#FFC53D", Table: "#EC6931", Pot: "#FFF6E5", Spout: "#1A1A1A", Water: "#FFFBF3", Coffee: "#4A2614" };
const PHOTO = { Bg: "#FFC53D", Sun: "#FF7A45", Table: "#F2B12B", Pot: "#1A1A1A", Spout: "#1A1A1A", Water: "#FFFBF3", Coffee: "#4A2614" };

/** The arrow that does the editing: ink with a white rim, its tip at the origin. */
function pointer(ink, rim) {
  const outline = [[0, 0], [0, -0.66], [0.155, -0.52], [0.265, -0.765], [0.385, -0.71], [0.275, -0.47], [0.48, -0.455]];
  const make = (grow, depth, material) => {
    const shape = new Shape();
    const cx = 0.17, cy = -0.4;
    outline.forEach(([x, y], i) => shape[i ? "lineTo" : "moveTo"](cx + (x - cx) * grow, cy + (y - cy) * grow));
    shape.closePath();
    const mesh = new Mesh(new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.022, bevelThickness: 0.012, bevelSegments: 2 }), material);
    mesh.castShadow = true;
    return mesh;
  };
  const group = new Group();
  const front = make(1, 0.03, ink);
  front.position.z = 0.05;
  group.add(make(1.17, 0.04, rim), front);
  return group;
}
