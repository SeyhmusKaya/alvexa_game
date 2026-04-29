import Phaser from "phaser";
import { SoundManager } from "../managers/SoundManager";

/**
 * SplashScene — Premium yukleme ekrani.
 *
 * Gorsel katmanlar (derinlik sirasina gore):
 *  1) Arka plan: derin slate gradient + grid dokusu
 *  2) Radial halo pulse (altin + mavi iki katmanli)
 *  3) Yuzen arka plan taslari (parallax drift)
 *  4) Merkez logo + gradient + shimmer sweep
 *  5) "101 OKEY" alt yazi (stagger reveal)
 *  6) Progress bar (shimmer + glow)
 *  7) Status text (fade transitions)
 *  8) Kilikirim parcacik ozuberi logo cevresinde
 */
export default class SplashScene extends Phaser.Scene {
  private logoText?: Phaser.GameObjects.Text;
  private logoShimmer?: Phaser.GameObjects.Rectangle;
  private logoMaskGraphics?: Phaser.GameObjects.Graphics;
  private subtitleLetters: Phaser.GameObjects.Text[] = [];
  private progressBar?: Phaser.GameObjects.Graphics;
  private progressShimmer?: Phaser.GameObjects.Rectangle;
  private progressText?: Phaser.GameObjects.Text;
  private statusText?: Phaser.GameObjects.Text;
  private hint?: Phaser.GameObjects.Text;
  private floatingTiles: Phaser.GameObjects.Container[] = [];
  private halos: Phaser.GameObjects.Graphics[] = [];

  private readonly TIP_LINES = [
    "İpucu: Yandan aldığın taşla açılış yapmak zorundasın",
    "İpucu: 101 puan veya 5 çift açılış için minimum",
    "İpucu: Taşını sürükle, rakibin serisine uygun ise işlenir",
    "İpucu: Seri açtıktan sonra TAŞLARI İŞLE ile toplu işlem yap",
    "İpucu: GERİ AL ile son hamleni iade et (ceza kuralları uygulanır)",
  ];

  constructor() {
    super("splash");
  }

  preload() {
    this.drawUI();

    // Critical assets
    this.load.image("okey-bg", "/assets/okey-bg.png");
    this.load.image("alvexa-logo", "/assets/logo.png");

    const sm = new SoundManager(this);
    sm.preload();

    this.load.on('progress', (value: number) => this.updateProgress(value));
    this.load.on('fileprogress', (file: any) => {
      if (this.statusText) this.tweenStatusText(this.getStatusLabel(file?.key || ''));
    });
    this.load.on('complete', () => {
      this.tweenStatusText("Hazır!");
      if (this.progressText) this.progressText.setText("100%");
      this.time.delayedCall(500, () => this.goToLobby());
    });
  }

  create() {
    if (this.load.progress === 1) {
      this.goToLobby();
    }
  }

  // ─────────────────────────────────────────────────────────
  private drawUI() {
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = height / 2;

    // 1) Arka plan — coklu gradient + grid
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x0f172a, 0x0f172a, 0x020617, 0x020617, 1);
    bg.fillRect(0, 0, width, height);

    // Grid dokusu (diagonal dots)
    const grid = this.add.graphics();
    grid.fillStyle(0xffffff, 0.025);
    for (let gx = 0; gx < width; gx += 40) {
      for (let gy = 0; gy < height; gy += 40) {
        grid.fillCircle(gx, gy, 1);
      }
    }

