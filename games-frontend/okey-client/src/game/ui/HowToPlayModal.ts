import '../../styles/how-to-play.css';

interface Slide {
  emoji: string;
  title: string;
  bodyHtml: string;
  /** Opsiyonel mini gorsel (tile sekansi). "5y 6y 7y" = 5-sari 6-sari 7-sari. j = joker. */
  tiles?: string;
}

const SLIDES: Slide[] = [
  {
    emoji: '🎴',
    title: "Hoş geldin — 101 Okey'e Giriş",
    bodyHtml: `
      <strong>106 taş</strong> ile 4 oyuncu oynar. Amaç: <strong>seri</strong> ve <strong>çiftler</strong> yaparak elini bitirmek.<br/>
      Her oyuncu 21 taş alır, <em>dealer</em> 22 taş alır ve ilk taşı atar.
    `,
  },
  {
    emoji: '🎲',
    title: 'Gösterge ve Okey (Joker)',
    bodyHtml: `
      Oyun başında bir <strong>gösterge</strong> çevrilir.<br/>
      Gösterge + 1 numara = <strong>Okey (Joker)</strong>. Eğer gösterge 13 ise Okey 1 olur.<br/>
      Joker elinde kaldığında veya atıldığında <strong>+101 ceza</strong>.
    `,
    tiles: '7b j',
  },
  {
    emoji: '🃏',
    title: 'Seri ve Çift nedir?',
    bodyHtml: `
      <strong>Seri</strong>: Ayni renk ardışık (4-5-6 sarı) veya aynı değer farklı renk (7-sarı/mavi/siyah).<br/>
      <strong>Çift</strong>: Ayni renk + ayni değer (8-sarı × 2).
    `,
    tiles: '5y 6y 7y',
  },
  {
    emoji: '✨',
    title: 'Eli Aç — Minimum 101 puan',
    bodyHtml: `
      İlk açılış: <strong>minimum 101 puan</strong> değerinde seri veya <strong>en az 5 çift</strong>.<br/>
      Elini açmadan taş işleyemez, son tasla bitiremezsin.
    `,
  },
  {
    emoji: '🔄',
    title: 'Sıra Mekaniği (20 sn)',
    bodyHtml: `
      Her tur: <strong>1) taş çek</strong> (desteden veya soldaki atıktan) → <strong>2) taş at</strong>.<br/>
      Süre: <strong>20 saniye</strong>. Açtıktan sonra +15 sn bonus.<br/>
      Süre biterse bot otomatik oynar.
    `,
  },
  {
    emoji: '🤝',
    title: 'Soldan Taş Alma (Pick Discard)',
    bodyHtml: `
      Soldaki oyuncunun attığı tası alabilirsin. Aldıysan: ya <strong>el açarak kullan</strong>, ya da geri bırak (ceza yok).<br/>
      Tur süresi içinde karar ver — süre biterse otomatik geri bırakılır.
    `,
  },
  {
    emoji: '🔧',
    title: 'Taş İşleme',
    bodyHtml: `
      Açıldıktan sonra elindeki bir tası <strong>kendi veya rakibin açtığı seriye</strong> ekleyebilirsin.<br/>
      <strong>Manuel drag</strong>: taşı uygun yere sürükle → işlenir, <em>GERİ AL</em> ile iade edilebilir.<br/>
      <strong>TAŞLARI İŞLE butonu</strong>: toplu işlem → undo kapalı.
    `,
  },
  {
    emoji: '🏆',
    title: 'Bitiş ve Skor',
    bodyHtml: `
      Eli ilk bitiren: <strong>-101 bonus</strong>. Kapalı bitirme ×2, Çift okey atarak bitirme ×4 kazanç.<br/>
      Açamayan: <strong>+202 ceza</strong>. Elinde joker kalırsa +101 extra.<br/>
      Deste biterse en düşük cezalı kazanır.
    `,
  },
];

