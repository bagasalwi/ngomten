// The player of the create-to-publish film (section #alur of the home page). Small on purpose: the
// scene with three.js is only fetched when the section comes near. Without WebGL or this script the
// section stays what it is in the HTML: a picture and five steps in words.
import { clamp01, DURATION, lerp, move, STEPS, stepAt } from "./motion.js";

const section = document.getElementById("alur");
if (section && "IntersectionObserver" in window && hasWebGL()) start(section);

function hasWebGL() {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch { return false; }
}

function start(section) {
  const root = document.documentElement;
  const stage = section.querySelector(".flow-stage");
  const canvas = section.querySelector(".flow-canvas");
  const track = section.querySelector(".flow-steps");
  const steps = [...track.children];
  const clips = steps.map((step) => step.querySelector("button"));
  const play = section.querySelector("[data-flow-play]");
  const clock = section.querySelector("[data-flow-clock]");
  const night = matchMedia("(prefers-color-scheme: dark)");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const mouse = matchMedia("(hover: hover) and (pointer: fine)");

  let film = null, loading = null;
  let time = calm.matches ? STEPS[0].still : 0;
  let playing = !calm.matches; // what the visitor wants; a hidden tab or a scene out of view only waits
  let inView = false, lost = false, frame = 0, last = 0;
  let jump = null, scrub = null, step = -1;
  let sway = [0, 0], lean = [0, 0];

  section.classList.add("is-live");
  steps.forEach((el, i) => {
    el.style.setProperty("--from", STEPS[i].from / DURATION);
    el.style.setProperty("--to", STEPS[i].to / DURATION);
  });
  track.style.setProperty("--columns", STEPS.map((s) => `${(s.to - s.from).toFixed(2)}fr`).join(" "));

  const english = () => root.lang === "en";
  const dark = () => (root.dataset.theme ? root.dataset.theme === "dark" : night.matches);
  const look = () => ({ lang: english() ? "en" : "id", dark: dark() });
  const seconds = (t) => `0:${String(Math.floor(t)).padStart(2, "0")}`;

  function label() {
    play.classList.toggle("is-playing", playing);
    const text = playing ? (english() ? "Pause the animation" : "Jeda animasi") : (english() ? "Play the animation" : "Putar animasi");
    play.setAttribute("aria-label", text);
    play.title = text;
  }

  function paint() {
    track.style.setProperty("--at", (time / DURATION).toFixed(4));
    clock.textContent = `${seconds(time)} / ${seconds(DURATION)}`;
    const now = stepAt(time);
    if (now !== step) {
      step = now;
      steps.forEach((el, i) => el.classList.toggle("on", i === now));
      clips.forEach((clip, i) => (i === now ? clip.setAttribute("aria-current", "step") : clip.removeAttribute("aria-current")));
    }
    if (film && !lost) film.draw(time);
  }

  // ── The clock ──
  const settling = () => Math.abs(sway[0] - lean[0]) + Math.abs(sway[1] - lean[1]) > 0.02;
  const awake = () => film && !lost && inView && !document.hidden && ((playing && !scrub) || jump || settling());
  function wake() {
    if (frame || !awake()) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    frame = 0;
    const gap = now - last;
    const dt = Math.min(gap / 1000, 0.05);
    last = now;
    if (jump) {
      const p = clamp01((now - jump.at) / jump.ms);
      time = lerp(jump.from, jump.to, move(p));
      if (p === 1) jump = null;
    } else if (playing && !scrub) time = (time + dt) % DURATION;
    if (settling()) {
      const p = 1 - Math.exp(-dt * 5);
      sway = sway.map((v, i) => lerp(v, lean[i], p));
      film.setSway(...sway);
    }
    paint();
    watch(gap);
    if (awake()) frame = requestAnimationFrame(tick);
  }

  // A device that can't keep up gets fewer pixels. One that is far behind (no graphics card) goes to the
  // fewest at once, and if that does not help it gets stills instead of a slide show.
  let gaps = [];
  function watch(gap) {
    if (gap > 1500) return;
    gaps.push(gap);
    const crawling = gaps.length >= 5 && gaps.slice(-5).every((g) => g > 120);
    if (gaps.length < 40 && !crawling) return;
    const middle = [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
    gaps = [];
    if (middle < 24) return;
    const helped = film.slower();
    while (crawling && helped && film.slower());
    if (helped || !crawling || !playing) return;
    playing = false;
    jump = null;
    time = STEPS[stepAt(time)].still;
    label();
    paint();
  }

  // ── Moving through it ──
  function go(i) {
    const to = playing ? STEPS[i].from + 0.02 : STEPS[i].still;
    if (calm.matches || !film) { time = to; paint(); return; }
    jump = { from: time, to, at: performance.now(), ms: 420 + Math.min(Math.abs(to - time) * 32, 420) };
    wake();
  }
  clips.forEach((clip, i) => clip.addEventListener("click", () => { if (!clip.dataset.dragged) go(i); }));
  track.addEventListener("keydown", (e) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    const at = clips.indexOf(document.activeElement);
    if (!by || at < 0) return;
    e.preventDefault();
    const next = (at + by + clips.length) % clips.length;
    clips[next].focus();
    go(next);
  });
  play.addEventListener("click", () => {
    playing = !playing;
    jump = null;
    label();
    if (playing && !film) load();
    wake();
  });

  // Drag anywhere along the clips to scrub; a tap on a clip is a click on its button.
  const row = section.querySelector("[data-flow-row]") || track;
  const timeAt = (x) => { const box = row.getBoundingClientRect(); return clamp01((x - box.left) / box.width) * (DURATION - 0.001); };
  track.addEventListener("pointerdown", (e) => {
    if (e.button || !e.target.closest("button")) return;
    clips.forEach((clip) => delete clip.dataset.dragged);
    scrub = { x: e.clientX, id: e.pointerId, moved: false };
  });
  track.addEventListener("pointermove", (e) => {
    if (!scrub || e.pointerId !== scrub.id) return;
    if (!scrub.moved && Math.abs(e.clientX - scrub.x) < 5) return;
    if (!scrub.moved) { scrub.moved = true; jump = null; track.setPointerCapture(e.pointerId); section.classList.add("is-scrubbing"); }
    time = timeAt(e.clientX);
    paint();
  });
  const release = (e) => {
    if (!scrub || e.pointerId !== scrub.id) return;
    // The click that follows a drag belongs to the drag.
    if (scrub.moved) { clips.forEach((clip) => (clip.dataset.dragged = "1")); setTimeout(() => clips.forEach((clip) => delete clip.dataset.dragged), 60); }
    scrub = null;
    section.classList.remove("is-scrubbing");
    wake();
  };
  track.addEventListener("pointerup", release);
  track.addEventListener("pointercancel", release);

  stage.addEventListener("pointermove", (e) => {
    if (!mouse.matches || calm.matches || !film) return;
    const box = stage.getBoundingClientRect();
    lean = [((e.clientX - box.left) / box.width - 0.5) * 7, ((e.clientY - box.top) / box.height - 0.5) * -4];
    wake();
  });
  stage.addEventListener("pointerleave", () => { lean = [0, 0]; wake(); });

  // ── Loading ──
  function load() {
    loading ??= import(new URL(section.dataset.scene, document.baseURI).href)
      .then(({ createFlow }) => createFlow(canvas, { ...look(), brand: section.dataset.brand }))
      .then((made) => {
        film = made;
        film.setLook(look()); // the language or theme may have changed while it loaded
        paint();
        section.classList.add("is-ready");
        wake();
      })
      .catch(() => { section.classList.remove("is-live", "is-ready"); });
    return loading;
  }
  new IntersectionObserver((entries, self) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    self.disconnect();
    if (navigator.connection?.saveData) { playing = false; label(); } else load();
  }, { rootMargin: "800px 0px" }).observe(stage);
  new IntersectionObserver((entries) => {
    inView = entries[entries.length - 1].isIntersecting;
    gaps = [];
    wake();
  }, { threshold: 0.2 }).observe(stage);
  document.addEventListener("visibilitychange", () => { gaps = []; wake(); });

  let width = 0, height = 0;
  new ResizeObserver(() => {
    if (!film || (canvas.clientWidth === width && canvas.clientHeight === height)) return;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    film.resize();
    paint();
  }).observe(canvas);

  const relook = () => { label(); if (film) { film.setLook(look()); paint(); } };
  new MutationObserver(relook).observe(root, { attributes: true, attributeFilter: ["lang", "data-theme"] });
  night.addEventListener("change", relook);
  calm.addEventListener("change", () => { if (calm.matches) { playing = false; jump = null; time = STEPS[stepAt(time)].still; label(); paint(); } });

  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; section.classList.remove("is-ready"); });
  canvas.addEventListener("webglcontextrestored", () => { lost = false; section.classList.add("is-ready"); paint(); wake(); });

  label();
  paint();
}
