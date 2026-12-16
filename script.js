"use strict";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayText = document.getElementById("overlayText");
const startButton = document.getElementById("startButton");
const restartButton = document.getElementById("restartButton");
const pauseButton = document.getElementById("pauseButton");
const muteButton = document.getElementById("muteButton");
const statusText = document.getElementById("status");
const scoreText = document.getElementById("score");
const healthText = document.getElementById("health");
const W = canvas.width;
const H = canvas.height;
const keys = new Set();
const stars = Array.from({ length: 110 }, () => ({
  x: Math.random() * W, y: Math.random() * H,
  radius: 0.5 + Math.random() * 1.4,
  speed: 12 + Math.random() * 34,
  alpha: 0.25 + Math.random() * 0.7
}));

let player, bullets, enemies, particles;
let state = "ready";
let score = 0;
let spawnTimer = 0;
let fireTimer = 0;
let elapsed = 0;
let lastTime = 0;
let animationId = null;
let muted = false;
let audioContext = null;

function resetGame() {
  player = { x: W / 2, y: H - 67, width: 46, height: 42, speed: 360, health: 3, invulnerable: 0, flash: 0 };
  bullets = [];
  enemies = [];
  particles = [];
  score = 0;
  spawnTimer = 0.8;
  fireTimer = 0;
  elapsed = 0;
  keys.clear();
  updateHud();
}

function updateHud() {
  scoreText.textContent = String(score).padStart(4, "0");
  healthText.textContent = "♥ ".repeat(player.health) + "♡ ".repeat(3 - player.health);
  healthText.setAttribute("aria-label", `${player.health} of 3 health`);
}

function prepareAudio() {
  if (muted) return;
  try {
    const AudioClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioClass) return;
    if (!audioContext) audioContext = new AudioClass();
    if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
  } catch (_) { /* Audio is optional if blocked by the browser. */ }
}

function tone(frequency, duration, type, volume, endFrequency) {
  if (muted || !audioContext || audioContext.state !== "running") return;
  try {
    const now = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  } catch (_) { /* Gameplay continues without sound. */ }
}

function playShot() { tone(760, 0.075, "square", 0.025, 240); }
function playExplosion() { tone(180, 0.23, "sawtooth", 0.065, 45); }
function playDamage() { tone(130, 0.32, "triangle", 0.11, 35); }

function showOverlay(title, message, buttonLabel) {
  overlayTitle.textContent = title;
  overlayText.textContent = message;
  startButton.innerHTML = `${buttonLabel} <span aria-hidden="true">→</span>`;
  overlay.classList.remove("hidden");
}

function startGame() {
  prepareAudio();
  resetGame();
  state = "playing";
  statusText.textContent = "IN FLIGHT";
  pauseButton.disabled = false;
  pauseButton.textContent = "Ⅱ PAUSE";
  overlay.classList.add("hidden");
  lastTime = performance.now();
  if (animationId === null) animationId = requestAnimationFrame(loop);
}

function togglePause() {
  if (state === "playing") {
    state = "paused";
    keys.clear();
    statusText.textContent = "PAUSED";
    pauseButton.textContent = "▶ RESUME";
    showOverlay("PAUSED", "Take a breath. Your ship is waiting.", "RESUME");
  } else if (state === "paused") {
    state = "playing";
    statusText.textContent = "IN FLIGHT";
    pauseButton.textContent = "Ⅱ PAUSE";
    overlay.classList.add("hidden");
    lastTime = performance.now();
    if (animationId === null) animationId = requestAnimationFrame(loop);
  }
}

function gameOver() {
  state = "over";
  keys.clear();
  statusText.textContent = "GAME OVER";
  pauseButton.disabled = true;
  showOverlay("MISSION OVER", `Final score: ${score} points. Ready to fly again?`, "PLAY AGAIN");
}

function spawnEnemy() {
  const size = 34 + Math.random() * 12;
  const speedBonus = Math.min(105, elapsed * 1.2);
  enemies.push({
    x: size / 2 + 12 + Math.random() * (W - size - 24),
    y: -size,
    width: size,
    height: size * 0.8,
    speed: 60 + Math.random() * 32 + speedBonus,
    flash: 0
  });
}

function shoot() {
  bullets.push({ x: player.x, y: player.y - player.height / 2 - 8, width: 6, height: 18, speed: 530 });
  playShot();
}

// Axis-aligned bounding-box intersection for ships and projectiles.
function overlaps(a, b) {
  return Math.abs(a.x - b.x) * 2 < a.width + b.width &&
         Math.abs(a.y - b.y) * 2 < a.height + b.height;
}

function explode(x, y, color, count = 16) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 45 + Math.random() * 155;
    const life = 0.25 + Math.random() * 0.35;
    particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      life, maxLife: life, radius: 1.5 + Math.random() * 3, color });
  }
}

function damagePlayer() {
  if (player.invulnerable > 0) return;
  player.health--;
  player.invulnerable = 1.5;
  player.flash = 0.25;
  explode(player.x, player.y, "#70eaff", 22);
  playDamage();
  updateHud();
  if (player.health <= 0) gameOver();
}

