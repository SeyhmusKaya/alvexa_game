import Phaser from "phaser";

/**
 * TutorialScene — 7-adimlik interaktif ogretici.
 *
 * Tamamen offline, sunucu baglantisi gerektirmez.
 * Her adimda baslik, aciklama metni ve gorsel ogeler gosterilir.
 * "Devam →" ile ilerle, "Cik" ile lobiye don.
 */
export default class TutorialScene extends Phaser.Scene {
  private currentStep = 0;
  private readonly TOTAL_STEPS = 7;

  // Mevcut adimin uygulama nesneleri — adim degisiminde temizlenir
  private stepObjects: Phaser.GameObjects.GameObject[] = [];

  // Sabit UI elemanlari (hep gorunur)
  private headerText!: Phaser.GameObjects.Text;
  private descText!: Phaser.GameObjects.Text;
  private nextBtn!: Phaser.GameObjects.Container;
  private nextBtnLabel!: Phaser.GameObjects.Text;
  private dotsGroup: Phaser.GameObjects.Graphics[] = [];

  // Renk paleti
  private readonly CLR = {
    bg:        0x0f172a,
    panel:     0x1e293b,
    stroke:    0x334155,
    textPri:   '#e2e8f0',
    textSec:   '#94a3b8',
    gold:      0xfbbf24,
    goldStr:   '#fbbf24',
    green:     0x4ade80,
    greenStr:  '#4ade80',
    red:       0xef4444,
    blue:      0x3b82f6,
    black:     0x374151,
    yellow:    0xeab308,
    teal:      0x0f766e,
  };

  // Tile renk haritasi
  private readonly TILE_COLORS: Record<string, number> = {
    red:    0xef4444,
    blue:   0x3b82f6,
    black:  0x374151,
    yellow: 0xeab308,
    joker:  0xfbbf24,
  };

  constructor() {
    super("TutorialScene");
  }

  create() {
    const { width, height } = this.scale;

    // ── Arka plan ──────────────────────────────────────────
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x0f172a, 0x0f172a, 0x020617, 0x020617, 1);
    bg.fillRect(0, 0, width, height);

    // Hafif nokta dokusu
    const grid = this.add.graphics();
    grid.fillStyle(0xffffff, 0.02);
    for (let gx = 0; gx < width; gx += 40) {
      for (let gy = 0; gy < height; gy += 40) {
        grid.fillCircle(gx, gy, 1);
      }
    }

    // ── Ust panel ──────────────────────────────────────────
    const panelH = 110;
    const topPanel = this.add.graphics();
    topPanel.fillStyle(this.CLR.panel, 1);
    topPanel.fillRect(0, 0, width, panelH);
    topPanel.lineStyle(1, this.CLR.stroke, 1);
    topPanel.lineBetween(0, panelH, width, panelH);

    // Baslik
    this.headerText = this.add.text(width / 2, 30, '', {
      fontSize: '22px',
      fontFamily: 'Inter, sans-serif',
      fontStyle: 'bold',
      color: this.CLR.goldStr,
    }).setOrigin(0.5, 0);

    // Aciklama metni — ana icerik alaninin alt kismi
    this.descText = this.add.text(width / 2, height - 130, '', {
      fontSize: '15px',
      fontFamily: 'Inter, sans-serif',
      color: this.CLR.textPri,
      wordWrap: { width: Math.min(700, width - 80) },
      align: 'center',
      lineSpacing: 6,
    }).setOrigin(0.5, 1);

    // ── Ilerleme noktalari ────────────────────────────────
    this.buildProgressDots(width, panelH);

    // ── Alt butonlar ──────────────────────────────────────
    this.buildButton(
      width / 2 - 100, height - 55,
      'Cik', 0x374151, '#94a3b8', () => this.goToLobby()
    );

    this.nextBtn = this.buildButton(
      width / 2 + 100, height - 55,
      'Devam \u2192', this.CLR.teal, '#ffffff', () => this.nextStep()
    );
    this.nextBtnLabel = this.nextBtn.getAt(1) as Phaser.GameObjects.Text;

    // ── Ilk adimi goster ─────────────────────────────────
    this.showStep(0);

