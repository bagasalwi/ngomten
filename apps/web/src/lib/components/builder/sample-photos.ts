/**
 * Two sample photos for the template builder, drawn on a canvas so a new template has something in
 * its photo layers before any content exists. Browser only; data URIs work in the sandboxed canvas.
 */
let cache: string[] | null = null;

export function samplePhotos(): string[] {
  if (cache) return cache;
  if (typeof document === "undefined") return [];
  cache = [draw(0), draw(1)];
  return cache;
}

function draw(kind: 0 | 1): string {
  const c = document.createElement("canvas");
  c.width = 900; c.height = 1200;
  const g = c.getContext("2d");
  if (!g) return "";
  if (kind === 0) {
    const sky = g.createLinearGradient(0, 0, 0, 1200);
    sky.addColorStop(0, "#0b1430"); sky.addColorStop(.55, "#3a1f52"); sky.addColorStop(1, "#ff7a3d");
    g.fillStyle = sky; g.fillRect(0, 0, 900, 1200);
    const glow = g.createRadialGradient(620, 640, 10, 620, 640, 420);
    glow.addColorStop(0, "rgba(255,200,120,.85)"); glow.addColorStop(1, "rgba(255,200,120,0)");
    g.fillStyle = glow; g.fillRect(0, 0, 900, 1200);
    let seed = 7;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    for (let x = -20; x < 900; x += 40 + rnd() * 50) {
      const w = 50 + rnd() * 90, top = 640 + rnd() * 300;
      g.fillStyle = `rgb(${12 + rnd() * 20},${10 + rnd() * 14},${30 + rnd() * 30})`;
      g.fillRect(x, top, w, 1200 - top);
      g.fillStyle = "rgba(255,214,140,.75)";
      for (let wy = top + 16; wy < 1180; wy += 26) for (let wx = x + 8; wx < x + w - 10; wx += 18) if (rnd() > .62) g.fillRect(wx, wy, 7, 11);
    }
  } else {
    const bg = g.createLinearGradient(0, 0, 900, 1200);
    bg.addColorStop(0, "#1a2a6c"); bg.addColorStop(.5, "#b21f1f"); bg.addColorStop(1, "#fdbb2d");
    g.fillStyle = bg; g.fillRect(0, 0, 900, 1200);
    g.save(); g.translate(450, 560);
    for (let i = 0; i < 28; i++) {
      g.rotate(Math.PI / 14);
      g.fillStyle = i % 2 ? "rgba(255,255,255,.07)" : "rgba(0,0,0,.08)";
      g.beginPath(); g.moveTo(0, 0); g.lineTo(-80, -1200); g.lineTo(80, -1200); g.fill();
    }
    g.restore();
    g.fillStyle = "#fff3c4"; g.beginPath(); g.arc(450, 560, 170, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(20,10,30,.9)";
    g.beginPath(); g.moveTo(0, 1200); g.lineTo(0, 900); g.quadraticCurveTo(300, 760, 520, 930); g.quadraticCurveTo(700, 1060, 900, 860); g.lineTo(900, 1200); g.fill();
  }
  return c.toDataURL("image/jpeg", .82);
}