function update(dt) {
  elapsed += dt;
  for (const star of stars) {
    star.y += star.speed * dt;
    if (star.y > H) { star.y = 0; star.x = Math.random() * W; }
  }
  player.invulnerable = Math.max(0, player.invulnerable - dt);
  player.flash = Math.max(0, player.flash - dt);
  const left = keys.has("arrowleft") || keys.has("a");
  const right = keys.has("arrowright") || keys.has("d");
  if (left) player.x -= player.speed * dt;
  if (right) player.x += player.speed * dt;
  player.x = Math.max(player.width / 2 + 6, Math.min(W - player.width / 2 - 6, player.x));

  fireTimer -= dt;
  if (keys.has("space") && fireTimer <= 0) {
    shoot();
    fireTimer = 0.22;
  }
  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawnEnemy();
    const minInterval = Math.max(0.38, 1.1 - elapsed * 0.008);
    spawnTimer = minInterval + Math.random() * 0.55;
  }

  for (const bullet of bullets) bullet.y -= bullet.speed * dt;
  for (const enemy of enemies) {
    enemy.y += enemy.speed * dt;
    enemy.flash = Math.max(0, enemy.flash - dt);
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }

  for (let i = bullets.length - 1; i >= 0; i--) {
    const bullet = bullets[i];
    if (bullet.y + bullet.height / 2 < 0) { bullets.splice(i, 1); continue; }
    for (let j = enemies.length - 1; j >= 0; j--) {
      const enemy = enemies[j];
      if (overlaps(bullet, enemy)) {
        explode(enemy.x, enemy.y, "#ff769c");
        playExplosion();
        enemies.splice(j, 1);
        bullets.splice(i, 1);
        score += 100;
        updateHud();
        break;
      }
    }
  }

  for (let i = enemies.length - 1; i >= 0; i--) {
    const enemy = enemies[i];
    if (overlaps(player, enemy)) {
      // Each colliding enemy disappears; invulnerability prevents rapid health loss.
      explode(enemy.x, enemy.y, "#ff769c", 10);
      enemies.splice(i, 1);
      damagePlayer();
      if (state === "over") return;
    } else if (enemy.y - enemy.height / 2 > H) {
      enemies.splice(i, 1);
    }
  }
}

function drawBackground() {
  ctx.fillStyle = "#050d1f";
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, H * 0.4, 10, W / 2, H * 0.4, W * 0.65);
  glow.addColorStop(0, "rgba(22,48,88,.34)");
  glow.addColorStop(1, "rgba(4,10,24,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  for (const star of stars) {
    ctx.globalAlpha = star.alpha;
    ctx.fillStyle = "#d8efff";
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPlayer() {
  if (player.invulnerable > 0 && Math.floor(player.invulnerable * 12) % 2 === 0) return;
  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.fillStyle = player.flash > 0 ? "#ffffff" : "#26b9de";
  ctx.beginPath();
  ctx.moveTo(0, -25); ctx.lineTo(14, 3); ctx.lineTo(24, 16);
  ctx.lineTo(9, 13); ctx.lineTo(0, 18); ctx.lineTo(-9, 13);
  ctx.lineTo(-24, 16); ctx.lineTo(-14, 3); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#b1f5ff"; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = "#e4fcff";
  ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(6, 5); ctx.lineTo(-6, 5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffb95a";
  ctx.beginPath(); ctx.moveTo(-6, 17); ctx.lineTo(0, 29 + Math.sin(elapsed * 18) * 3); ctx.lineTo(6, 17); ctx.fill();
  ctx.restore();
}

function drawEnemy(enemy) {
  ctx.save();
  ctx.translate(enemy.x, enemy.y);
  const s = enemy.width / 42;
  ctx.scale(s, s);
  ctx.fillStyle = enemy.flash > 0 ? "#ffffff" : "#ef5c83";
  ctx.beginPath();
  ctx.moveTo(0, 19); ctx.lineTo(-13, 2); ctx.lineTo(-23, 5);
  ctx.lineTo(-17, -13); ctx.lineTo(-7, -8); ctx.lineTo(0, -15);
  ctx.lineTo(7, -8); ctx.lineTo(17, -13); ctx.lineTo(23, 5);
  ctx.lineTo(13, 2); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#ffb2c3"; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = "#ffe4a8"; ctx.fillRect(-5, -5, 10, 8);
  ctx.restore();
}

function draw() {
  drawBackground();
  for (const enemy of enemies) drawEnemy(enemy);
  ctx.fillStyle = "#a6f8ff";
  ctx.shadowColor = "#55e8ff";
  ctx.shadowBlur = 14;
  for (const bullet of bullets) ctx.fillRect(bullet.x - 3, bullet.y - 9, 6, 18);
  ctx.shadowBlur = 0;
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  drawPlayer();
}

function loop(now) {
  animationId = null;
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  if (state === "playing") update(dt);
  draw();
  if (state === "playing") animationId = requestAnimationFrame(loop);
}

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (["arrowleft", "arrowright", " ", "a", "d", "p"].includes(key) &&
      (state === "playing" || state === "paused")) event.preventDefault();
  if (key === "p" && !event.repeat) { togglePause(); return; }
  if (state === "playing" && ["arrowleft", "arrowright", " ", "a", "d"].includes(key)) {
    keys.add(key === " " ? "space" : key);
  }
});
window.addEventListener("keyup", (event) => {
  const key = event.key.toLowerCase();
  keys.delete(key === " " ? "space" : key);
});
window.addEventListener("blur", () => {
  keys.clear();
  if (state === "playing") togglePause();
});
startButton.addEventListener("click", () => {
  if (state === "paused") togglePause();
  else startGame();
});
restartButton.addEventListener("click", startGame);
pauseButton.addEventListener("click", togglePause);
muteButton.addEventListener("click", () => {
  muted = !muted;
  muteButton.textContent = muted ? "♪ MUTED" : "♪ SOUND ON";
  muteButton.setAttribute("aria-pressed", String(muted));
  if (!muted) prepareAudio();
});
resetGame();
draw();
