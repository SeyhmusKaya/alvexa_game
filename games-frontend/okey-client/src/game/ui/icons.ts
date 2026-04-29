import Phaser from 'phaser';

/**
 * Pure UI icon drawers — Phaser.Graphics objesine tas oynatmadan cizer.
 * (0,0) merkez referans; `size` disi kapsayan kutu genisligi.
 *
 * Okey101Scene'in premium icon bar'inda kullanilir.
 */

export function drawIconChat(g: Phaser.GameObjects.Graphics, size: number) {
  const s = size * 0.48;
  const stroke = Math.max(2, size * 0.055);
  g.lineStyle(stroke, 0xe2e8f0, 1);
  g.fillStyle(0xe2e8f0, 0.1);
  g.fillRoundedRect(-s / 2, -s / 2 - s * 0.05, s, s * 0.72, s * 0.2);
  g.strokeRoundedRect(-s / 2, -s / 2 - s * 0.05, s, s * 0.72, s * 0.2);
  // Kuyruk
  g.fillStyle(0xe2e8f0, 0.1);
  g.beginPath();
  g.moveTo(-s * 0.18, s * 0.2);
  g.lineTo(-s * 0.32, s * 0.42);
  g.lineTo(-s * 0.02, s * 0.18);
  g.closePath();
  g.fillPath();
  g.strokePath();
  // İçeride 3 nokta (…)
  g.fillStyle(0xe2e8f0, 1);
  for (let i = -1; i <= 1; i++) {
    g.fillCircle(i * (s * 0.18), -s * 0.15, s * 0.06);
  }
}

export function drawIconSound(g: Phaser.GameObjects.Graphics, size: number, muted = false) {
  const s = size * 0.5;
  const stroke = Math.max(2, size * 0.055);
  g.lineStyle(stroke, 0xe2e8f0, 1);
  g.fillStyle(0xe2e8f0, 1);
  // Hoparlor govdesi
  g.fillRect(-s * 0.45, -s * 0.18, s * 0.25, s * 0.36);
  g.beginPath();
  g.moveTo(-s * 0.2, -s * 0.18);
  g.lineTo(s * 0.08, -s * 0.4);
  g.lineTo(s * 0.08, s * 0.4);
  g.lineTo(-s * 0.2, s * 0.18);
  g.closePath();
  g.fillPath();

  if (!muted) {
    g.lineStyle(stroke, 0xe2e8f0, 1);
    for (let i = 1; i <= 3; i++) {
      const r = s * (0.18 + i * 0.15);
      g.beginPath();
      g.arc(s * 0.1, 0, r, -Math.PI / 4, Math.PI / 4, false);
      g.strokePath();
    }
  } else {
    g.lineStyle(stroke, 0xef4444, 1);
    const ox = s * 0.35;
    const oy = 0;
    const d = s * 0.22;
    g.beginPath();
    g.moveTo(ox - d, oy - d);
    g.lineTo(ox + d, oy + d);
    g.moveTo(ox + d, oy - d);
    g.lineTo(ox - d, oy + d);
    g.strokePath();
  }
}

export function drawIconTrophy(g: Phaser.GameObjects.Graphics, size: number) {
  const s = size * 0.5;
  const stroke = Math.max(2, size * 0.055);
  const gold = 0xfbbf24;
  g.lineStyle(stroke, gold, 1);
  g.fillStyle(gold, 1);
  g.beginPath();
  g.moveTo(-s * 0.32, -s * 0.34);
  g.lineTo(s * 0.32, -s * 0.34);
  g.lineTo(s * 0.24, s * 0.08);
  g.lineTo(-s * 0.24, s * 0.08);
  g.closePath();
  g.fillPath();
  g.strokePath();
  g.lineStyle(stroke, gold, 1);
  g.beginPath();
  g.moveTo(-s * 0.08, s * 0.08);
  g.lineTo(-s * 0.08, s * 0.22);
  g.moveTo(s * 0.08, s * 0.08);
  g.lineTo(s * 0.08, s * 0.22);
  g.strokePath();
  g.fillStyle(gold, 1);
  g.fillRect(-s * 0.22, s * 0.22, s * 0.44, s * 0.1);
  g.lineStyle(stroke, gold, 1);
  g.beginPath();
  g.arc(-s * 0.34, -s * 0.14, s * 0.14, -Math.PI / 2, Math.PI / 2, false);
  g.strokePath();
  g.beginPath();
  g.arc(s * 0.34, -s * 0.14, s * 0.14, Math.PI / 2, -Math.PI / 2, false);
  g.strokePath();
  g.fillStyle(0x0f172a, 0.4);
  g.fillCircle(0, -s * 0.12, s * 0.08);
}

export function drawIconExit(g: Phaser.GameObjects.Graphics, size: number) {
  const s = size * 0.36;
  const stroke = Math.max(2.5, size * 0.075);
  g.lineStyle(stroke, 0xfca5a5, 1);
  g.beginPath();
  g.moveTo(-s, -s);
  g.lineTo(s, s);
  g.moveTo(s, -s);
  g.lineTo(-s, s);
  g.strokePath();
}

export function drawIconSettings(g: Phaser.GameObjects.Graphics, size: number) {
  const s = size * 0.45;
  const stroke = Math.max(2, size * 0.06);
  const silver = 0xe2e8f0;

  g.lineStyle(stroke, silver, 1);
  g.fillStyle(silver, 0.22);

  const outerR = s * 0.5;
  const innerR = s * 0.36;
  const teeth = 8;
  g.beginPath();
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
  g.fillPath();
  g.strokePath();

  g.fillStyle(0x0f172a, 1);
  g.fillCircle(0, 0, s * 0.18);
  g.lineStyle(stroke * 0.8, silver, 1);
  g.strokeCircle(0, 0, s * 0.18);
}
