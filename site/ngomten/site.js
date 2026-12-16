// Shared script of the Ngomten public site (index.html, panduan/). Served as assets/site.js.
// Language (ID/EN), light/dark theme, copy buttons, the sticky header line and, on the guide,
// the table of contents with "Sudah" marks. Choices stay in localStorage; everything works without it.
(function () {
  var root = document.documentElement;
  function load(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function save(key, value) { try { localStorage.setItem(key, value); } catch (e) {} }
  function t(id, en) { return root.lang === "en" ? en : id; }

  // Language
  var titles = { id: root.dataset.titleId || document.title, en: root.dataset.titleEn || document.title };
  function setLang(lang, keep) {
    if (lang !== "en") lang = "id";
    root.lang = lang;
    document.title = titles[lang];
    document.querySelectorAll("[data-set-lang]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.setLang === lang)); });
    document.querySelectorAll("[data-alt-en]").forEach(function (el) {
      if (!el.dataset.altId) el.dataset.altId = el.getAttribute("aria-label");
      el.setAttribute("aria-label", lang === "en" ? el.dataset.altEn : el.dataset.altId);
    });
    labelTheme();
    if (keep) save("ngomten-lang", lang);
  }

  // Theme: follows the device until the visitor picks one.
  var themeButton = document.querySelector("[data-theme-toggle]");
  var darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function isDark() {
    if (root.dataset.theme === "dark") return true;
    if (root.dataset.theme === "light") return false;
    return !!(darkQuery && darkQuery.matches);
  }
  function labelTheme() {
    if (!themeButton) return;
    var label = isDark() ? t("Pakai tema terang", "Use light theme") : t("Pakai tema gelap", "Use dark theme");
    themeButton.setAttribute("aria-label", label);
    themeButton.title = label;
  }
  function paintBar() {
    var colour = isDark() ? "#121212" : "#FFF6E5";
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) {
      if (root.dataset.theme) m.setAttribute("content", colour);
    });
  }
  if (themeButton) {
    themeButton.addEventListener("click", function () {
      var next = isDark() ? "light" : "dark";
      root.dataset.theme = next;
      save("ngomten-theme", next);
      labelTheme();
      paintBar();
    });
  }
  if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener("change", labelTheme);
  paintBar();

  var start = new URLSearchParams(location.search).get("lang") || load("ngomten-lang");
  if (!start && navigator.language && !/^id|^ms/i.test(navigator.language)) start = "en";
  setLang(start || "id", false);
  document.querySelectorAll("[data-set-lang]").forEach(function (b) { b.addEventListener("click", function () { setLang(b.dataset.setLang, true); }); });

  // Copy buttons
  document.querySelectorAll("[data-copy]").forEach(function (b) {
    b.addEventListener("click", function () {
      var text = document.getElementById(b.dataset.copy).innerText;
      var done = function () { var old = b.innerHTML; b.textContent = t("Tersalin", "Copied"); setTimeout(function () { b.innerHTML = old; }, 1600); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () {});
    });
  });

  // Header line once the page scrolls
  var top = document.getElementById("top");
  if (top) {
    var onScroll = function () { top.classList.toggle("scrolled", window.scrollY > 8); };
    window.addEventListener("scroll", onScroll, { passive: true }); onScroll();
  }

  // Guide: "Sudah" marks per step, progress per part, and the current step in the contents.
  var steps = Array.prototype.slice.call(document.querySelectorAll(".step[id]"));
  if (!steps.length) return;
  var marks = {};
  try { marks = JSON.parse(load("ngomten-guide") || "{}") || {}; } catch (e) { marks = {}; }
  function paintMarks() {
    steps.forEach(function (step) {
      var on = !!marks[step.id];
      var b = step.querySelector(".done-btn");
      if (b) b.setAttribute("aria-pressed", String(on));
      var link = document.querySelector('.toc a[href="#' + step.id + '"]');
      if (link) link.classList.toggle("done", on);
    });
    document.querySelectorAll("[data-progress]").forEach(function (p) {
      var own = steps.filter(function (s) { return s.dataset.part === p.dataset.progress; });
      var n = own.filter(function (s) { return marks[s.id]; }).length;
      p.querySelector("i").style.width = (own.length ? (100 * n / own.length) : 0) + "%";
      p.querySelector("[data-count]").textContent = n + " / " + own.length;
    });
  }
  steps.forEach(function (step) {
    var b = step.querySelector(".done-btn");
    if (!b) return;
    b.addEventListener("click", function () {
      if (marks[step.id]) delete marks[step.id]; else marks[step.id] = 1;
      save("ngomten-guide", JSON.stringify(marks));
      paintMarks();
    });
  });
  paintMarks();
  if ("IntersectionObserver" in window) {
    var links = document.querySelectorAll(".toc a");
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        links.forEach(function (a) { a.classList.toggle("on", a.getAttribute("href") === "#" + e.target.id); });
      });
    }, { rootMargin: "-30% 0px -60% 0px" });
    steps.forEach(function (s) { seen.observe(s); });
  }
})();
