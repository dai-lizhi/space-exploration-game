/* LUMEN DRIFT — Salvage Run
 * An original top-down space exploration game. Vanilla canvas, no libraries,
 * no network. Pilot the salvage ship SS Kestrel: chart 8 sites, collect
 * Helium-3, Titanium and Xenon, and bring the haul home to Meridian Gate.
 * Controls: WASD / arrows thrust, mouse click sets a course, SPACE scans,
 * P pauses, R restarts, Enter starts. */

"use strict";

/* ================= tuning ================= */
var VIEW_W = 1280, VIEW_H = 800;
var MAP_W = 4200, MAP_H = 3000;
var TARGET_CREDITS = 600;
var CHART_DIST = 230;
var PICKUP_DIST = 42;
var SHIP_R = 16;
var SCAN_RANGE = 620;
var MAX_FUEL = 100, MAX_HULL = 100;

/* ================= deterministic random ================= */
function makeRng(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
var rand = makeRng(20261204);

/* ================= resources ================= */
var RESOURCES = {
  he3: { label: "Helium-3", short: "He-3", color: "#6fc4ff", value: 40 },
  ti:  { label: "Titanium",  short: "Titanium", color: "#c9d2de", value: 25 },
  xe:  { label: "Xenon",     short: "Xenon", color: "#7dff9a", value: 60 },
};

/* ================= the map ================= */
var SITES = [
  { id: "meridian", name: "Meridian Gate", kind: "station", x: 600,  y: 1500, r: 70,  color: "#ffd76a", note: "Home station — refuel and repair here.", home: true },
  { id: "emberfall", name: "Emberfall",    kind: "planet",  x: 1450, y: 620,  r: 86,  color: "#ff7a4d", note: "Volcanic world, rich in Helium-3." },
  { id: "tidepool",  name: "Tidepool",     kind: "planet",  x: 2450, y: 480,  r: 78,  color: "#4db8ff", note: "Ocean world — Xenon drifts in its shallows." },
  { id: "rusthold",  name: "Rusthold",     kind: "planet",  x: 3300, y: 900,  r: 92,  color: "#c98a5a", note: "A mined-out rock, still giving Titanium." },
  { id: "choir",     name: "The Choir",    kind: "station", x: 3700, y: 1900, r: 60,  color: "#c9a6ff", note: "Derelict listening station. Something hums here.", home: true },
  { id: "lantern",   name: "Pale Lantern", kind: "planet",  x: 2850, y: 2350, r: 80,  color: "#bfe8ff", note: "Ice world under a pale sun — Xenon veins." },
  { id: "furnace",   name: "Furnace Deep", kind: "planet",  x: 1500, y: 2450, r: 110, color: "#ffb35c", note: "Gas giant, Helium-3 storms in its bands.", ringed: true },
  { id: "hollow",    name: "Hollow Star",  kind: "anomaly", x: 3800, y: 420,  r: 64,  color: "#ff8fd8", note: "An anomaly that should not be there. Priceless." },
];

var ROCKS = [];
(function buildRocks() {
  var i, rock, near;
  for (i = 0; i < 42; i++) {
    rock = {
      x: 300 + rand() * (MAP_W - 600),
      y: 300 + rand() * (MAP_H - 600),
      r: 14 + rand() * 26,
      vx: (rand() - 0.5) * 14,
      vy: (rand() - 0.5) * 14,
      spin: rand() * Math.PI * 2,
      vspin: (rand() - 0.5) * 0.4,
      tone: 90 + Math.floor(rand() * 70),
    };
    near = SITES.some(function (s) { return Math.hypot(rock.x - s.x, rock.y - s.y) < s.r + 160; });
    if (!near) ROCKS.push(rock);
  }
})();

var SALVAGE = [];
(function buildSalvage() {
  SITES.forEach(function (site) {
    var kinds, i, ang, dist;
    if (site.id === "meridian") return;
    if (site.id === "emberfall" || site.id === "furnace") kinds = ["he3", "he3", "ti"];
    else if (site.id === "tidepool" || site.id === "lantern") kinds = ["xe", "xe", "he3"];
    else if (site.id === "rusthold") kinds = ["ti", "ti", "he3"];
    else if (site.id === "choir") kinds = ["xe", "ti", "he3"];
    else kinds = ["xe", "he3", "ti"];
    kinds.forEach(function (kind, i) {
      ang = (i / kinds.length) * Math.PI * 2 + rand() * 0.8;
      dist = site.r + 90 + rand() * 130;
      SALVAGE.push({
        kind: kind,
        x: site.x + Math.cos(ang) * dist,
        y: site.y + Math.sin(ang) * dist,
        taken: false,
        phase: rand() * Math.PI * 2,
      });
    });
  });
})();

var STARS = [[], [], []];
(function buildStars() {
  var layer, i, counts = [260, 170, 90];
  for (layer = 0; layer < 3; layer++) {
    for (i = 0; i < counts[layer]; i++) {
      STARS[layer].push({
        x: rand() * MAP_W, y: rand() * MAP_H,
        r: 0.6 + layer * 0.7 + rand() * 0.9,
        tw: rand() * Math.PI * 2,
      });
    }
  }
})();

var CLOUDS = [];
(function buildClouds() {
  var palette = ["70,90,220", "160,70,200", "40,160,180", "200,90,120"];
  var i;
  for (i = 0; i < 9; i++) {
    CLOUDS.push({
      x: rand() * MAP_W, y: rand() * MAP_H,
      r: 420 + rand() * 420,
      color: palette[i % palette.length],
    });
  }
})();

/* ================= state ================= */
var G = {
  mode: "title", // title | playing | paused | won | lost
  ship: { x: 600, y: 1650, vx: 0, vy: 0, heading: -Math.PI / 2, burning: false },
  course: null,
  credits: 0,
  hold: { he3: 0, ti: 0, xe: 0 },
  fuel: MAX_FUEL,
  hull: MAX_HULL,
  charted: {},
  entries: [],
  sparks: [],
  scan: null,
  elapsed: 0,
  shake: 0,
  banner: "",
};
var cam = { x: 0, y: 0 };
var pressed = {};

function fmtClock(sec) {
  var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return m + ":" + String(s).padStart(2, "0");
}
function chartedCount() { return Object.keys(G.charted).length; }

function logLine(text, kind) {
  G.entries.push({ text: text, kind: kind || "" });
  if (G.entries.length > 5) G.entries.shift();
  paintLog();
}

function markCharted(site) {
  if (G.charted[site.id]) return;
  G.charted[site.id] = true;
  logLine("Charted " + site.name + " — " + site.note, "good");
  if (chartedCount() === SITES.length) {
    logLine("All 8 sites charted. Bring " + TARGET_CREDITS + " credits home to Meridian Gate.", "good");
  }
}

function burst(x, y, color, n) {
  var i, a;
  for (i = 0; i < n; i++) {
    a = rand() * Math.PI * 2;
    G.sparks.push({ x: x, y: y, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90, life: 0.7, color: color });
  }
}

function takeSalvage(node) {
  var res = RESOURCES[node.kind];
  node.taken = true;
  G.hold[node.kind] += 1;
  G.credits += res.value;
  logLine("Salvaged " + res.label + " (+" + res.value + " cr) — total " + G.credits + " cr", "good");
  burst(node.x, node.y, res.color, 14);
}

function refuelTick() {
  var s = G.ship, docked = null;
  SITES.forEach(function (site) {
    if (!site.home) return;
    if (Math.hypot(s.x - site.x, s.y - site.y) < site.r + 60) docked = site;
  });
  if (docked) {
    if (G.fuel < MAX_FUEL) G.fuel = Math.min(MAX_FUEL, G.fuel + 0.5);
    if (G.hull < MAX_HULL) G.hull = Math.min(MAX_HULL, G.hull + 0.25);
  }
  return docked;
}

function maybeWin() {
  var home = SITES[0], s = G.ship;
  var done = chartedCount() === SITES.length;
  if (done && G.credits >= TARGET_CREDITS && Math.hypot(s.x - home.x, s.y - home.y) < home.r + 90) {
    G.mode = "won";
    openPanel("MISSION COMPLETE",
      "The Kestrel is home. " + G.credits + " credits of salvage, all 8 sites charted in " + fmtClock(G.elapsed) + ".",
      "Fly again");
  }
}

/* ================= dom ================= */
var canvas = document.getElementById("game");
var ctx = canvas.getContext("2d");
var panel = document.getElementById("overlay");
var mini = document.getElementById("minimap");
var miniCtx = mini.getContext("2d");

function paintHud() {
  document.getElementById("hud-credits").textContent = G.credits;
  document.getElementById("hud-he3").textContent = G.hold.he3;
  document.getElementById("hud-ti").textContent = G.hold.ti;
  document.getElementById("hud-xe").textContent = G.hold.xe;
  document.getElementById("hud-fuel").style.width = G.fuel + "%";
  document.getElementById("hud-hull").style.width = G.hull + "%";
  document.getElementById("hud-sites").textContent = chartedCount() + "/" + SITES.length;
  document.getElementById("hud-time").textContent = fmtClock(G.elapsed);
}

function paintLog() {
  var el = document.getElementById("log");
  el.innerHTML = G.entries.map(function (e) {
    return '<div class="' + e.kind + '">' + e.text + "</div>";
  }).join("");
}

function openPanel(title, text, buttonLabel) {
  panel.innerHTML = '<div class="panel"><h1>LUMEN DRIFT</h1><h2>' + title + '</h2><p>' + text + '</p>' +
    '<p class="big">Chart 8 sites · collect ' + TARGET_CREDITS + ' credits · return to Meridian Gate</p>' +
    '<p>WASD / arrows to fly · click to set a course · SPACE to scan · dock at stations to refuel</p>' +
    '<button id="start-btn">' + buttonLabel + '</button></div>';
  document.getElementById("start-btn").addEventListener("click", beginRun);
}

function closePanel() { panel.innerHTML = ""; }

/* ================= flow ================= */
function beginRun() {
  G.mode = "playing";
  closePanel();
  if (!G.entries.length) {
    logLine("Kestrel away from Meridian Gate. Chart the 8 sites and bring home " + TARGET_CREDITS + " credits.");
    logLine("Tip: click anywhere to set a course, SPACE to scan for uncharted sites.");
  }
  paintHud();
}

function pauseRun() {
  G.mode = "paused";
  openPanel("PAUSED", "The Kestrel holds position. Press P or click Resume to keep flying.", "Resume");
}

function resumeRun() { G.mode = "playing"; closePanel(); }

function resetRun() {
  G.ship = { x: 600, y: 1650, vx: 0, vy: 0, heading: -Math.PI / 2, burning: false };
  G.course = null;
  G.credits = 0;
  G.hold = { he3: 0, ti: 0, xe: 0 };
  G.fuel = MAX_FUEL;
  G.hull = MAX_HULL;
  G.charted = {};
  G.entries = [];
  G.sparks = [];
  G.scan = null;
  G.elapsed = 0;
  G.banner = "";
  paintLog();
  G.mode = "playing";
  closePanel();
  logLine("New run. Kestrel away from Meridian Gate.");
  paintHud();
}

/* ================= input ================= */
window.addEventListener("keydown", function (e) {
  var k = e.key.toLowerCase();
  pressed[k] = true;
  if (e.key === " ") { e.preventDefault(); sendScan(); }
  if (k === "p" && G.mode === "playing") pauseRun();
  else if (k === "p" && G.mode === "paused") resumeRun();
  if (k === "r") resetRun();
  if (e.key === "Enter" && (G.mode === "title" || G.mode === "won" || G.mode === "lost")) beginRun();
});
window.addEventListener("keyup", function (e) { pressed[e.key.toLowerCase()] = false; });

canvas.addEventListener("click", function (e) {
  if (G.mode !== "playing") return;
  var rect = canvas.getBoundingClientRect();
  var wx = (e.clientX - rect.left) * (VIEW_W / rect.width) + cam.x;
  var wy = (e.clientY - rect.top) * (VIEW_H / rect.height) + cam.y;
  G.course = {
    x: Math.max(0, Math.min(MAP_W, wx)),
    y: Math.max(0, Math.min(MAP_H, wy)),
  };
});
canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); sendScan(); });