    // Kamera fade-in
    this.cameras.main.setAlpha(0);
    this.tweens.add({ targets: this.cameras.main, alpha: 1, duration: 400, ease: 'Quadratic.Out' });
  }

  // ────────────────────────────────────────────────────────
  // Ilerleme noktalari
  // ────────────────────────────────────────────────────────
  private buildProgressDots(width: number, panelH: number) {
    const dotR = 5;
    const gap  = 16;
    const totalW = this.TOTAL_STEPS * dotR * 2 + (this.TOTAL_STEPS - 1) * gap;
    const startX = width / 2 - totalW / 2 + dotR;
    const dotY   = panelH - 22;

    for (let i = 0; i < this.TOTAL_STEPS; i++) {
      const g = this.add.graphics();
      g.setPosition(startX + i * (dotR * 2 + gap), dotY);
      g.setDepth(10);
      this.dotsGroup.push(g);
    }
  }

  private updateDots() {
    const dotR = 5;
    this.dotsGroup.forEach((g, i) => {
      g.clear();
      if (i === this.currentStep) {
        g.fillStyle(this.CLR.gold, 1);
        g.fillCircle(0, 0, dotR + 1);
      } else if (i < this.currentStep) {
        g.fillStyle(this.CLR.green, 1);
        g.fillCircle(0, 0, dotR);
      } else {
        g.fillStyle(this.CLR.stroke, 1);
        g.fillCircle(0, 0, dotR);
      }
    });
  }

  // ────────────────────────────────────────────────────────
  // Adim navigasyonu
  // ────────────────────────────────────────────────────────
  private nextStep() {
    if (this.currentStep >= this.TOTAL_STEPS - 1) {
      this.goToLobby();
      return;
    }
    this.currentStep++;
    this.showStep(this.currentStep);
  }

  private showStep(index: number) {
    // Mevcut adim nesnelerini temizle
    this.clearStepObjects();
    this.currentStep = index;
    this.updateDots();

    // Son adimda butonu degistir
    if (this.nextBtnLabel) {
      this.nextBtnLabel.setText(index === this.TOTAL_STEPS - 1 ? 'Oyuna Basla!' : 'Devam \u2192');
    }

    // Adim iceriklerini ciz
    const steps: (() => void)[] = [
      () => this.drawStep1(),
      () => this.drawStep2(),
      () => this.drawStep3(),
      () => this.drawStep4(),
      () => this.drawStep5(),
      () => this.drawStep6(),
      () => this.drawStep7(),
    ];

    if (steps[index]) steps[index]();
  }

  private clearStepObjects() {
    for (const obj of this.stepObjects) {
      if (obj && (obj as Phaser.GameObjects.GameObject).active) {
        obj.destroy();
      }
    }
    this.stepObjects = [];
  }

  // ────────────────────────────────────────────────────────
  // Adim 1 — Hos Geldin
  // ────────────────────────────────────────────────────────
  private drawStep1() {
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = (height - 110) / 2 + 110;

    this.headerText.setText('Adim 1/7 \u2014 Hos Geldin!');

    // Buyuk ALVEXA / OKEY 101 basligı
    const titleBig = this.add.text(cx, cy - 100, 'OKEY 101', {
      fontSize: '52px',
      fontFamily: 'Inter, sans-serif',
      fontStyle: '900',
      color: this.CLR.goldStr,
    }).setOrigin(0.5);
    titleBig.setShadow(0, 4, 'rgba(251,191,36,0.5)', 16, true, true);
    this.stepObjects.push(titleBig);

    // Alt yazi
    const sub = this.add.text(cx, cy - 40, 'Rehbere Hosgeldin', {
      fontSize: '18px',
      fontFamily: 'Inter, sans-serif',
      color: '#94a3b8',
    }).setOrigin(0.5);
    this.stepObjects.push(sub);

    // 3x3 dekoratif tas griidi
    const colors = ['red','blue','black','yellow','red','blue','black','yellow','red'];
    const values = [5, 7, 3, 11, 9, 4, 8, 6, 12];
    const gridStartX = cx - 90;
    const gridStartY = cy + 20;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const i = row * 3 + col;
        const tx = gridStartX + col * 65;
        const ty = gridStartY + row * 80;
        this.drawTile(tx, ty, colors[i], values[i]);
      }
    }

    this.descText.setText(
      'Bu rehber, 101 Okey\'in temel kurallarini ogretecek.\n' +
      '7 kisaca adimda oyunu ogrenip hemen masaya oturabilirsin!'
    );
  }

  // ────────────────────────────────────────────────────────
  // Adim 2 — Taslari Tani
  // ────────────────────────────────────────────────────────
  private drawStep2() {
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = (height - 110) / 2 + 110;

    this.headerText.setText('Adim 2/7 \u2014 Taslari Tani');

    // 4 renkli tas satiri
    const tileData = [
      { color: 'red',    value: 5,  label: 'Kirmizi' },
      { color: 'blue',   value: 7,  label: 'Mavi'    },
      { color: 'black',  value: 3,  label: 'Siyah'   },
      { color: 'yellow', value: 11, label: 'Sari'    },
    ];

    const spacing = 80;
    const startX  = cx - (tileData.length - 1) * spacing / 2;

    tileData.forEach((td, i) => {
      const tx = startX + i * spacing;
      this.drawTile(tx, cy - 50, td.color, td.value, td.label);
    });

    // Panel bilgi kutusu
    const panelW = Math.min(560, width - 80);
    const panelX = cx - panelW / 2;
    const panelY = cy + 50;
    const panel = this.add.graphics();
    panel.fillStyle(this.CLR.panel, 1);
    panel.fillRoundedRect(panelX, panelY, panelW, 70, 10);
    panel.lineStyle(1, this.CLR.stroke, 1);
    panel.strokeRoundedRect(panelX, panelY, panelW, 70, 10);
    this.stepObjects.push(panel);

    const infoLines = [
      { icon: '🎴', text: '4 renk \u00d7 13 deger \u00d7 2 set = 104 normal tas' },
      { icon: '🃏', text: '+ 2 sahte okey = toplam 106 tas' },
    ];
    infoLines.forEach((line, i) => {
      const t = this.add.text(cx, panelY + 18 + i * 26, `${line.icon}  ${line.text}`, {
        fontSize: '14px',
        fontFamily: 'Inter, sans-serif',
        color: this.CLR.textPri,
      }).setOrigin(0.5);
      this.stepObjects.push(t);
    });

    this.descText.setText(
      '4 renk var: Kirmizi, Mavi, Siyah, Sari.\n' +
      'Her renkten 1-13 arasi degerler, 2\'ser set halinde. Bayi oyuncusu 22 tas alir, digerleri 21 tas.'
    );
  }

  // ────────────────────────────────────────────────────────
  // Adim 3 — Gosterge ve Joker
  // ────────────────────────────────────────────────────────
  private drawStep3() {
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = (height - 110) / 2 + 110;

    this.headerText.setText('Adim 3/7 \u2014 Gosterge ve Joker');

    // Gosterge tasi
    const gostX = cx - 130;
    this.drawTile(gostX, cy - 50, 'red', 6);
    const gostLabel = this.add.text(gostX, cy + 10, 'GOSTERGE', {
      fontSize: '11px', fontFamily: 'Inter, sans-serif',
      fontStyle: 'bold', color: this.CLR.textSec,
    }).setOrigin(0.5);
    this.stepObjects.push(gostLabel);

    // Ok
    const arrowG = this.add.graphics();
    arrowG.lineStyle(3, this.CLR.gold, 1);
    arrowG.lineBetween(gostX + 35, cy - 50, cx - 20, cy - 50);
    arrowG.fillStyle(this.CLR.gold, 1);
    arrowG.fillTriangle(cx - 15, cy - 50, cx - 25, cy - 55, cx - 25, cy - 45);
    this.stepObjects.push(arrowG);

    // Joker tasi (golden glow)
    const jokerX = cx + 10;
    this.drawTileWithGlow(jokerX, cy - 50, 'red', 7, this.CLR.gold);
    const jokerLabel = this.add.text(jokerX, cy + 10, 'JOKER (OKEY)', {
      fontSize: '11px', fontFamily: 'Inter, sans-serif',
      fontStyle: 'bold', color: this.CLR.goldStr,
    }).setOrigin(0.5);
    this.stepObjects.push(jokerLabel);

    // Sahte okey tasi (joker rengi + sari cerceve)
    const sahteX = cx + 130;
    this.drawTileWithGlow(sahteX, cy - 50, 'joker', 0, 0xfef08a, true);
    const sahteLabel = this.add.text(sahteX, cy + 10, 'SAHTE OKEY', {
      fontSize: '11px', fontFamily: 'Inter, sans-serif',
      fontStyle: 'bold', color: '#fef08a',
    }).setOrigin(0.5);
    this.stepObjects.push(sahteLabel);

    // Kural kutusu
    const panelW = Math.min(560, width - 80);
    const panelX = cx - panelW / 2;
    const panelY = cy + 30;
    const infoPanel = this.add.graphics();
    infoPanel.fillStyle(this.CLR.panel, 1);
    infoPanel.fillRoundedRect(panelX, panelY, panelW, 55, 10);
    infoPanel.lineStyle(1, 0xfbbf24, 0.4);
    infoPanel.strokeRoundedRect(panelX, panelY, panelW, 55, 10);
    this.stepObjects.push(infoPanel);

    const ruleText = this.add.text(cx, panelY + 14, 'Kural: Gosteri tasi + 1 = Joker. (13 ise 1 e doner)\nSahte okey her zaman joker gibi davranir — 2 adet vardir.', {
      fontSize: '13px', fontFamily: 'Inter, sans-serif',
      color: this.CLR.textPri, align: 'center',
      wordWrap: { width: panelW - 30 }, lineSpacing: 4,
    }).setOrigin(0.5, 0);
    this.stepObjects.push(ruleText);

    this.descText.setText(
      'Gosterge tasi acik sekilde ortada durur.\n' +
      'Joker herhangi bir tasin yerine gecebilir — en guclu tas!'
    );
  }

  // ────────────────────────────────────────────────────────
  // Adim 4 — Seri Acma
  // ────────────────────────────────────────────────────────
  private drawStep4() {
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = (height - 110) / 2 + 110;

    this.headerText.setText('Adim 4/7 \u2014 Seri Acma');

    // Run ornek: kirmizi 4-5-6
    const runLabel = this.add.text(cx - 140, cy - 115, 'SERI (Run) — Ayni renk, ardisik degerler:', {
      fontSize: '13px', fontFamily: 'Inter, sans-serif',
      fontStyle: 'bold', color: this.CLR.textSec,
    }).setOrigin(0, 0);
    this.stepObjects.push(runLabel);

    const runTiles = [
      { color: 'red', value: 4 },
      { color: 'red', value: 5 },
      { color: 'red', value: 6 },
    ];
    runTiles.forEach((td, i) => {
      this.drawTile(cx - 90 + i * 65, cy - 70, td.color, td.value);
    });

    // Yesil tik
    const tick1 = this.add.text(cx + 130, cy - 70, '\u2713', {
      fontSize: '28px', fontFamily: 'Inter, sans-serif',
      color: this.CLR.greenStr,
    }).setOrigin(0.5);
    this.stepObjects.push(tick1);

    // Group ornek: mavi/kirmizi/siyah 8
    const groupLabel = this.add.text(cx - 140, cy + 20, 'GRUP (Group) — Ayni deger, farkli renkler:', {
      fontSize: '13px', fontFamily: 'Inter, sans-serif',
      fontStyle: 'bold', color: this.CLR.textSec,
    }).setOrigin(0, 0);
    this.stepObjects.push(groupLabel);

    const groupTiles = [
      { color: 'blue',   value: 8 },
      { color: 'red',    value: 8 },
      { color: 'black',  value: 8 },
    ];
    groupTiles.forEach((td, i) => {
      this.drawTile(cx - 90 + i * 65, cy + 70, td.color, td.value);
    });

    const tick2 = this.add.text(cx + 130, cy + 70, '\u2713', {
      fontSize: '28px', fontFamily: 'Inter, sans-serif',
      color: this.CLR.greenStr,
    }).setOrigin(0.5);
    this.stepObjects.push(tick2);

    this.descText.setText(
      'Minimum 101 puan toplayarak seri acabilirsin. En az 3 taslik setler gereklidir.\n' +
      'Alternatif: minimum 5 cift ile cift acilisi yapabilirsin (seri ya da cift — sadece birini sec).'
    );
  }

  // ────────────────────────────────────────────────────────
  // Adim 5 — Tas Cekme ve Atma
  // ────────────────────────────────────────────────────────
  private drawStep5() {
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = (height - 110) / 2 + 110;

    this.headerText.setText('Adim 5/7 \u2014 Tas Cekme ve Atma');

    // Deste dikdortgeni
    const deckX = cx - 120;
    const deckY = cy - 50;
    const deckG = this.add.graphics();
    deckG.fillStyle(this.CLR.panel, 1);
    deckG.fillRoundedRect(deckX - 35, deckY - 50, 70, 100, 10);
    deckG.lineStyle(2, this.CLR.gold, 0.8);
    deckG.strokeRoundedRect(deckX - 35, deckY - 50, 70, 100, 10);
    this.stepObjects.push(deckG);

    const deckTxt = this.add.text(deckX, deckY, 'DESTE', {
      fontSize: '13px', fontFamily: 'Inter, sans-serif',
      fontStyle: 'bold', color: this.CLR.goldStr,
    }).setOrigin(0.5);
    this.stepObjects.push(deckTxt);

    const deckCount = this.add.text(deckX, deckY + 22, '84 tas', {
      fontSize: '11px', fontFamily: 'Inter, sans-serif',
      color: this.CLR.textSec,
    }).setOrigin(0.5);
    this.stepObjects.push(deckCount);

    // Ok: deste → el
    const arrowDraw = this.add.graphics();
    arrowDraw.lineStyle(3, this.CLR.green, 1);
    arrowDraw.lineBetween(deckX + 40, deckY, cx + 10, deckY);
    arrowDraw.fillStyle(this.CLR.green, 1);
    arrowDraw.fillTriangle(cx + 16, deckY, cx + 5, deckY - 6, cx + 5, deckY + 6);
    this.stepObjects.push(arrowDraw);

    // El (kucuk tas gosterimi)
    this.drawTile(cx + 60, deckY, 'blue', 9);

    const drawLabel = this.add.text(cx + 60, deckY + 45, 'CEK', {
      fontSize: '12px', fontFamily: 'Inter, sans-serif',
      fontStyle: 'bold', color: this.CLR.greenStr,
    }).setOrigin(0.5);
    this.stepObjects.push(drawLabel);

    // Atik yigini
    const discardX = cx + 60;
    const discardY = cy + 70;

    const arrowDiscard = this.add.graphics();
    arrowDiscard.lineStyle(3, this.CLR.red, 0.9);
    arrowDiscard.lineBetween(discardX, deckY + 45, discardX, discardY - 20);
    arrowDiscard.fillStyle(this.CLR.red, 1);
    arrowDiscard.fillTriangle(discardX, discardY - 14, discardX - 6, discardY - 25, discardX + 6, discardY - 25);
    this.stepObjects.push(arrowDiscard);

    const discardG = this.add.graphics();
    discardG.fillStyle(0x374151, 1);
    discardG.fillRoundedRect(discardX - 30, discardY - 10, 60, 80, 8);
    discardG.lineStyle(2, this.CLR.red, 0.7);
    discardG.strokeRoundedRect(discardX - 30, discardY - 10, 60, 80, 8);
    this.stepObjects.push(discardG);

    const discardTxt = this.add.text(discardX, discardY + 30, 'ATIK', {
      fontSize: '12px', fontFamily: 'Inter, sans-serif',
      fontStyle: 'bold', color: '#ef4444',
    }).setOrigin(0.5);
    this.stepObjects.push(discardTxt);

    // Tur bilgisi kutusu
    const infoPanelW = Math.min(500, width - 80);
    const infoPanelX = cx - infoPanelW / 2;
    const infoPanelY = cy - 120;
    const turPanel = this.add.graphics();
    turPanel.fillStyle(this.CLR.panel, 1);
    turPanel.fillRoundedRect(infoPanelX - 10, infoPanelY, 160, 52, 8);
    turPanel.lineStyle(1, this.CLR.stroke, 1);
    turPanel.strokeRoundedRect(infoPanelX - 10, infoPanelY, 160, 52, 8);
    this.stepObjects.push(turPanel);

    const turTxt = this.add.text(infoPanelX + 70, infoPanelY + 14, '20 saniye tur suresi\n+15sn seri acinca bonus', {
      fontSize: '12px', fontFamily: 'Inter, sans-serif',
      color: this.CLR.textPri, align: 'center', lineSpacing: 4,
    }).setOrigin(0.5, 0);
    this.stepObjects.push(turTxt);

    this.descText.setText(
      'Her turda desteden 1 tas cek, ardindan 1 tas at. Sira siradaki oyuncuya gecer.\n' +
      'Tur suresi 20 saniyedir. Seri actiginizda +15 saniye bonus kazanirsiniz.'
    );
  }

  // ────────────────────────────────────────────────────────
  // Adim 6 — Sol Oyuncudan Alma (Pick Discard)
  // ────────────────────────────────────────────────────────
  private drawStep6() {
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = (height - 110) / 2 + 110;

    this.headerText.setText('Adim 6/7 \u2014 Sol Oyuncudan Alma');

    // Sol oyuncu atik yigini
    const leftX = cx - 130;
    const leftY = cy - 40;

    const leftPile = this.add.graphics();
    leftPile.fillStyle(0x1e3a5f, 1);
    leftPile.fillRoundedRect(leftX - 35, leftY - 50, 70, 100, 8);
    leftPile.lineStyle(2, this.CLR.blue, 0.8);
    leftPile.strokeRoundedRect(leftX - 35, leftY - 50, 70, 100, 8);
    this.stepObjects.push(leftPile);

    const leftPlayerLabel = this.add.text(leftX, leftY - 65, 'SOL OYUNCU', {
      fontSize: '11px', fontFamily: 'Inter, sans-serif',
      color: '#60a5fa',
    }).setOrigin(0.5);
    this.stepObjects.push(leftPlayerLabel);

    // Ustteki tas (alinabilir)
    this.drawTile(leftX, leftY, 'yellow', 9);

    // Parlama efekti (vurgulanmis)
    const glowG = this.add.graphics();
    glowG.lineStyle(3, this.CLR.gold, 0.8);
    glowG.strokeRoundedRect(leftX - 28, leftY - 38, 56, 76, 9);
    this.stepObjects.push(glowG);

    this.tweens.add({
      targets: glowG,
      alpha: { from: 0.3, to: 1 },
      duration: 800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    // Ok: sol atik → el
    const arrowG = this.add.graphics();
    arrowG.lineStyle(3, this.CLR.gold, 1);
    arrowG.lineBetween(leftX + 35, leftY, cx + 10, leftY);
    arrowG.fillStyle(this.CLR.gold, 1);
    arrowG.fillTriangle(cx + 17, leftY, cx + 6, leftY - 6, cx + 6, leftY + 6);
    this.stepObjects.push(arrowG);

    // El istakasi (kucuk gosterim)
    const rackG = this.add.graphics();
    rackG.fillStyle(this.CLR.panel, 1);
    rackG.fillRoundedRect(cx + 20, leftY - 40, 130, 80, 8);
    rackG.lineStyle(1, this.CLR.stroke, 1);
    rackG.strokeRoundedRect(cx + 20, leftY - 40, 130, 80, 8);
    this.stepObjects.push(rackG);

    const rackLabel = this.add.text(cx + 85, leftY - 50, 'SENIN ISTACAN', {
      fontSize: '11px', fontFamily: 'Inter, sans-serif', color: this.CLR.textSec,
    }).setOrigin(0.5);
    this.stepObjects.push(rackLabel);

    // Kucuk taslar istakada
    const smallTiles = [
      { c: 'blue', v: 3 }, { c: 'red', v: 7 }, { c: 'black', v: 5 },
    ];
    smallTiles.forEach((td, i) => {
      const g2 = this.add.graphics();
      const tc = this.TILE_COLORS[td.c] ?? 0x666666;
      g2.fillStyle(tc, 1);
      g2.fillRoundedRect(cx + 28 + i * 38, leftY - 28, 30, 56, 5);
      g2.lineStyle(1, 0xffffff, 0.2);
      g2.strokeRoundedRect(cx + 28 + i * 38, leftY - 28, 30, 56, 5);
      this.stepObjects.push(g2);
      const vt = this.add.text(cx + 43 + i * 38, leftY, String(td.v), {
        fontSize: '14px', fontFamily: 'Inter, sans-serif',
        fontStyle: 'bold', color: '#ffffff',
      }).setOrigin(0.5);
      this.stepObjects.push(vt);
    });

    // Kural kutulari
    const rules = [
      { icon: '\u2714', text: 'Alabilirsin: Sol oyuncunun son attigi tasi al', color: this.CLR.greenStr },
      { icon: '\u21ba', text: 'Geri birakabilirsin: Ceza yok — tekrar desteden cekmen gerekir', color: '#60a5fa' },
    ];
    rules.forEach((r, i) => {
      const ry = cy + 60 + i * 36;
      const rPanel = this.add.graphics();
      const panW = Math.min(480, width - 80);
      rPanel.fillStyle(this.CLR.panel, 1);
      rPanel.fillRoundedRect(cx - panW / 2, ry, panW, 30, 6);
      rPanel.lineStyle(1, this.CLR.stroke, 0.8);
      rPanel.strokeRoundedRect(cx - panW / 2, ry, panW, 30, 6);
      this.stepObjects.push(rPanel);

      const rText = this.add.text(cx, ry + 15, `${r.icon}  ${r.text}`, {
        fontSize: '13px', fontFamily: 'Inter, sans-serif', color: r.color,
      }).setOrigin(0.5);
      this.stepObjects.push(rText);
    });

    this.descText.setText(
      'Her tur basinda sol oyuncunun attigi son tasi gorebilirsin.\n' +
      'Alip elinizi acabilir ya da istamiyorsan geri birakabilirsin — herhangi bir ceza uygulanmaz.'
    );
  }

  // ────────────────────────────────────────────────────────
  // Adim 7 — Oyunu Bitirme
  // ────────────────────────────────────────────────────────
  private drawStep7() {
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = (height - 110) / 2 + 110;

    this.headerText.setText('Adim 7/7 \u2014 Oyunu Bitirme');

    // Kazanma metni
    const winText = this.add.text(cx, cy - 120, 'KAZANDIN!', {
      fontSize: '44px',
      fontFamily: 'Inter, sans-serif',
      fontStyle: '900',
      color: this.CLR.goldStr,
    }).setOrigin(0.5);
    winText.setShadow(0, 4, 'rgba(251,191,36,0.6)', 20, true, true);
    winText.setScale(0);
    this.tweens.add({
      targets: winText,
      scale: 1,
      duration: 500,
      ease: 'Back.Out',
    });
    this.stepObjects.push(winText);

    // Bonus rozeti
    const bonusG = this.add.graphics();
    bonusG.fillStyle(0x14532d, 1);
    bonusG.fillRoundedRect(cx - 80, cy - 80, 160, 40, 20);
    bonusG.lineStyle(2, this.CLR.green, 0.9);
    bonusG.strokeRoundedRect(cx - 80, cy - 80, 160, 40, 20);
    this.stepObjects.push(bonusG);

    const bonusText = this.add.text(cx, cy - 60, '-101 Puan Bonusu!', {
      fontSize: '16px', fontFamily: 'Inter, sans-serif',
      fontStyle: 'bold', color: this.CLR.greenStr,
    }).setOrigin(0.5);
    this.stepObjects.push(bonusText);

    // Bitis eli gosterimi
    const finishTiles = [
      { c: 'red',    v: 4 }, { c: 'red',    v: 5 }, { c: 'red',    v: 6 },
      { c: 'blue',   v: 8 }, { c: 'red',    v: 8 }, { c: 'black',  v: 8 },
    ];
    const ftStartX = cx - (finishTiles.length - 1) * 55 / 2;
    finishTiles.forEach((td, i) => {
      this.drawTile(ftStartX + i * 55, cy + 30, td.c, td.v);
    });

    // Son tas atma OK ikonlu
    const lastTileG = this.add.graphics();
    const lastTileX = cx + finishTiles.length * 55 / 2 + 15;
    lastTileG.fillStyle(this.CLR.red, 0.25);
    lastTileG.fillRoundedRect(lastTileX - 25, cy + 30 - 35, 50, 70, 8);
    lastTileG.lineStyle(2, this.CLR.red, 0.8);
    lastTileG.strokeRoundedRect(lastTileX - 25, cy + 30 - 35, 50, 70, 8);
    this.stepObjects.push(lastTileG);

    const throwTxt = this.add.text(lastTileX, cy + 30, 'AT!', {
      fontSize: '16px', fontFamily: 'Inter, sans-serif',
      fontStyle: 'bold', color: '#ef4444',
    }).setOrigin(0.5);
    this.stepObjects.push(throwTxt);

    // Konfeti parcaciklari
    this.spawnConfetti(cx, cy - 90);

    // Kazanma kurali
    const ruleW = Math.min(520, width - 80);
    const ruleX = cx - ruleW / 2;
    const ruleY = cy + 100;
    const ruleG = this.add.graphics();
    ruleG.fillStyle(0x0c4a1c, 1);
    ruleG.fillRoundedRect(ruleX, ruleY, ruleW, 40, 8);
    ruleG.lineStyle(1, this.CLR.green, 0.6);
    ruleG.strokeRoundedRect(ruleX, ruleY, ruleW, 40, 8);
    this.stepObjects.push(ruleG);

    const ruleText = this.add.text(cx, ruleY + 20, 'Tum taslari gecerli set/ciftlere yerleştirip son tasi atarsan kazanirsin!', {
      fontSize: '13px', fontFamily: 'Inter, sans-serif',
      color: this.CLR.greenStr, align: 'center',
      wordWrap: { width: ruleW - 30 },
    }).setOrigin(0.5);
    this.stepObjects.push(ruleText);

    this.descText.setText(
      'Artik oyuna hazirsin! Lobide bir masaya katil ya da yeni masa olustur.\n' +
      'Kazananin puani -101 olur — en dusuk puan kazanir. Basarilar!'
    );
  }

  // ────────────────────────────────────────────────────────
  // Yardimci: Konfeti efekti
  // ────────────────────────────────────────────────────────
  private spawnConfetti(cx: number, cy: number) {
    const colors = [0xfbbf24, 0x4ade80, 0xef4444, 0x60a5fa, 0xa855f7, 0xf472b6];
    for (let i = 0; i < 20; i++) {
      const g = this.add.graphics();
      const c = colors[i % colors.length];
      g.fillStyle(c, 1);
      const size = Phaser.Math.Between(4, 8);
      g.fillRect(-size / 2, -size / 2, size, size);
      g.setPosition(cx + Phaser.Math.Between(-80, 80), cy);
      g.setAngle(Phaser.Math.Between(0, 360));
      g.setAlpha(0);
      this.stepObjects.push(g);

      this.tweens.add({
        targets: g,
        y: cy + Phaser.Math.Between(60, 180),
        x: g.x + Phaser.Math.Between(-50, 50),
        angle: g.angle + Phaser.Math.Between(90, 360),
        alpha: { from: 1, to: 0 },
        duration: Phaser.Math.Between(800, 1600),
        delay: i * 60,
        ease: 'Quadratic.Out',
      });
    }
  }

  // ────────────────────────────────────────────────────────
  // Yardimci: Tas cizici
  // ────────────────────────────────────────────────────────
  private drawTile(x: number, y: number, color: string, value: number, label?: string): void {
    const fillColor = this.TILE_COLORS[color] ?? 0x666666;
    const g = this.add.graphics();
    g.fillStyle(fillColor, 1);
    g.fillRoundedRect(x - 25, y - 35, 50, 70, 8);
    g.lineStyle(2, 0xffffff, 0.25);
    g.strokeRoundedRect(x - 25, y - 35, 50, 70, 8);
    this.stepObjects.push(g);

    const displayValue = color === 'joker' ? ':)' : String(value);
    const vt = this.add.text(x, y, displayValue, {
      fontSize: color === 'joker' ? '16px' : '20px',
      fontFamily: 'Inter, sans-serif',
      fontStyle: 'bold',
      color: '#ffffff',
    }).setOrigin(0.5);
    this.stepObjects.push(vt);

    if (label) {
      const lt = this.add.text(x, y + 50, label, {
        fontSize: '11px',
        fontFamily: 'Inter, sans-serif',
        color: '#94a3b8',
      }).setOrigin(0.5);
      this.stepObjects.push(lt);
    }
  }

  // ────────────────────────────────────────────────────────
  // Yardimci: Glow efektli tas
  // ────────────────────────────────────────────────────────
  private drawTileWithGlow(
    x: number, y: number, color: string, value: number,
    glowColor: number, isFakeOkey = false
  ): void {
    // Glow katmani (daha buyuk, saydam)
    const glowG = this.add.graphics();
    glowG.fillStyle(glowColor, 0.2);
    glowG.fillRoundedRect(x - 30, y - 40, 60, 80, 12);
    this.stepObjects.push(glowG);

    this.tweens.add({
      targets: glowG,
      alpha: { from: 0.1, to: 0.45 },
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    // Tas kendisi
    const fillColor = isFakeOkey ? 0xfef08a : (this.TILE_COLORS[color] ?? 0x666666);
    const tileG = this.add.graphics();
    tileG.fillStyle(fillColor, 1);
    tileG.fillRoundedRect(x - 25, y - 35, 50, 70, 8);
    tileG.lineStyle(3, glowColor, 0.9);
    tileG.strokeRoundedRect(x - 25, y - 35, 50, 70, 8);
    this.stepObjects.push(tileG);

    const displayValue = isFakeOkey ? ':)' : (value === 0 ? '*' : String(value));
    const textColor = isFakeOkey ? '#374151' : '#ffffff';
    const vt = this.add.text(x, y, displayValue, {
      fontSize: '20px', fontFamily: 'Inter, sans-serif',
      fontStyle: 'bold', color: textColor,
    }).setOrigin(0.5);
    this.stepObjects.push(vt);
  }

  // ────────────────────────────────────────────────────────
  // Yardimci: Dugme olusturucu
  // ────────────────────────────────────────────────────────
  private buildButton(
    x: number, y: number,
    label: string, bgColor: number, textColor: string,
    onClick: () => void
  ): Phaser.GameObjects.Container {
    const btnW = 160;
    const btnH = 44;

    const bg = this.add.graphics();
    bg.fillStyle(bgColor, 1);
    bg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 10);
    bg.lineStyle(1, 0xffffff, 0.15);
    bg.strokeRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 10);

    const txt = this.add.text(0, 0, label, {
      fontSize: '15px',
      fontFamily: 'Inter, sans-serif',
      fontStyle: 'bold',
      color: textColor,
    }).setOrigin(0.5);

    const container = this.add.container(x, y, [bg, txt]);
    container.setSize(btnW, btnH);
    container.setInteractive({ useHandCursor: true });
    container.setDepth(20);

    container.on('pointerover', () => {
      this.tweens.add({ targets: container, scaleX: 1.06, scaleY: 1.06, duration: 120, ease: 'Quadratic.Out' });
    });
    container.on('pointerout', () => {
      this.tweens.add({ targets: container, scaleX: 1, scaleY: 1, duration: 120, ease: 'Quadratic.Out' });
    });
    container.on('pointerdown', () => {
      this.tweens.add({ targets: container, scaleX: 0.94, scaleY: 0.94, duration: 80, ease: 'Quadratic.In' });
    });
    container.on('pointerup', () => {
      this.tweens.add({
        targets: container, scaleX: 1, scaleY: 1, duration: 80,
        ease: 'Quadratic.Out',
        onComplete: () => onClick(),
      });
    });

    return container;
  }

  // ────────────────────────────────────────────────────────
  // Lobiye gecis
  // ────────────────────────────────────────────────────────
  private goToLobby() {
    this.cameras.main.fadeOut(400, 15, 23, 42);
    this.cameras.main.once(
      Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
      () => { this.scene.start('lobby'); }
    );
  }
}
