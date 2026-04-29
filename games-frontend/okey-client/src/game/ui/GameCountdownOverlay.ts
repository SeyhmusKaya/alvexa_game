/**
 * GameCountdownOverlay — HTML tabanlı premium oyun başlangıç ekranı.
 * Phaser canvas'ın üstüne HTML element olarak eklenir.
 */
export class GameCountdownOverlay {
  private el: HTMLElement | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private remaining = 5;
  private lastShowTime = 0;
  constructor(scene: Phaser.Scene) {
    void scene; // Phaser scene uyumu için imza korunuyor
    this.injectStyles();
  }

  /* ── CSS injection (bir kez) ───────────────────────────── */
  private injectStyles() {
    if (document.getElementById('gco-styles')) return;
    const style = document.createElement('style');
    style.id = 'gco-styles';
    style.textContent = `
      @keyframes gco-fade-in  { from { opacity:0; } to { opacity:1; } }
      @keyframes gco-slide-up { from { transform:translateY(28px) scale(.96); opacity:0; }
                                 to   { transform:translateY(0)    scale(1);   opacity:1; } }
      @keyframes gco-pulse-ring {
        0%,100% { box-shadow: 0 0 0 0   rgba(16,185,129,.6); }
        50%     { box-shadow: 0 0 0 14px rgba(16,185,129,.0); }
      }
      @keyframes gco-pulse-warn {
        0%,100% { box-shadow: 0 0 0 0   rgba(245,158,11,.6); }
        50%     { box-shadow: 0 0 0 14px rgba(245,158,11,.0); }
      }
      @keyframes gco-pulse-crit {
        0%,100% { box-shadow: 0 0 0 0   rgba(239,68,68,.7); }
        50%     { box-shadow: 0 0 0 16px rgba(239,68,68,.0); }
      }
      @keyframes gco-tick-pop {
        0%   { transform:scale(1); }
        30%  { transform:scale(1.35); }
        100% { transform:scale(1); }
      }
      @keyframes gco-shimmer {
        0%   { background-position:200% center; }
        100% { background-position:-200% center; }
      }
      @keyframes gco-bar {
        from { width:100%; }
        to   { width:0%; }
      }
      @keyframes gco-dot-blink {
        0%,100% { opacity:1; transform:scale(1); }
        50%     { opacity:.4; transform:scale(.7); }
      }

      #gco-overlay {
        position: absolute;
        inset: 0;
        z-index: 5000;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(4,9,18,.88);
        backdrop-filter: blur(6px);
        animation: gco-fade-in .28s ease both;
        font-family: 'Inter','Segoe UI',system-ui,sans-serif;
      }
      #gco-overlay.gco-hiding {
        opacity: 0;
        transition: opacity .22s ease;
        pointer-events: none;
      }

      .gco-panel {
        position: relative;
        width: min(560px, calc(100vw - 28px));
        background: linear-gradient(160deg,#0d1b2e 0%,#091426 100%);
        border: 1px solid rgba(30,58,95,.9);
        border-radius: 22px;
        overflow: hidden;
        animation: gco-slide-up .32s cubic-bezier(.34,1.28,.64,1) both;
        box-shadow:
          0 0 0 1px rgba(255,255,255,.04),
          0 24px 80px rgba(0,0,0,.7),
          0 0 60px rgba(245,158,11,.06);
      }

      /* Gold accent top bar */
      .gco-accent-bar {
        height: 3px;
        background: linear-gradient(90deg,transparent 0%,#b45309 20%,#f59e0b 50%,#fcd34d 70%,transparent 100%);
        background-size: 200% auto;
        animation: gco-shimmer 2.5s linear infinite;
      }

      /* Progress bar at bottom */
      .gco-progress-track {
        position: absolute;
        bottom: 0; left: 0; right: 0;
        height: 3px;
        background: rgba(255,255,255,.05);
      }
      .gco-progress-fill {
        height: 100%;
        background: linear-gradient(90deg,#1e3a5f,#3b82f6);
        border-radius: 0 2px 2px 0;
      }

      .gco-inner { padding: 26px 28px 30px; }

      /* Header */
      .gco-header {
        display: flex;
        align-items: center;
        gap: 12px;
        margin-bottom: 22px;
      }
      .gco-header-icon {
        width: 40px; height: 40px;
        border-radius: 12px;
        background: rgba(245,158,11,.1);
        border: 1px solid rgba(245,158,11,.3);
        display: flex; align-items: center; justify-content: center;
        font-size: 20px;
        flex-shrink: 0;
      }
      .gco-header-text { flex: 1; }
      .gco-title {
        font-size: 17px;
        font-weight: 800;
        color: #f0f6ff;
        letter-spacing: .4px;
        line-height: 1;
      }
      .gco-subtitle {
        font-size: 11px;
        color: #475569;
        font-weight: 600;
        letter-spacing: .8px;
        text-transform: uppercase;
        margin-top: 4px;
      }
      .gco-round-badge {
        background: rgba(245,158,11,.1);
        border: 1px solid rgba(245,158,11,.3);
        border-radius: 20px;
        padding: 4px 12px;
        font-size: 11px;
        font-weight: 800;
        color: #fcd34d;
        letter-spacing: .5px;
        white-space: nowrap;
      }

      /* Divider */
      .gco-divider {
        height: 1px;
        background: rgba(255,255,255,.05);
        margin: 0 0 20px;
      }

      /* Player slots */
      .gco-players {
        display: grid;
        grid-template-columns: repeat(4,1fr);
        gap: 10px;
        margin-bottom: 22px;
      }
      .gco-slot {
        background: rgba(9,20,38,.7);
        border: 1px solid rgba(255,255,255,.06);
        border-radius: 12px;
        padding: 12px 6px 10px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 7px;
        transition: border-color .2s;
      }
      .gco-slot.gco-slot-real {
        border-color: rgba(59,130,246,.35);
        background: rgba(10,22,44,.8);
      }
      .gco-avatar {
        width: 42px; height: 42px;
        border-radius: 50%;
        display: flex; align-items: center; justify-content: center;
        font-size: 17px;
        font-weight: 800;
        flex-shrink: 0;
        position: relative;
      }
      .gco-avatar-ring {
        position: absolute;
        inset: -3px;
        border-radius: 50%;
        border: 2px solid transparent;
      }
      .gco-slot-name {
        font-size: 11px;
        font-weight: 600;
        color: #94a3b8;
        text-align: center;
        line-height: 1.3;
        max-width: 90px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        width: 100%;
      }
      .gco-slot-name.gco-real { color: #e2e8f0; font-weight: 700; }
      .gco-ready-dot {
        width: 6px; height: 6px;
        border-radius: 50%;
      }
      .gco-slot-empty .gco-avatar {
        background: rgba(255,255,255,.03);
        border: 2px dashed rgba(255,255,255,.08);
        color: rgba(255,255,255,.12);
        font-size: 22px;
      }
      .gco-slot-empty .gco-slot-name { color: #1e293b; }
      .gco-slot-empty .gco-ready-dot { background: #1e293b; }

      /* Bottom row: countdown + label */
      .gco-bottom {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 20px;
      }
      .gco-countdown-wrap {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
      }
      .gco-countdown-ring {
        width: 68px; height: 68px;
        border-radius: 50%;
        display: flex; align-items: center; justify-content: center;
        border: 3px solid #10b981;
        transition: border-color .3s;
        position: relative;
      }
      .gco-countdown-ring.warn { border-color: #f59e0b; animation: gco-pulse-warn .9s infinite; }
      .gco-countdown-ring.crit { border-color: #ef4444; animation: gco-pulse-crit .6s infinite; }
      .gco-countdown-ring:not(.warn):not(.crit) { animation: gco-pulse-ring 1.2s infinite; }
      .gco-countdown-num {
        font-size: 30px;
        font-weight: 900;
        color: #10b981;
        transition: color .3s;
        animation: gco-tick-pop .3s ease;
        line-height: 1;
      }
      .gco-countdown-num.warn { color: #f59e0b; }
      .gco-countdown-num.crit { color: #ef4444; }
      .gco-countdown-label {
        font-size: 10px;
        color: #334155;
        font-weight: 700;
        letter-spacing: 1px;
        text-transform: uppercase;
      }
      .gco-right-info {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .gco-info-row {
        display: flex;
        align-items: center;
        gap: 10px;
        font-size: 12px;
        color: #64748b;
      }
      .gco-info-icon {
        width: 28px; height: 28px;
        border-radius: 8px;
        background: rgba(255,255,255,.04);
        display: flex; align-items: center; justify-content: center;
        font-size: 13px;
        flex-shrink: 0;
      }
      .gco-info-text strong { color: #94a3b8; font-weight: 700; }
    `;
    document.head.appendChild(style);
  }