function sendScan() {
  var s = G.ship, found = 0;
  if (G.mode !== "playing") return;
  G.scan = { x: s.x, y: s.y, r: 40 };
  SITES.forEach(function (site) {
    if (G.charted[site.id]) return;
    if (Math.hypot(s.x - site.x, s.y - site.y) < SCAN_RANGE) { markCharted(site); found++; }
  });
  if (!found) logLine("Scan pulse — no uncharted sites in range.");
}

/* ================= update ================= */
function recenterCamera() {
  var s = G.ship;
  cam.x = Math.max(0, Math.min(MAP_W - VIEW_W, s.x - VIEW_W / 2));
  cam.y = Math.max(0, Math.min(MAP_H - VIEW_H, s.y - VIEW_H / 2));
}

function step(dt) {
  var s = G.ship, ax = 0, ay = 0, i, node, rock, d, nx, ny, push;
  if (G.mode !== "playing") return;
  G.elapsed += dt;

  if (pressed["w"] || pressed["arrowup"]) ay -= 1;
  if (pressed["s"] || pressed["arrowdown"]) ay += 1;
  if (pressed["a"] || pressed["arrowleft"]) ax -= 1;
  if (pressed["d"] || pressed["arrowright"]) ax += 1;

  if (G.course) {
    var dx = G.course.x - s.x, dy = G.course.y - s.y;
    var dist = Math.hypot(dx, dy);
    if (dist < 30) G.course = null;
    else { ax += (dx / dist) * 0.9; ay += (dy / dist) * 0.9; }
  }

  var len = Math.hypot(ax, ay);
  s.burning = len > 0.1;
  if (s.burning) {
    ax /= len; ay /= len;
    s.vx += ax * 260 * dt;
    s.vy += ay * 260 * dt;
    s.heading = Math.atan2(ay, ax);
    if (G.fuel > 0) G.fuel = Math.max(0, G.fuel - dt * 2.2);
    if (rand() < 0.6) {
      G.sparks.push({
        x: s.x - Math.cos(s.heading) * 20, y: s.y - Math.sin(s.heading) * 20,
        vx: -Math.cos(s.heading) * 60 + (rand() - 0.5) * 40,
        vy: -Math.sin(s.heading) * 60 + (rand() - 0.5) * 40,
        life: 0.45, color: "#ffb35c",
      });
    }
  }

  s.vx *= Math.pow(0.4, dt);
  s.vy *= Math.pow(0.4, dt);
  s.x = Math.max(SHIP_R, Math.min(MAP_W - SHIP_R, s.x + s.vx * dt));
  s.y = Math.max(SHIP_R, Math.min(MAP_H - SHIP_R, s.y + s.vy * dt));

  SITES.forEach(function (site) {
    if (Math.hypot(s.x - site.x, s.y - site.y) < CHART_DIST) markCharted(site);
  });
  var docked = refuelTick();
  G.banner = (docked && (G.fuel < MAX_FUEL || G.hull < MAX_HULL))
    ? "Docked at " + docked.name + " — refuelling / repairs" : "";

  for (i = 0; i < SALVAGE.length; i++) {
    node = SALVAGE[i];
    if (node.taken) continue;
    node.phase += dt * 3;
    if (Math.hypot(s.x - node.x, s.y - node.y) < PICKUP_DIST + SHIP_R) takeSalvage(node);
  }

  for (i = 0; i < ROCKS.length; i++) {
    rock = ROCKS[i];
    rock.x += rock.vx * dt; rock.y += rock.vy * dt; rock.spin += rock.vspin * dt;
    if (rock.x < rock.r || rock.x > MAP_W - rock.r) rock.vx *= -1;
    if (rock.y < rock.r || rock.y > MAP_H - rock.r) rock.vy *= -1;
    d = Math.hypot(s.x - rock.x, s.y - rock.y);
    if (d < rock.r + SHIP_R) {
      push = (rock.r + SHIP_R - d) || 1;
      nx = (s.x - rock.x) / (d || 1); ny = (s.y - rock.y) / (d || 1);
      s.x += nx * push; s.y += ny * push;
      s.vx = nx * 160; s.vy = ny * 160;
      G.hull = Math.max(0, G.hull - 12);
      G.shake = 10;
      burst(s.x, s.y, "#ff9a5c", 10);
      logLine("Hull hit by an asteroid! Hull " + Math.round(G.hull) + "% — find a station to repair.", "warn");
      rock.vx *= -1; rock.vy *= -1;
      if (G.hull <= 0) {
        G.mode = "lost";
        openPanel("SHIP LOST", "The Kestrel broke apart in the belt. " + G.credits + " credits of salvage were aboard.", "Try again");
      }
    }
  }

  G.sparks = G.sparks.filter(function (p) { return (p.life -= dt) > 0; });
  G.sparks.forEach(function (p) { p.x += p.vx * dt; p.y += p.vy * dt; });
  if (G.scan) {
    G.scan.r += dt * 900;
    if (G.scan.r > SCAN_RANGE) G.scan = null;
  }
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 30);

  recenterCamera();
  maybeWin();
  paintHud();
}