    // 2) Radial halos (altin + mavi iki katmanli pulse)
    const haloGold = this.add.graphics();
    haloGold.fillStyle(0xfbbf24, 0.12);
    haloGold.fillCircle(cx, cy - 50, 220);
    this.halos.push(haloGold);
    this.tweens.add({
      targets: haloGold,
      scale: { from: 1, to: 1.15 },
      alpha: { from: 0.6, to: 1 },
      duration: 2200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    const haloBlue = this.add.graphics();
    haloBlue.fillStyle(0x3b82f6, 0.08);
    haloBlue.fillCircle(cx, cy + 80, 280);
    this.halos.push(haloBlue);
    this.tweens.add({
      targets: haloBlue,
      scale: { from: 1.1, to: 1 },
      alpha: { from: 1, to: 0.5 },
      duration: 2800,
      yoyo: true,
      repeat: -1,
      delay: 400,
      ease: 'Sine.InOut',
    });

    // 3) Yuzen arka plan taslari — parallax drift
    this.spawnFloatingTiles(width, height);

    // 4) Merkez logo — ALVEXA (Orbitron-style)
    this.logoText = this.add.text(cx, cy - 80, "ALVEXA", {
      fontSize: "72px",
      fontFamily: "Orbitron, Inter, sans-serif",
      fontStyle: "900",
      color: "#fcd34d",
    }).setOrigin(0.5);
    this.logoText.setStroke('#b45309', 2);
    this.logoText.setShadow(0, 8, 'rgba(251, 191, 36, 0.5)', 22, true, true);

    // Logo giris animasyonu: scale + alpha
    this.logoText.setScale(0.6);
    this.logoText.setAlpha(0);
    this.tweens.add({
      targets: this.logoText,
      scale: 1,
      alpha: 1,
      duration: 700,
      ease: 'Back.Out',
    });

    // Logo shimmer — altin uzerinden kayan beyaz isik
    this.setupLogoShimmer(cx, cy - 80);

    // Logo sonsuz pulse
    this.tweens.add({
      targets: this.logoText,
      scale: 1.04,
      duration: 1800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
      delay: 700,
    });

    // 5) Alt yazi "101 OKEY" — harf-harf reveal
    this.spawnSubtitleLetters(cx, cy - 18);

    // 6) Progress bar
    const barW = Math.min(440, width * 0.55);
    const barH = 10;
    const barX = cx - barW / 2;
    const barY = cy + 70;

    // Arka plan track
    const trackG = this.add.graphics();
    trackG.fillStyle(0x0f172a, 1);
    trackG.fillRoundedRect(barX, barY, barW, barH, 5);
    trackG.lineStyle(1, 0xfbbf24, 0.25);
    trackG.strokeRoundedRect(barX, barY, barW, barH, 5);
    trackG.lineStyle(1, 0xffffff, 0.04);
    trackG.strokeRoundedRect(barX + 1, barY + 1, barW - 2, barH - 2, 4);

    // Dolu kisim (baslangicta bos)
    this.progressBar = this.add.graphics();
    this.progressBar.setData('x', barX);
    this.progressBar.setData('y', barY);
    this.progressBar.setData('w', barW);
    this.progressBar.setData('h', barH);

    // Shimmer overlay — bar uzerinde soldan saga kayan parlak seritcik
    const shimW = 60;
    this.progressShimmer = this.add.rectangle(barX - shimW, barY + barH / 2, shimW, barH - 2, 0xffffff, 0.4)
      .setOrigin(0, 0.5);
    this.tweens.add({
      targets: this.progressShimmer,
      x: barX + barW,
      duration: 1600,
      repeat: -1,
      ease: 'Quadratic.InOut',
    });

    // Status text (yukleniyor mesaji)
    this.statusText = this.add.text(cx, barY + 32, "Başlatılıyor…", {
      fontSize: "14px",
      fontFamily: "Inter, sans-serif",
      fontStyle: "600",
      color: "#cbd5e1",
    }).setOrigin(0.5);
    this.statusText.setAlpha(0);
    this.tweens.add({ targets: this.statusText, alpha: 1, duration: 600, delay: 300 });

    // Yüzde göstergesi (bar üstünde sağda)
    this.progressText = this.add.text(barX + barW, barY - 14, "0%", {
      fontSize: "12px",
      fontFamily: "Inter, sans-serif",
      fontStyle: "800",
      color: "#fcd34d",
    }).setOrigin(1, 1);

    // Alt ipucu satiri — rastgele 1 tanesi, yavas fade rotate
    this.hint = this.add.text(cx, height - 40, this.TIP_LINES[Math.floor(Math.random() * this.TIP_LINES.length)], {
      fontSize: "12px",
      fontFamily: "Inter, sans-serif",
      color: "#94a3b8",
      fontStyle: "500",
    }).setOrigin(0.5);
    this.hint.setAlpha(0);
    this.tweens.add({ targets: this.hint, alpha: 1, duration: 800, delay: 500 });

    // 8) Ornek parcacik ozberi — logo cevresinde yildizcikler
    this.spawnLogoSparkles(cx, cy - 80);
  }

  // ─────────────────────────────────────────────────────────
  private spawnFloatingTiles(width: number, height: number) {
    const tileColors = [0xfbbf24, 0x3b82f6, 0x0f172a, 0xef4444];
    const count = 14;
    for (let i = 0; i < count; i++) {
      const container = this.add.container(
        Phaser.Math.Between(0, width),
        Phaser.Math.Between(-40, height + 40),
      );
      const w = 32;
      const h = 44;
      const color = tileColors[i % tileColors.length];
      const body = this.add.rectangle(0, 0, w, h, 0xf8fafc, 0.12);
      body.setStrokeStyle(1, color, 0.4);
      const stripe = this.add.rectangle(0, -h / 2 + 4, w - 6, 6, color, 0.35);
      container.add([body, stripe]);
      container.setAngle(Phaser.Math.Between(-20, 20));
      container.setAlpha(Phaser.Math.FloatBetween(0.18, 0.42));
      container.setScale(Phaser.Math.FloatBetween(0.55, 1));
      container.setDepth(1);
      this.floatingTiles.push(container);

      // Yukari drift
      const driftDuration = Phaser.Math.Between(12000, 22000);
      this.tweens.add({
        targets: container,
        y: -60,
        duration: driftDuration,
        repeat: -1,
        delay: Phaser.Math.Between(0, driftDuration),
        onRepeat: () => {
          container.setPosition(
            Phaser.Math.Between(0, width),
            height + 40,
          );
        },
      });

      // Hafif sallanma
      this.tweens.add({
        targets: container,
        angle: container.angle + Phaser.Math.Between(-30, 30),
        duration: Phaser.Math.Between(3000, 5000),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    }
  }

  // ─────────────────────────────────────────────────────────
  private setupLogoShimmer(_cx: number, cy: number) {
    // Shimmer: logo'nun üzerinden kayan beyaz ince şerit.
    // Basit yaklaşım: logo bounds içinde ince Rectangle (mix-blend benzeri alpha)
    if (!this.logoText) return;
    const bounds = this.logoText.getBounds();
    const shimW = 24;
    this.logoShimmer = this.add.rectangle(
      bounds.x - shimW, cy, shimW, bounds.height * 1.2, 0xffffff, 0.5,
    ).setOrigin(0, 0.5);
    this.logoShimmer.setBlendMode(Phaser.BlendModes.ADD);
    this.logoShimmer.setDepth((this.logoText.depth || 0) + 1);

    // Clip shimmer'i logo alanina mask ile sinirla
    this.logoMaskGraphics = this.add.graphics();
    this.logoMaskGraphics.fillStyle(0xffffff);
    this.logoMaskGraphics.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);
    this.logoMaskGraphics.setVisible(false);
    const mask = this.logoMaskGraphics.createGeometryMask();
    this.logoShimmer.setMask(mask);

    // Shimmer sweep: 3 saniyede bir soldan saga
    this.tweens.add({
      targets: this.logoShimmer,
      x: bounds.x + bounds.width,
      duration: 1400,
      delay: 1200,
      repeat: -1,
      repeatDelay: 1800,
      ease: 'Quadratic.InOut',
      onRepeat: () => {
        if (this.logoShimmer) this.logoShimmer.x = bounds.x - shimW;
      },
    });
  }

  // ─────────────────────────────────────────────────────────
  private spawnSubtitleLetters(cx: number, cy: number) {
    const word = "1 0 1   O K E Y";
    const letters = word.split('');
    const spacing = 14;
    const startX = cx - (letters.length * spacing) / 2 + spacing / 2;

    letters.forEach((ch, i) => {
      const t = this.add.text(startX + i * spacing, cy, ch, {
        fontSize: "22px",
        fontFamily: "Inter, sans-serif",
        fontStyle: "800",
        color: "#fcd34d",
      }).setOrigin(0.5);
      t.setAlpha(0);
      t.setScale(0.5);
      this.subtitleLetters.push(t);

      this.tweens.add({
        targets: t,
        alpha: 0.95,
        scale: 1,
        y: cy - 4,
        yoyo: true,
        repeat: 0,
        duration: 300,
        delay: 900 + i * 60,
        ease: 'Back.Out',
        onYoyo: () => { t.y = cy; },
      });
    });
  }

  // ─────────────────────────────────────────────────────────
  private spawnLogoSparkles(cx: number, cy: number) {
    // 8 kucuk yildizcik etrafta, rastgele blink
    const count = 8;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const r = 120;
      const sx = cx + Math.cos(angle) * r;
      const sy = cy + Math.sin(angle) * r * 0.4;

      const star = this.add.text(sx, sy, '✦', {
        fontSize: '14px',
        color: '#fde68a',
      }).setOrigin(0.5);
      star.setAlpha(0);

      this.tweens.add({
        targets: star,
        alpha: { from: 0, to: 1 },
        scale: { from: 0.4, to: 1.1 },
        angle: { from: 0, to: 180 },
        duration: Phaser.Math.Between(900, 1600),
        yoyo: true,
        repeat: -1,
        delay: 700 + i * 180,
        ease: 'Sine.InOut',
      });
    }
  }

  // ─────────────────────────────────────────────────────────
  private updateProgress(value: number) {
    if (!this.progressBar || !this.progressText) return;

    const barX = this.progressBar.getData('x');
    const barY = this.progressBar.getData('y');
    const barW = this.progressBar.getData('w');
    const barH = this.progressBar.getData('h');

    this.progressBar.clear();
    // Altin gradient bar — dis katman koyu
    this.progressBar.fillGradientStyle(0xfbbf24, 0xfcd34d, 0xf59e0b, 0xd97706, 1);
    this.progressBar.fillRoundedRect(barX, barY, Math.max(4, barW * value), barH, 5);

    // Ic highlight
    this.progressBar.fillStyle(0xffffff, 0.35);
    this.progressBar.fillRoundedRect(barX + 2, barY + 1, Math.max(2, barW * value - 4), 2, 2);

    this.progressText.setText(`${Math.floor(value * 100)}%`);
  }

  private tweenStatusText(label: string) {
    if (!this.statusText) return;
    // Fade-out → change text → fade-in
    this.tweens.add({
      targets: this.statusText,
      alpha: 0,
      duration: 140,
      ease: 'Quadratic.In',
      onComplete: () => {
        this.statusText!.setText(label);
        this.tweens.add({
          targets: this.statusText,
          alpha: 1,
          duration: 220,
          ease: 'Quadratic.Out',
        });
      },
    });
  }

  private getStatusLabel(key: string): string {
    if (key.startsWith('sfx-')) return "Ses efektleri yükleniyor…";
    if (key === 'okey-bg') return "Oyun masası hazırlanıyor…";
    if (key === 'alvexa-logo') return "Marka kimliği yükleniyor…";
    return "Yükleniyor…";
  }

  private goToLobby() {
    // Gorkemli cikis: logo genisle + solma + gecis
    if (this.logoText) {
      this.tweens.add({
        targets: this.logoText,
        scale: 1.15,
        duration: 280,
        ease: 'Quadratic.Out',
      });
    }
    this.cameras.main.fadeOut(500, 15, 23, 42);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start("lobby");
    });
  }
}