export class HowToPlayModal {
  private backdrop: HTMLDivElement;
  private panel: HTMLDivElement;
  private current = 0;

  constructor() {
    this.backdrop = document.createElement('div');
    this.backdrop.id = 'htp-backdrop';
    this.panel = document.createElement('div');
    this.panel.className = 'htp-panel';
    this.backdrop.appendChild(this.panel);
    document.body.appendChild(this.backdrop);

    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.close();
    });

    this.render();
  }

  private tilesHtml(spec?: string): string {
    if (!spec) return '';
    const parts = spec.trim().split(/\s+/);
    const colorClass: Record<string, string> = {
      y: 'y',
      b: 'b',
      k: 'k',
      r: 'r',
      j: 'j',
    };
    const tiles = parts.map((p) => {
      const match = p.match(/^(\d+)?([ybkrj])$/);
      if (!match) return '';
      const val = match[1] || '★';
      const cls = colorClass[match[2]] || '';
      const label = match[2] === 'j' ? '★' : val;
      return `<div class="htp-mini-tile ${cls}">${label}</div>`;
    }).join('');
    return `<div class="htp-mini-tiles">${tiles}</div>`;
  }

  private render() {
    const slideHtml = SLIDES.map((s, i) => {
      const activeCls = i === this.current ? 'active' : (i < this.current ? 'prev' : '');
      return `
        <div class="htp-slide ${activeCls}" data-idx="${i}">
          <div class="htp-slide-emoji">${s.emoji}</div>
          <div class="htp-slide-title">${s.title}</div>
          ${this.tilesHtml(s.tiles)}
          <div class="htp-slide-body">${s.bodyHtml}</div>
        </div>
      `;
    }).join('');

    const dotsHtml = SLIDES.map((_, i) =>
      `<div class="htp-dot ${i === this.current ? 'active' : ''}" data-idx="${i}"></div>`,
    ).join('');

    const isLast = this.current === SLIDES.length - 1;
    const isFirst = this.current === 0;

    this.panel.innerHTML = `
      <div class="htp-header">
        <div class="htp-title">
          <div class="htp-title-icon">📖</div>
          <span>Nasıl Oynanır? — 101 Okey</span>
        </div>
        <button class="htp-close" type="button" aria-label="Kapat">✕</button>
      </div>
      <div class="htp-slides">${slideHtml}</div>
      <div class="htp-dots">${dotsHtml}</div>
      <div class="htp-footer">
        <button class="htp-btn htp-btn-secondary" data-action="prev" ${isFirst ? 'disabled' : ''}>‹ Geri</button>
        <div style="flex:1"></div>
        ${isLast
          ? '<button class="htp-btn htp-btn-primary" data-action="close">Tamam, başlayalım!</button>'
          : '<button class="htp-btn htp-btn-primary" data-action="next">İleri ›</button>'}
      </div>
    `;

    // Listeners
    this.panel.querySelector('.htp-close')?.addEventListener('click', () => this.close());
    this.panel.querySelector('[data-action="prev"]')?.addEventListener('click', () => this.go(-1));
    this.panel.querySelector('[data-action="next"]')?.addEventListener('click', () => this.go(1));
    this.panel.querySelector('[data-action="close"]')?.addEventListener('click', () => this.close());
    this.panel.querySelectorAll<HTMLDivElement>('.htp-dot').forEach((dot) => {
      dot.addEventListener('click', () => {
        const idx = Number(dot.dataset.idx);
        if (!Number.isNaN(idx)) {
          this.current = idx;
          this.render();
        }
      });
    });
  }

  private go(delta: number) {
    const next = Math.max(0, Math.min(SLIDES.length - 1, this.current + delta));
    if (next !== this.current) {
      this.current = next;
      this.render();
    }
  }

  open() {
    this.current = 0;
    this.render();
    this.backdrop.classList.add('active');
  }

  close() {
    this.backdrop.classList.remove('active');
  }

  destroy() {
    this.backdrop.remove();
  }
}