/* ================= drawing ================= */
function paintSky(time) {
  var i, j, st, par, sx, sy, grad;
  ctx.fillStyle = "#04060f";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  for (i = 0; i < CLOUDS.length; i++) {
    sx = CLOUDS[i].x - cam.x; sy = CLOUDS[i].y - cam.y;
    if (sx < -CLOUDS[i].r || sx > VIEW_W + CLOUDS[i].r || sy < -CLOUDS[i].r || sy > VIEW_H + CLOUDS[i].r) continue;
    grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, CLOUDS[i].r);
    grad.addColorStop(0, "rgba(" + CLOUDS[i].color + ",0.20)");
    grad.addColorStop(1, "rgba(" + CLOUDS[i].color + ",0)");
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(sx, sy, CLOUDS[i].r, 0, Math.PI * 2); ctx.fill();
  }
  for (i = 0; i < STARS.length; i++) {
    par = [1, 0.85, 0.7][i];
    for (j = 0; j < STARS[i].length; j++) {
      st = STARS[i][j];
      sx = st.x * par - cam.x * par;
      sy = st.y * par - cam.y * par;
      if (sx < 0 || sx > VIEW_W || sy < 0 || sy > VIEW_H) continue;
      ctx.globalAlpha = 0.45 + 0.35 * Math.sin(time * 1.4 + st.tw);
      ctx.fillStyle = "#dfe9ff";
      ctx.beginPath(); ctx.arc(sx, sy, st.r, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function paintSite(site) {
  var sx = site.x - cam.x, sy = site.y - cam.y, grad, done;
  if (sx < -200 || sx > VIEW_W + 200 || sy < -200 || sy > VIEW_H + 200) return;
  done = !!G.charted[site.id];
  if (site.ringed) {
    ctx.save();
    ctx.translate(sx, sy); ctx.rotate(-0.35);
    ctx.strokeStyle = "rgba(255,200,120,0.5)"; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.ellipse(0, 0, site.r * 1.7, site.r * 0.42, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  grad = ctx.createRadialGradient(sx - site.r * 0.3, sy - site.r * 0.3, site.r * 0.1, sx, sy, site.r);
  grad.addColorStop(0, site.color);
  grad.addColorStop(1, "#0a0f22");
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(sx, sy, site.r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = done ? "rgba(125,255,154,0.9)" : "rgba(140,190,255,0.35)";
  ctx.lineWidth = done ? 2.5 : 1.5;
  ctx.beginPath(); ctx.arc(sx, sy, site.r + 6, 0, Math.PI * 2); ctx.stroke();
  if (site.kind === "station") {
    ctx.strokeStyle = "#ffd76a"; ctx.lineWidth = 3;
    ctx.strokeRect(sx - 18, sy - 18, 36, 36);
    ctx.beginPath(); ctx.moveTo(sx - 26, sy); ctx.lineTo(sx + 26, sy); ctx.stroke();
  }
  ctx.fillStyle = done ? "#d8ffe2" : "#9db8dd";
  ctx.font = "600 15px 'Segoe UI', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(site.name + (done ? " ✓" : ""), sx, sy + site.r + 26);
  if (!done) {
    ctx.fillStyle = "rgba(157,184,221,0.7)";
    ctx.font = "12px 'Segoe UI', Arial, sans-serif";
    ctx.fillText("uncharted — fly closer or scan", sx, sy + site.r + 44);
  }
}

function paintRock(rock) {
  var sx = rock.x - cam.x, sy = rock.y - cam.y, i, ang, rr, px, py;
  if (sx < -60 || sx > VIEW_W + 60 || sy < -60 || sy > VIEW_H + 60) return;
  ctx.save();
  ctx.translate(sx, sy); ctx.rotate(rock.spin);
  ctx.fillStyle = "rgb(" + rock.tone + "," + (rock.tone - 12) + "," + (rock.tone - 30) + ")";
  ctx.beginPath();
  for (i = 0; i < 8; i++) {
    ang = (i / 8) * Math.PI * 2;
    rr = rock.r * (0.82 + 0.18 * Math.sin(i * 2.7 + rock.spin));
    px = Math.cos(ang) * rr; py = Math.sin(ang) * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(200,210,230,0.35)"; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.restore();
}

function paintSalvage(node) {
  var sx, sy, res, pulse;
  if (node.taken) return;
  sx = node.x - cam.x; sy = node.y - cam.y;
  if (sx < -40 || sx > VIEW_W + 40 || sy < -40 || sy > VIEW_H + 40) return;
  res = RESOURCES[node.kind];
  pulse = 1 + 0.18 * Math.sin(node.phase);
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = res.color;
  ctx.shadowColor = res.color; ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.moveTo(sx, sy - 10 * pulse); ctx.lineTo(sx + 7, sy);
  ctx.lineTo(sx, sy + 10 * pulse); ctx.lineTo(sx - 7, sy);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function paintShip(time) {
  var s = G.ship, sx = s.x - cam.x, sy = s.y - cam.y, tx, ty;
  ctx.save();
  ctx.translate(sx, sy); ctx.rotate(s.heading + Math.PI / 2);
  if (s.burning) {
    ctx.fillStyle = "#ffb35c";
    ctx.beginPath();
    ctx.moveTo(-6, 14); ctx.lineTo(0, 30 + Math.sin(time * 30) * 6); ctx.lineTo(6, 14);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = "#8fd8ff";
  ctx.beginPath();
  ctx.moveTo(0, -20); ctx.lineTo(13, 12); ctx.lineTo(6, 8);
  ctx.lineTo(-6, 8); ctx.lineTo(-13, 12);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#04101f";
  ctx.beginPath(); ctx.arc(0, -4, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffd76a";
  ctx.beginPath(); ctx.arc(0, -4, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  if (G.course) {
    tx = G.course.x - cam.x; ty = G.course.y - cam.y;
    ctx.strokeStyle = "rgba(143,216,255,0.8)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(tx, ty, 12 + 3 * Math.sin(time * 5), 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.setLineDash([]);
  }
}

function paintMini() {
  var mw = 220, mh = 150, kx = mw / MAP_W, ky = mh / MAP_H, i, site;
  miniCtx.fillStyle = "rgba(4,10,24,0.9)";
  miniCtx.fillRect(0, 0, mw, mh);
  for (i = 0; i < SITES.length; i++) {
    site = SITES[i];
    miniCtx.fillStyle = G.charted[site.id] ? "#7dff9a" : site.color;
    miniCtx.beginPath();
    miniCtx.arc(site.x * kx, site.y * ky, site.kind === "station" ? 4 : 5, 0, Math.PI * 2);
    miniCtx.fill();
  }
  miniCtx.fillStyle = "#8fd8ff";
  miniCtx.beginPath();
  miniCtx.arc(G.ship.x * kx, G.ship.y * ky, 4, 0, Math.PI * 2);
  miniCtx.fill();
  miniCtx.strokeStyle = "rgba(143,216,255,0.6)";
  miniCtx.strokeRect(cam.x * kx, cam.y * ky, VIEW_W * kx, VIEW_H * ky);
}

function paint(time) {
  var i, p;
  ctx.save();
  if (G.shake > 0) ctx.translate((rand() - 0.5) * G.shake, (rand() - 0.5) * G.shake);
  paintSky(time);
  if (G.scan) {
    ctx.strokeStyle = "rgba(125,255,154," + Math.max(0, 1 - G.scan.r / SCAN_RANGE) + ")";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(G.scan.x - cam.x, G.scan.y - cam.y, G.scan.r, 0, Math.PI * 2); ctx.stroke();
  }
  SITES.forEach(paintSite);
  SALVAGE.forEach(paintSalvage);
  ROCKS.forEach(paintRock);
  for (i = 0; i < G.sparks.length; i++) {
    p = G.sparks[i];
    ctx.globalAlpha = Math.max(0, p.life / 0.7);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x - cam.x, p.y - cam.y, 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  paintShip(time);
  ctx.restore();
  paintMini();
  if (G.banner) {
    ctx.fillStyle = "#ffd76a";
    ctx.font = "600 14px 'Segoe UI', Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(G.banner, VIEW_W / 2, 66);
  }
}

/* ================= screenshot staging (?shot=title|play|discover|win) ================= */
function stageShot(shot) {
  if (shot === "title") {
    G.mode = "title";
    recenterCamera();
    openPanel("SALVAGE RUN", "Eight sites. Three elements. One ship. The long way home starts here.", "Launch the Kestrel");
    return;
  }
  G.mode = "playing";
  closePanel();
  if (shot === "play") {
    G.ship = { x: 2100, y: 900, vx: 40, vy: 10, heading: -0.4, burning: true };
    G.course = { x: 2450, y: 480 };
    G.credits = 315;
    G.hold = { he3: 4, ti: 3, xe: 2 };
    G.fuel = 68; G.hull = 84;
    G.elapsed = 214;
    G.charted = { meridian: true, emberfall: true, rusthold: true };
    logLine("Charted Emberfall — Volcanic world, rich in Helium-3.", "good");
    logLine("Salvaged Helium-3 (+40 cr) — total 315 cr", "good");
    logLine("Course set for Tidepool. Xenon readings ahead.", "");
  } else if (shot === "discover") {
    G.ship = { x: 1100, y: 900, vx: 0, vy: 0, heading: 0.5, burning: false };
    G.scan = { x: 1100, y: 900, r: 300 };
    G.credits = 180;
    G.hold = { he3: 3, ti: 1, xe: 1 };
    G.fuel = 82; G.hull = 100;
    G.elapsed = 96;
    G.charted = { meridian: true, emberfall: true };
    logLine("Scan pulse — Emberfall found!", "good");
    logLine("Charted Emberfall — Volcanic world, rich in Helium-3.", "good");
    logLine("Salvaged Titanium (+25 cr) — total 180 cr", "good");
  } else if (shot === "win") {
    G.ship = { x: 600, y: 1650, vx: 0, vy: 0, heading: -Math.PI / 2, burning: false };
    G.credits = 640;
    G.hold = { he3: 7, ti: 5, xe: 4 };
    G.fuel = 41; G.hull = 72;
    G.elapsed = 486;
    G.charted = {};
    SITES.forEach(function (s) { G.charted[s.id] = true; });
    logLine("Charted Hollow Star — An anomaly that should not be there. Priceless.", "good");
    logLine("All 8 sites charted. Bring 600 credits home to Meridian Gate.", "good");
    logLine("Salvaged Xenon (+60 cr) — total 640 cr", "good");
    G.mode = "won";
    openPanel("MISSION COMPLETE", "The Kestrel is home. 640 credits of salvage, all 8 sites charted in 8:06.", "Fly again");
  }
  recenterCamera();
  paintHud();
}

/* ================= main loop ================= */
var lastTs = 0;
function frame(ts) {
  var time = ts / 1000;
  var dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
  lastTs = ts;
  step(dt);
  paint(time);
  requestAnimationFrame(frame);
}

(function boot() {
  var shot = new URLSearchParams(window.location.search).get("shot");
  if (shot) stageShot(shot);
  else openPanel("SALVAGE RUN", "Eight sites. Three elements. One ship. The long way home starts here.", "Launch the Kestrel");
  recenterCamera();
  paintHud();
  requestAnimationFrame(frame);
})();