  /* ── Show ──────────────────────────────────────────────── */
  show(data: {
    seconds: number;
    isNextRound: boolean;
    currentRound: number;
    totalRounds: number;
    players: ({ name: string; isBot: boolean } | null)[];
  }) {
    // Aynı round için 2 saniye içinde tekrar show() çağrısını yoksay (duplicate event koruması)
    const now = Date.now();
    if (now - this.lastShowTime < 2000) return;
    this.lastShowTime = now;
    this.hide();
    this.remaining = data.seconds;

    const canvas = document.querySelector('canvas');
    const parent = canvas?.parentElement || document.body;

    const title    = data.isNextRound ? `${data.currentRound}. Tur Başlıyor` : 'Oyun Başlıyor';
    const subtitle = data.isNextRound ? 'Sonraki el hazırlanıyor' : 'Masa hazırlanıyor';
    const icon     = data.isNextRound ? '🔄' : '🎮';
    const roundBadge = data.totalRounds > 1
      ? `<span class="gco-round-badge">El ${data.currentRound} / ${data.totalRounds}</span>` : '';

    const avatarBgs   = ['#1e3a5f','#2d1b69','#1e3a20','#3b1e1e'];
    const avatarColors= ['#60a5fa','#c4b5fd','#6ee7b7','#fca5a5'];
    const ringColors  = ['#3b82f6','#8b5cf6','#10b981','#ef4444'];
    const dotColors   = { real: '#10b981', bot: '#334155', empty: '#1e293b' };

    const slotsHTML = data.players.map((p, i) => {
      if (!p) {
        return `<div class="gco-slot gco-slot-empty">
          <div class="gco-avatar">+</div>
          <div class="gco-slot-name">Boş</div>
          <div class="gco-ready-dot" style="background:${dotColors.empty}"></div>
        </div>`;
      }
      const isBot = p.isBot;
      return `<div class="gco-slot ${isBot ? '' : 'gco-slot-real'}">
        <div class="gco-avatar" style="background:${avatarBgs[i%4]};color:${avatarColors[i%4]};">
          ${isBot ? '🤖' : p.name.charAt(0).toUpperCase()}
          <div class="gco-avatar-ring" style="border-color:${ringColors[i%4]}44;"></div>
        </div>
        <div class="gco-slot-name ${isBot ? '' : 'gco-real'}" title="${p.name}">${p.name}</div>
        <div class="gco-ready-dot" style="background:${isBot ? dotColors.bot : dotColors.real};${isBot ? '' : 'box-shadow:0 0 6px #10b981aa;'}"></div>
      </div>`;
    }).join('');

    const duration = data.seconds * 1000;
    const el = document.createElement('div');
    el.id = 'gco-overlay';
    el.innerHTML = `
      <div class="gco-panel">
        <div class="gco-accent-bar"></div>
        <div class="gco-inner">

          <div class="gco-header">
            <div class="gco-header-icon">${icon}</div>
            <div class="gco-header-text">
              <div class="gco-title">${title}</div>
              <div class="gco-subtitle">${subtitle}</div>
            </div>
            ${roundBadge}
          </div>

          <div class="gco-divider"></div>

          <div class="gco-players">${slotsHTML}</div>

          <div class="gco-bottom">
            <div class="gco-countdown-wrap">
              <div class="gco-countdown-ring" id="gco-ring">
                <span class="gco-countdown-num" id="gco-num">${this.remaining}</span>
              </div>
              <span class="gco-countdown-label">Başlangıca kalan</span>
            </div>
            <div class="gco-right-info">
              <div class="gco-info-row">
                <div class="gco-info-icon">🎴</div>
                <span class="gco-info-text"><strong>106</strong> taş, 4 renk</span>
              </div>
              <div class="gco-info-row">
                <div class="gco-info-icon">⏱</div>
                <span class="gco-info-text"><strong>20 sn</strong> tur süresi</span>
              </div>
              <div class="gco-info-row">
                <div class="gco-info-icon">🏆</div>
                <span class="gco-info-text">Min <strong>101 puan</strong> açılış</span>
              </div>
            </div>
          </div>

        </div>
        <div class="gco-progress-track">
          <div class="gco-progress-fill" id="gco-prog"
               style="animation:gco-bar ${duration}ms linear forwards;"></div>
        </div>
      </div>
    `;

    parent.appendChild(el);
    this.el = el;

    /* ── Tick ─────────────────────────────────────────────── */
    this.timer = setInterval(() => {
      this.remaining--;
      const numEl  = document.getElementById('gco-num');
      const ringEl = document.getElementById('gco-ring');
      if (!numEl || !ringEl) return;

      if (this.remaining <= 0) {
        this.hide();
        return;
      }

      // Force re-trigger tick animation
      numEl.style.animation = 'none';
      void numEl.offsetWidth;
      numEl.style.animation = 'gco-tick-pop .3s ease';
      numEl.textContent = String(this.remaining);

      const ratio = this.remaining / data.seconds;
      if (ratio <= 0.25) {
        numEl.className  = 'gco-countdown-num crit';
        ringEl.className = 'gco-countdown-ring crit';
      } else if (ratio <= 0.5) {
        numEl.className  = 'gco-countdown-num warn';
        ringEl.className = 'gco-countdown-ring warn';
      }
    }, 1000);
  }

  /* ── Hide ──────────────────────────────────────────────── */
  hide() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (!this.el) return;
    const el = this.el;
    this.el = null;
    el.classList.add('gco-hiding');
    setTimeout(() => el.remove(), 240);
  }

  destroy() {
    this.hide();
  }
}
