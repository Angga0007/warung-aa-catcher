/* ==========================================================================
   WARUNG AA CATCHER - GAME.JS
   Game arcade tangkap makanan jatuh dengan HTML5 Canvas & Vanilla JavaScript.
   ========================================================================== */

(() => {
  "use strict";

  /* ========================================================================
     1. CONFIG - Semua angka yang bisa diatur ada di sini
     ======================================================================== */
  const CONFIG = {
    // Ukuran logis kanvas (rasio 3:5, cocok untuk HP & Laptop)
    canvasWidth: 480,
    canvasHeight: 800,
    groundY: 755, // Posisi jalan aspal di background_2.png

    // Pemain (Karakter + Keranjang)
    initialLives: 3,
    playerSpeed: 440, // Kecepatan gerak keyboard (piksel/detik)
    playerMargin: 14, // Jarak aman dari tepi kiri/kanan
    charHeight: 112, // Tinggi tampilan karakter
    basketHeight: 62, // Tinggi tampilan keranjang
    basketOverlapY: 20, // Seberapa masuk keranjang ke area tangan karakter
    basketHitboxWidthRatio: 0.82, // Lebar area tangkap (82% dari gambar keranjang)
    basketHitboxHeightRatio: 0.48, // Hanya bagian atas keranjang yang menangkap

    // Benda Jatuh (Item)
    foodHeight: 64, // Tinggi standar makanan
    coinHeight: 50, // Tinggi koin RP (sedikit lebih kecil)
    bombHeight: 62, // Tinggi bom
    itemHitboxRatio: 0.8, // Hitbox 80% agar terasa adil

    // Kesulitan & Level (Level 2)
    baseFallSpeed: 215, // Kecepatan jatuh awal (piksel/detik)
    speedPerLevel: 38, // Tambahan kecepatan setiap naik level
    maxFallSpeed: 540, // Batas maksimal kecepatan jatuh
    baseSpawnInterval: 1.05, // Jeda spawn awal (detik)
    spawnReductionPerLevel: 0.085, // Pengurangan jeda setiap naik level
    minSpawnInterval: 0.38, // Jeda spawn tercepat (detik)
    levelStepScore: 50, // Naik level setiap kelipatan 50 poin

    // Bobot peluang kemunculan item (total = 100)
    // Makanan ~72% (dibagi rata ke 5 makanan), Koin ~8%, Bom ~20%
    spawnWeights: {
      foodTotal: 72,
      coin: 8,
      bomb: 20,
    },

    // Skor
    foodPoints: 10,
    coinPoints: 50,

    // Efek Visual
    shakeDuration: 0.35,
    shakeIntensity: 10,
    flashDuration: 0.25,
    levelBannerDuration: 1.6,
    basketPopDuration: 0.16,

    // Storage Keys
    storageHighScoreKey: "warungAA_highscore",
    storageMuteKey: "warungAA_muted",
    storagePlayerNameKey: "warungAA_playerName",
    maxPlayerNameLength: 20,
    maxLeaderboardScore: 1000000,
  };

  // Daftar definisi aset gambar
  const ASSET_MANIFEST = {
    background: "assets/background_2.png",
    character: "assets/karakter.png",
    basket: "assets/keranjang.png",
    logo: "assets/logo_dan_nama.png",
    mie_ayam: "assets/mie_ayam.png",
    ayam_goreng: "assets/ayam_goreng.png",
    sosis: "assets/sosis.png",
    sandwich: "assets/sandwich.png",
    es_teh: "assets/es_teh.png",
    uang: "assets/uang.png",
    bom: "assets/bom.png",
  };

  const FOOD_KEYS = ["mie_ayam", "ayam_goreng", "sosis", "sandwich", "es_teh"];

  /* ========================================================================
     2. ASSET LOADER - Memuat semua gambar sebelum permainan dimulai
     ======================================================================== */
  const assets = {};

  function preloadAssets(onProgress, onComplete) {
    const entries = Object.entries(ASSET_MANIFEST);
    const total = entries.length;
    let loaded = 0;

    entries.forEach(([key, src]) => {
      const img = new Image();
      const handleDone = () => {
        loaded += 1;
        onProgress(loaded, total);
        if (loaded === total) {
          onComplete();
        }
      };
      img.onload = handleDone;
      img.onerror = () => {
        console.warn("Gagal memuat gambar:", src);
        handleDone();
      };
      img.src = src;
      assets[key] = img;
    });
  }

  // Menghitung lebar proporsional gambar berdasarkan tinggi yang diinginkan
  function getScaledSize(img, targetHeight) {
    if (!img || !img.naturalWidth || !img.naturalHeight) {
      return { width: targetHeight, height: targetHeight };
    }
    const aspect = img.naturalWidth / img.naturalHeight;
    return {
      width: targetHeight * aspect,
      height: targetHeight,
    };
  }

  /* ========================================================================
     3. AUDIO - Efek suara Web Audio API (tanpa file audio eksternal)
     ======================================================================== */
  const AudioManager = {
    ctx: null,
    muted: false,

    init() {
      this.muted = StorageManager.getMuted();
      updateMuteButtonUI();
    },

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    },

    toggleMute() {
      this.muted = !this.muted;
      StorageManager.saveMuted(this.muted);
      updateMuteButtonUI();
    },

    playTone(freq, duration, type = "sine", volume = 0.16, delay = 0, endFreq = null) {
      if (this.muted) return;
      this.ensureContext();
      if (!this.ctx) return;

      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + duration + 0.02);
    },

    playCatchFood() {
      this.playTone(520, 0.09, "triangle", 0.18, 0, 780);
    },

    playCatchCoin() {
      this.playTone(880, 0.1, "sine", 0.16, 0);
      this.playTone(1318.5, 0.18, "sine", 0.18, 0.07);
    },

    playCatchBomb() {
      if (this.muted) return;
      this.ensureContext();
      if (!this.ctx) return;

      // Suara ledakan rendah + noise burst singkat
      this.playTone(140, 0.28, "sawtooth", 0.22, 0, 38);

      const bufferSize = Math.floor(this.ctx.sampleRate * 0.22);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 500;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.25, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.22);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start();
    },

    playMissFood() {
      this.playTone(260, 0.14, "triangle", 0.15, 0, 130);
    },

    playLevelUp() {
      this.playTone(523.25, 0.1, "triangle", 0.15, 0);
      this.playTone(659.25, 0.1, "triangle", 0.15, 0.08);
      this.playTone(783.99, 0.12, "triangle", 0.16, 0.16);
      this.playTone(1046.5, 0.22, "triangle", 0.18, 0.24);
    },

    playGameOver() {
      this.playTone(440, 0.16, "sawtooth", 0.12, 0, 392);
      this.playTone(349.23, 0.16, "sawtooth", 0.12, 0.16, 311);
      this.playTone(293.66, 0.34, "sawtooth", 0.14, 0.32, 196);
    },
  };

  /* ========================================================================
     4. STORAGE - Penyimpanan lokal dengan try/catch agar aman
     ======================================================================== */
  const StorageManager = {
    getHighScore() {
      try {
        const raw = localStorage.getItem(CONFIG.storageHighScoreKey);
        const parsed = Number.parseInt(raw, 10);
        return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
      } catch {
        return 0;
      }
    },

    saveHighScore(score) {
      try {
        localStorage.setItem(CONFIG.storageHighScoreKey, String(score));
      } catch {
        // Abaikan jika localStorage diblokir browser
      }
    },

    getMuted() {
      try {
        return localStorage.getItem(CONFIG.storageMuteKey) === "1";
      } catch {
        return false;
      }
    },

    saveMuted(isMuted) {
      try {
        localStorage.setItem(CONFIG.storageMuteKey, isMuted ? "1" : "0");
      } catch {
        // Abaikan
      }
    },

    getPlayerName() {
      try {
        return localStorage.getItem(CONFIG.storagePlayerNameKey) || "";
      } catch {
        return "";
      }
    },

    savePlayerName(name) {
      try {
        localStorage.setItem(CONFIG.storagePlayerNameKey, name);
      } catch {
        // Abaikan
      }
    },
  };

  /* ========================================================================
     5. INPUT - Keyboard (Panah / A-D) & Sentuh/Drag (Pointer Events)
     ======================================================================== */
  const input = {
    left: false,
    right: false,
    pointerActive: false,
    pointerId: null,
  };

  function clientToCanvasX(clientX) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return state.player.x;
    return (clientX - rect.left) * (CONFIG.canvasWidth / rect.width);
  }

  function clearKeys() {
    input.left = false;
    input.right = false;
    input.pointerActive = false;
    input.pointerId = null;
  }

  function setupInputListeners() {
    window.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        input.left = true;
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        input.right = true;
      } else if (e.key === "p" || e.key === "P") {
        if (state.mode === "PLAYING") {
          pauseGame();
        } else if (state.mode === "PAUSED") {
          resumeGame();
        }
      } else if (e.key === "Enter" || e.key === " ") {
        if (state.mode === "GAME_OVER" && document.activeElement !== els.playerNameInput) {
          e.preventDefault();
          startNewGame();
        }
      }
    });

    window.addEventListener("keyup", (e) => {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        input.left = false;
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        input.right = false;
      }
    });

    window.addEventListener("blur", clearKeys);

    document.addEventListener("visibilitychange", () => {
      clearKeys();
      if (document.hidden && state.mode === "PLAYING") {
        pauseGame();
      }
    });

    // Pointer Events mendukung sentuhan HP maupun drag mouse di laptop
    canvas.addEventListener("pointerdown", (e) => {
      if (state.mode !== "PLAYING") return;
      AudioManager.ensureContext();
      input.pointerActive = true;
      input.pointerId = e.pointerId;
      canvas.setPointerCapture(e.pointerId);
      movePlayerTo(clientToCanvasX(e.clientX));
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!input.pointerActive || e.pointerId !== input.pointerId) return;
      if (state.mode !== "PLAYING") return;
      movePlayerTo(clientToCanvasX(e.clientX));
    });

    const endPointer = (e) => {
      if (e.pointerId === input.pointerId) {
        input.pointerActive = false;
        input.pointerId = null;
      }
    };

    canvas.addEventListener("pointerup", endPointer);
    canvas.addEventListener("pointercancel", endPointer);
  }

  /* ========================================================================
     6. GAME STATE & ENTITIES
     ======================================================================== */
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const state = {
    mode: "LOADING", // LOADING | START | PLAYING | PAUSED | GAME_OVER
    score: 0,
    bestScore: 0,
    isNewRecord: false,
    lives: CONFIG.initialLives,
    level: 1,
    spawnTimer: 0.4,
    items: [],
    particles: [],
    popups: [],
    shakeTimer: 0,
    flashTimer: 0,
    levelBannerTimer: 0,
    basketPopTimer: 0,
    elapsed: 0,
    player: {
      x: CONFIG.canvasWidth / 2,
      charWidth: 80,
      charHeight: CONFIG.charHeight,
      basketWidth: 96,
      basketHeight: CONFIG.basketHeight,
    },
    leaderboard: {
      returnMode: "START",
      submittedThisRun: false,
      lastSubmittedId: null,
    },
  };

  function recalcPlayerDimensions() {
    const charSize = getScaledSize(assets.character, CONFIG.charHeight);
    const basketSize = getScaledSize(assets.basket, CONFIG.basketHeight);
    state.player.charWidth = charSize.width;
    state.player.charHeight = charSize.height;
    state.player.basketWidth = basketSize.width;
    state.player.basketHeight = basketSize.height;
  }

  function movePlayerTo(targetX) {
    const halfWidth = Math.max(state.player.charWidth, state.player.basketWidth) * 0.5;
    const minX = CONFIG.playerMargin + halfWidth;
    const maxX = CONFIG.canvasWidth - CONFIG.playerMargin - halfWidth;
    state.player.x = Math.max(minX, Math.min(maxX, targetX));
  }

  function getBasketRect() {
    const p = state.player;
    const charTopY = CONFIG.groundY - p.charHeight;
    const basketTopY = charTopY - p.basketHeight + CONFIG.basketOverlapY;
    const basketLeftX = p.x - p.basketWidth / 2;

    const hitW = p.basketWidth * CONFIG.basketHitboxWidthRatio;
    const hitH = p.basketHeight * CONFIG.basketHitboxHeightRatio;

    return {
      drawX: basketLeftX,
      drawY: basketTopY,
      charDrawX: p.x - p.charWidth / 2,
      charDrawY: charTopY,
      hitX: p.x - hitW / 2,
      hitY: basketTopY,
      hitW,
      hitH,
    };
  }

  function pickRandomItemType() {
    const roll = Math.random() * 100;
    if (roll < CONFIG.spawnWeights.bomb) {
      return "bom";
    }
    if (roll < CONFIG.spawnWeights.bomb + CONFIG.spawnWeights.coin) {
      return "uang";
    }
    const foodIdx = Math.floor(Math.random() * FOOD_KEYS.length);
    return FOOD_KEYS[foodIdx];
  }

  function spawnItem() {
    const key = pickRandomItemType();
    const isBomb = key === "bom";
    const isCoin = key === "uang";
    const targetH = isCoin
      ? CONFIG.coinHeight
      : isBomb
        ? CONFIG.bombHeight
        : CONFIG.foodHeight;

    const size = getScaledSize(assets[key], targetH);
    const margin = Math.max(26, size.width * 0.5 + 10);
    const x = margin + Math.random() * (CONFIG.canvasWidth - margin * 2);

    state.items.push({
      key,
      kind: isBomb ? "bomb" : isCoin ? "coin" : "food",
      points: isCoin ? CONFIG.coinPoints : isBomb ? 0 : CONFIG.foodPoints,
      x,
      y: -size.height * 0.6,
      width: size.width,
      height: size.height,
      angle: (Math.random() - 0.5) * 0.3,
      rotSpeed: isBomb ? (Math.random() < 0.5 ? -3.4 : 3.4) : (Math.random() - 0.5) * 1.4,
      wobblePhase: Math.random() * Math.PI * 2,
    });
  }

  function spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 60 + Math.random() * 160;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        radius: 3 + Math.random() * 4,
        color,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
      });
    }
  }

  function spawnPopup(x, y, text, color) {
    state.popups.push({
      x,
      y,
      text,
      color,
      life: 0.75,
      maxLife: 0.75,
    });
  }

  function getCurrentDifficulty() {
    const lvl = 1 + Math.floor(state.score / CONFIG.levelStepScore);
    const fallSpeed = Math.min(
      CONFIG.maxFallSpeed,
      CONFIG.baseFallSpeed + (lvl - 1) * CONFIG.speedPerLevel
    );
    const spawnInterval = Math.max(
      CONFIG.minSpawnInterval,
      CONFIG.baseSpawnInterval - (lvl - 1) * CONFIG.spawnReductionPerLevel
    );
    return { level: lvl, fallSpeed, spawnInterval };
  }

  /* ========================================================================
     7. UPDATE - Logika permainan berbasis delta-time (dt)
     ======================================================================== */
  function aabbOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  function update(dt) {
    state.elapsed += dt;
    if (state.mode !== "PLAYING") return;

    // Gerakan pemain lewat keyboard
    let moveDir = 0;
    if (input.left) moveDir -= 1;
    if (input.right) moveDir += 1;
    if (moveDir !== 0) {
      movePlayerTo(state.player.x + moveDir * CONFIG.playerSpeed * dt);
    }

    // Timer efek visual
    if (state.shakeTimer > 0) state.shakeTimer = Math.max(0, state.shakeTimer - dt);
    if (state.flashTimer > 0) state.flashTimer = Math.max(0, state.flashTimer - dt);
    if (state.levelBannerTimer > 0) state.levelBannerTimer = Math.max(0, state.levelBannerTimer - dt);
    if (state.basketPopTimer > 0) state.basketPopTimer = Math.max(0, state.basketPopTimer - dt);

    // Hitung tingkat kesulitan & spawn item baru
    const diff = getCurrentDifficulty();
    if (diff.level > state.level) {
      state.level = diff.level;
      state.levelBannerTimer = CONFIG.levelBannerDuration;
      AudioManager.playLevelUp();
    }

    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawnItem();
      state.spawnTimer = diff.spawnInterval;
    }

    const basket = getBasketRect();

    // Update semua benda jatuh (loop mundur agar penghapusan aman & cepat)
    for (let i = state.items.length - 1; i >= 0; i--) {
      const item = state.items[i];
      item.y += diff.fallSpeed * dt;
      item.angle += item.rotSpeed * dt;
      item.wobblePhase += dt * 4;

      const hitW = item.width * CONFIG.itemHitboxRatio;
      const hitH = item.height * CONFIG.itemHitboxRatio;
      const hitX = item.x - hitW / 2;
      const hitY = item.y - hitH / 2;

      // Cek tabrakan dengan bagian atas keranjang
      if (
        aabbOverlap(
          hitX,
          hitY,
          hitW,
          hitH,
          basket.hitX,
          basket.hitY,
          basket.hitW,
          basket.hitH
        )
      ) {
        if (item.kind === "bomb") {
          state.lives -= 1;
          state.shakeTimer = CONFIG.shakeDuration;
          state.flashTimer = CONFIG.flashDuration;
          spawnParticles(item.x, item.y, "#ef4444", 16);
          spawnPopup(item.x, basket.hitY - 8, "-1 ❤️", "#ef4444");
          AudioManager.playCatchBomb();
        } else {
          state.score += item.points;
          state.basketPopTimer = CONFIG.basketPopDuration;
          const isCoin = item.kind === "coin";
          spawnParticles(
            item.x,
            basket.hitY,
            isCoin ? "#facc15" : "#fb923c",
            isCoin ? 14 : 9
          );
          spawnPopup(
            item.x,
            basket.hitY - 10,
            `+${item.points}`,
            isCoin ? "#eab308" : "#16a34a"
          );
          if (isCoin) {
            AudioManager.playCatchCoin();
          } else {
            AudioManager.playCatchFood();
          }
        }

        state.items.splice(i, 1);

        if (state.lives <= 0) {
          triggerGameOver();
          return;
        }
        continue;
      }

      // Cek jika menyentuh tanah (jalan)
      if (item.y + item.height * 0.4 >= CONFIG.groundY) {
        if (item.kind === "food") {
          state.lives -= 1;
          spawnParticles(item.x, CONFIG.groundY - 4, "#94a3b8", 7);
          spawnPopup(item.x, CONFIG.groundY - 22, "Jatuh! -1 ❤️", "#ef4444");
          AudioManager.playMissFood();
        }
        state.items.splice(i, 1);

        if (state.lives <= 0) {
          triggerGameOver();
          return;
        }
      }
    }

    // Update partikel
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 320 * dt;
      p.life -= dt;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
      }
    }

    // Update teks skor melayang
    for (let i = state.popups.length - 1; i >= 0; i--) {
      const pop = state.popups[i];
      pop.y -= 48 * dt;
      pop.life -= dt;
      if (pop.life <= 0) {
        state.popups.splice(i, 1);
      }
    }
  }

  /* ========================================================================
     8. RENDER - Menggambar latar, pemain, item, efek, dan HUD di kanvas
     ======================================================================== */
  function drawBackgroundCover() {
    const bg = assets.background;
    if (!bg || !bg.complete || !bg.naturalWidth) {
      ctx.fillStyle = "#bae6fd";
      ctx.fillRect(0, 0, CONFIG.canvasWidth, CONFIG.canvasHeight);
      return;
    }

    const scale = Math.max(
      CONFIG.canvasWidth / bg.naturalWidth,
      CONFIG.canvasHeight / bg.naturalHeight
    );
    const drawW = bg.naturalWidth * scale;
    const drawH = bg.naturalHeight * scale;
    const drawX = (CONFIG.canvasWidth - drawW) / 2;
    const drawY = (CONFIG.canvasHeight - drawH) / 2;

    ctx.drawImage(bg, drawX, drawY, drawW, drawH);
  }

  function drawPlayer() {
    const rect = getBasketRect();
    const charImg = assets.character;
    const basketImg = assets.basket;

    // Gambar karakter
    if (charImg && charImg.complete && charImg.naturalWidth) {
      ctx.drawImage(
        charImg,
        rect.charDrawX,
        rect.charDrawY,
        state.player.charWidth,
        state.player.charHeight
      );
    }

    // Gambar keranjang dengan animasi pop saat menangkap makanan
    if (basketImg && basketImg.complete && basketImg.naturalWidth) {
      let scale = 1;
      if (state.basketPopTimer > 0) {
        const t = state.basketPopTimer / CONFIG.basketPopDuration;
        scale = 1 + Math.sin(t * Math.PI) * 0.16;
      }

      const cx = state.player.x;
      const cy = rect.drawY + state.player.basketHeight / 2;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      ctx.drawImage(
        basketImg,
        -state.player.basketWidth / 2,
        -state.player.basketHeight / 2,
        state.player.basketWidth,
        state.player.basketHeight
      );
      ctx.restore();
    }
  }

  function drawItems() {
    for (let i = 0; i < state.items.length; i++) {
      const item = state.items[i];
      const img = assets[item.key];
      if (!img || !img.complete || !img.naturalWidth) continue;

      ctx.save();
      ctx.translate(item.x, item.y);

      if (item.kind === "coin") {
        // Efek kilau & putar horizontal halus untuk koin RP
        const spinScaleX = 0.78 + 0.22 * Math.abs(Math.cos(item.wobblePhase));
        ctx.scale(spinScaleX, 1);
        ctx.shadowColor = "rgba(250, 204, 21, 0.7)";
        ctx.shadowBlur = 12;
      } else {
        ctx.rotate(item.angle);
      }

      ctx.drawImage(img, -item.width / 2, -item.height / 2, item.width, item.height);
      ctx.restore();
    }
  }

  function drawEffects() {
    // Partikel
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Teks skor melayang (+10, +50, -1)
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "700 22px Fredoka, sans-serif";
    for (let i = 0; i < state.popups.length; i++) {
      const pop = state.popups[i];
      ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#ffffff";
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.restore();
  }

  function drawHUD() {
    if (state.mode !== "PLAYING" && state.mode !== "PAUSED") return;

    ctx.save();

    // Panel Skor Kiri Atas + Logo Kecil
    ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
    ctx.strokeStyle = "#fdba74";
    ctx.lineWidth = 2.5;
    roundRect(ctx, 12, 12, 188, 72, 16);
    ctx.fill();
    ctx.stroke();

    const logo = assets.logo;
    if (logo && logo.complete && logo.naturalWidth) {
      const logoSize = getScaledSize(logo, 42);
      ctx.drawImage(logo, 20, 26, logoSize.width, logoSize.height);
    }

    ctx.textAlign = "left";
    ctx.fillStyle = "#ea580c";
    ctx.font = "700 22px Fredoka, sans-serif";
    ctx.fillText(`Skor: ${state.score}`, 68, 38);

    const displayedBest = Math.max(state.bestScore, state.score);
    ctx.fillStyle = "#475569";
    ctx.font = "600 13px Fredoka, sans-serif";
    ctx.fillText(`Terbaik: ${displayedBest}`, 68, 57);

    ctx.fillStyle = "#0284c7";
    ctx.font = "700 13px Fredoka, sans-serif";
    ctx.fillText(`Level ${state.level}`, 68, 75);

    // Panel Nyawa di kanan atas (di sebelah kiri tombol Mute/Pause)
    ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
    ctx.strokeStyle = "#fdba74";
    roundRect(ctx, 250, 12, 124, 40, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.font = "20px sans-serif";
    let hearts = "";
    for (let i = 0; i < CONFIG.initialLives; i++) {
      hearts += i < state.lives ? "❤️" : "🤍";
    }
    ctx.fillText(hearts, 312, 39);

    // Banner "Level Naik!"
    if (state.levelBannerTimer > 0) {
      const alpha = Math.min(1, state.levelBannerTimer / 0.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(249, 115, 22, 0.94)";
      roundRect(ctx, CONFIG.canvasWidth / 2 - 115, 118, 230, 48, 24);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.font = "700 24px Fredoka, sans-serif";
      ctx.fillText(`Level Naik! Lv.${state.level}`, CONFIG.canvasWidth / 2, 150);
      ctx.restore();
    }

    ctx.restore();
  }

  function roundRect(context, x, y, width, height, radius) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.lineTo(x + width - radius, y);
    context.quadraticCurveTo(x + width, y, x + width, y + radius);
    context.lineTo(x + width, y + height - radius);
    context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    context.lineTo(x + radius, y + height);
    context.quadraticCurveTo(x, y + height, x, y + height - radius);
    context.lineTo(x, y + radius);
    context.quadraticCurveTo(x, y, x + radius, y);
    context.closePath();
  }

  function render() {
    ctx.save();

    // Efek guncangan layar saat menangkap bom
    if (state.shakeTimer > 0) {
      const intensity = CONFIG.shakeIntensity * (state.shakeTimer / CONFIG.shakeDuration);
      const dx = (Math.random() * 2 - 1) * intensity;
      const dy = (Math.random() * 2 - 1) * intensity;
      ctx.translate(dx, dy);
    }

    drawBackgroundCover();
    drawItems();
    drawPlayer();
    drawEffects();
    ctx.restore();

    // Kilatan merah saat kena bom
    if (state.flashTimer > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(239, 68, 68, ${0.42 * (state.flashTimer / CONFIG.flashDuration)})`;
      ctx.fillRect(0, 0, CONFIG.canvasWidth, CONFIG.canvasHeight);
      ctx.restore();
    }

    drawHUD();
  }

  /* ========================================================================
     9. UI SCREENS & TRANSISI STATE
     ======================================================================== */
  const els = {
    loadingScreen: document.getElementById("loading-screen"),
    loadingProgress: document.getElementById("loading-progress"),
    loadingBar: document.getElementById("loading-bar"),
    startScreen: document.getElementById("start-screen"),
    startBestScore: document.getElementById("start-best-score"),
    startBtn: document.getElementById("start-btn"),
    startLeaderboardBtn: document.getElementById("start-leaderboard-btn"),
    pauseScreen: document.getElementById("pause-screen"),
    resumeBtn: document.getElementById("resume-btn"),
    pauseRestartBtn: document.getElementById("pause-restart-btn"),
    gameoverScreen: document.getElementById("gameover-screen"),
    newRecordBadge: document.getElementById("new-record-badge"),
    finalScore: document.getElementById("final-score"),
    gameoverBestScore: document.getElementById("gameover-best-score"),
    scoreForm: document.getElementById("score-form"),
    playerNameInput: document.getElementById("player-name-input"),
    submitScoreBtn: document.getElementById("submit-score-btn"),
    submitStatus: document.getElementById("submit-status"),
    restartBtn: document.getElementById("restart-btn"),
    gameoverLeaderboardBtn: document.getElementById("gameover-leaderboard-btn"),
    leaderboardScreen: document.getElementById("leaderboard-screen"),
    leaderboardStatus: document.getElementById("leaderboard-status"),
    leaderboardList: document.getElementById("leaderboard-list"),
    refreshLeaderboardBtn: document.getElementById("refresh-leaderboard-btn"),
    closeLeaderboardBtn: document.getElementById("close-leaderboard-btn"),
    muteBtn: document.getElementById("mute-btn"),
    pauseBtn: document.getElementById("pause-btn"),
  };

  function updateMuteButtonUI() {
    els.muteBtn.textContent = AudioManager.muted ? "🔇" : "🔊";
  }

  function hideAllScreens() {
    els.loadingScreen.classList.add("hidden");
    els.startScreen.classList.add("hidden");
    els.pauseScreen.classList.add("hidden");
    els.gameoverScreen.classList.add("hidden");
    els.leaderboardScreen.classList.add("hidden");
  }

  function showStartScreen() {
    state.mode = "START";
    hideAllScreens();
    els.pauseBtn.classList.add("hidden");
    els.startBestScore.textContent = String(state.bestScore);
    els.startScreen.classList.remove("hidden");
  }

  function startNewGame() {
    AudioManager.ensureContext();
    clearKeys();

    state.mode = "PLAYING";
    state.score = 0;
    state.lives = CONFIG.initialLives;
    state.level = 1;
    state.isNewRecord = false;
    state.spawnTimer = 0.35;
    state.items = [];
    state.particles = [];
    state.popups = [];
    state.shakeTimer = 0;
    state.flashTimer = 0;
    state.levelBannerTimer = 0;
    state.basketPopTimer = 0;
    state.player.x = CONFIG.canvasWidth / 2;

    state.leaderboard.submittedThisRun = false;
    state.leaderboard.lastSubmittedId = null;

    hideAllScreens();
    els.pauseBtn.classList.remove("hidden");
  }

  function pauseGame() {
    if (state.mode !== "PLAYING") return;
    state.mode = "PAUSED";
    clearKeys();
    els.pauseScreen.classList.remove("hidden");
  }

  function resumeGame() {
    if (state.mode !== "PAUSED") return;
    state.mode = "PLAYING";
    els.pauseScreen.classList.add("hidden");
  }

  function triggerGameOver() {
    state.mode = "GAME_OVER";
    clearKeys();
    els.pauseBtn.classList.add("hidden");
    AudioManager.playGameOver();

    if (state.score > state.bestScore) {
      state.bestScore = state.score;
      state.isNewRecord = true;
      StorageManager.saveHighScore(state.bestScore);
    } else {
      state.isNewRecord = false;
    }

    els.finalScore.textContent = String(state.score);
    els.gameoverBestScore.textContent = String(state.bestScore);
    els.newRecordBadge.classList.toggle("hidden", !state.isNewRecord);

    // Reset form pengiriman skor
    els.playerNameInput.value = StorageManager.getPlayerName();
    els.submitScoreBtn.disabled = false;
    els.submitScoreBtn.textContent = "Kirim Skor";
    els.submitStatus.textContent = "";
    els.submitStatus.className = "form-status";

    els.gameoverScreen.classList.remove("hidden");
  }

  /* ========================================================================
     10. LEADERBOARD (SUPABASE REST API)
     ======================================================================== */
  function isSupabaseConfigured() {
    const cfg = window.WARUNG_CONFIG;
    if (!cfg || !cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) return false;
    if (cfg.SUPABASE_URL.includes("YOUR_PROJECT_ID")) return false;
    if (cfg.SUPABASE_ANON_KEY.includes("YOUR_SUPABASE_ANON_KEY")) return false;
    return cfg.SUPABASE_URL.startsWith("https://");
  }

  function getSupabaseHeaders() {
    const key = window.WARUNG_CONFIG.SUPABASE_ANON_KEY;
    return {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    };
  }

  async function submitScoreToSupabase(rawName, score) {
    if (!isSupabaseConfigured()) {
      throw new Error("Papan skor online belum tersedia");
    }

    const cleanName = rawName.trim().slice(0, CONFIG.maxPlayerNameLength);
    if (!cleanName) {
      throw new Error("Nama tidak boleh kosong");
    }

    const clampedScore = Math.max(0, Math.min(CONFIG.maxLeaderboardScore, Math.floor(score)));
    const url = `${window.WARUNG_CONFIG.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/scores`;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        ...getSupabaseHeaders(),
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        player_name: cleanName,
        score: clampedScore,
      }),
    });

    if (!response.ok) {
      throw new Error("Gagal mengirim skor ke server");
    }

    const rows = await response.json();
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
  }

  async function fetchLeaderboardTop10() {
    if (!isSupabaseConfigured()) {
      throw new Error("Papan skor online belum tersedia");
    }

    const baseUrl = window.WARUNG_CONFIG.SUPABASE_URL.replace(/\/$/, "");
    const url = `${baseUrl}/rest/v1/scores?select=id,player_name,score,created_at&order=score.desc,created_at.asc&limit=10`;

    const response = await fetch(url, {
      method: "GET",
      headers: getSupabaseHeaders(),
    });

    if (!response.ok) {
      throw new Error("Gagal memuat papan skor");
    }

    return response.json();
  }

  async function openLeaderboard(returnMode) {
    state.leaderboard.returnMode = returnMode;
    hideAllScreens();
    els.leaderboardScreen.classList.remove("hidden");
    await loadAndRenderLeaderboard();
  }

  async function loadAndRenderLeaderboard() {
    els.leaderboardList.classList.add("hidden");
    els.leaderboardStatus.classList.remove("hidden");
    els.leaderboardStatus.textContent = "Memuat papan skor...";

    if (!isSupabaseConfigured()) {
      els.leaderboardStatus.textContent = "Papan skor online belum tersedia.";
      return;
    }

    try {
      const rows = await fetchLeaderboardTop10();
      if (!rows || rows.length === 0) {
        els.leaderboardStatus.textContent = "Belum ada skor tersimpan. Jadilah yang pertama!";
        return;
      }

      els.leaderboardList.innerHTML = "";
      rows.forEach((entry, index) => {
        const li = document.createElement("li");
        li.className = "leaderboard-item";
        if (
          state.leaderboard.lastSubmittedId !== null &&
          entry.id === state.leaderboard.lastSubmittedId
        ) {
          li.classList.add("highlight");
        }

        const left = document.createElement("div");
        left.className = "lb-left";

        const rank = document.createElement("span");
        rank.className = "lb-rank";
        rank.textContent = `#${index + 1}`;

        const name = document.createElement("span");
        name.className = "lb-name";
        name.textContent = entry.player_name; // Aman dari XSS

        const score = document.createElement("span");
        score.className = "lb-score";
        score.textContent = `${entry.score}`;

        left.appendChild(rank);
        left.appendChild(name);
        li.appendChild(left);
        li.appendChild(score);
        els.leaderboardList.appendChild(li);
      });

      els.leaderboardStatus.classList.add("hidden");
      els.leaderboardList.classList.remove("hidden");
    } catch {
      els.leaderboardStatus.textContent = "Papan skor online belum tersedia.";
    }
  }

  function closeLeaderboard() {
    els.leaderboardScreen.classList.add("hidden");
    if (state.leaderboard.returnMode === "GAME_OVER") {
      els.gameoverScreen.classList.remove("hidden");
    } else {
      els.startScreen.classList.remove("hidden");
    }
  }

  function setupUIListeners() {
    els.muteBtn.addEventListener("click", () => {
      AudioManager.ensureContext();
      AudioManager.toggleMute();
    });

    els.pauseBtn.addEventListener("click", () => {
      if (state.mode === "PLAYING") pauseGame();
      else if (state.mode === "PAUSED") resumeGame();
    });

    els.startBtn.addEventListener("click", startNewGame);
    els.resumeBtn.addEventListener("click", resumeGame);
    els.pauseRestartBtn.addEventListener("click", startNewGame);
    els.restartBtn.addEventListener("click", startNewGame);

    els.startLeaderboardBtn.addEventListener("click", () => openLeaderboard("START"));
    els.gameoverLeaderboardBtn.addEventListener("click", () => openLeaderboard("GAME_OVER"));
    els.refreshLeaderboardBtn.addEventListener("click", loadAndRenderLeaderboard);
    els.closeLeaderboardBtn.addEventListener("click", closeLeaderboard);

    els.scoreForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (state.leaderboard.submittedThisRun) return;

      const trimmedName = els.playerNameInput.value.trim();
      if (!trimmedName) {
        els.submitStatus.textContent = "Isi nama kamu dulu ya!";
        els.submitStatus.className = "form-status error";
        return;
      }

      StorageManager.savePlayerName(trimmedName);
      els.submitScoreBtn.disabled = true;
      els.submitScoreBtn.textContent = "Mengirim...";
      els.submitStatus.textContent = "";
      els.submitStatus.className = "form-status";

      try {
        const inserted = await submitScoreToSupabase(trimmedName, state.score);
        state.leaderboard.submittedThisRun = true;
        if (inserted && inserted.id !== undefined) {
          state.leaderboard.lastSubmittedId = inserted.id;
        }
        els.submitScoreBtn.textContent = "Terkirim ✓";
        els.submitStatus.textContent = "Skor berhasil masuk Papan Skor!";
        els.submitStatus.className = "form-status success";
      } catch (err) {
        els.submitScoreBtn.disabled = false;
        els.submitScoreBtn.textContent = "Kirim Skor";
        els.submitStatus.textContent =
          err && err.message ? err.message : "Gagal mengirim skor.";
        els.submitStatus.className = "form-status error";
      }
    });
  }

  /* ========================================================================
     11. GAME LOOP & INITIALIZATION
     ======================================================================== */
  let lastTimestamp = 0;

  function gameLoop(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    // Batasi dt maksimal 0.05 detik agar tidak lompat saat pindah tab
    const dt = Math.min(0.05, Math.max(0, (timestamp - lastTimestamp) / 1000));
    lastTimestamp = timestamp;

    update(dt);
    render();
    requestAnimationFrame(gameLoop);
  }

  // Hook untuk pengujian otomatis (render_game_to_text & advanceTime)
  window.render_game_to_text = () => {
    const basket = getBasketRect();
    return JSON.stringify({
      coordinateSystem: "origin top-left (0,0), +x right, +y down, logical 480x800",
      mode: state.mode,
      score: state.score,
      bestScore: state.bestScore,
      lives: state.lives,
      level: state.level,
      player: {
        x: Math.round(state.player.x),
        basketHitbox: {
          x: Math.round(basket.hitX),
          y: Math.round(basket.hitY),
          w: Math.round(basket.hitW),
          h: Math.round(basket.hitH),
        },
      },
      items: state.items.map((item) => ({
        key: item.key,
        kind: item.kind,
        x: Math.round(item.x),
        y: Math.round(item.y),
      })),
    });
  };

  window.advanceTime = (ms) => {
    const steps = Math.max(1, Math.round(ms / (1000 / 60)));
    for (let i = 0; i < steps; i++) {
      update(1 / 60);
    }
    render();
  };

  function boot() {
    state.bestScore = StorageManager.getHighScore();
    AudioManager.init();
    setupInputListeners();
    setupUIListeners();

    preloadAssets(
      (loaded, total) => {
        const pct = Math.round((loaded / total) * 100);
        els.loadingProgress.textContent = `Menyiapkan jajanan Warung AA (${pct}%)`;
        els.loadingBar.style.width = `${pct}%`;
      },
      () => {
        recalcPlayerDimensions();
        showStartScreen();
        requestAnimationFrame(gameLoop);
      }
    );
  }

  boot();
})();
