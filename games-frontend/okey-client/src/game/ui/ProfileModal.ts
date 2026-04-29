import '../../styles/profile-modal.css';

export interface ProfileData {
  username: string;
  chips: number;
  wins: number;
  losses: number;
  role: string;
  gameHistory?: Array<{ date: string; won: boolean; chipChange: number }>;
}

const AVATAR_COLORS = ['#3b82f6', '#ef4444', '#eab308', '#4ade80', '#a855f7'];

function avatarColor(username: string): string {
  const code = username.charCodeAt(0) || 0;
  return AVATAR_COLORS[code % AVATAR_COLORS.length];
}

function fmt(n: number): string {
  return n.toLocaleString('tr-TR');
}

export class ProfileModal {
  private backdrop: HTMLDivElement;
  private panel: HTMLDivElement;

  // Dynamic elements
  private elAvatar!: HTMLDivElement;
  private elUsername!: HTMLSpanElement;
  private elRoleBadge!: HTMLSpanElement;
  private elChips!: HTMLSpanElement;
  private elWins!: HTMLSpanElement;
  private elLosses!: HTMLSpanElement;
  private elRatio!: HTMLSpanElement;
  private elHistoryList!: HTMLDivElement;

  constructor(_scene: Phaser.Scene, _x: number, _y: number) {
    this.backdrop = document.createElement('div');
    this.backdrop.id = 'profile-modal-backdrop';

    this.panel = document.createElement('div');
    this.panel.className = 'pm-panel';
    this.backdrop.appendChild(this.panel);
    document.body.appendChild(this.backdrop);

    this.build();

    // Close on backdrop click
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.hide();
    });
  }

  private build() {
    this.panel.innerHTML = `
      <div class="pm-header">
        <div class="pm-title">👤 PROFİL</div>
        <button class="pm-close" type="button" aria-label="Kapat">✕</button>
      </div>

      <div class="pm-avatar-section">
        <div class="pm-avatar-circle" id="pm-avatar"></div>
        <span class="pm-username" id="pm-username"></span>
        <span class="pm-role-badge" id="pm-role-badge"></span>
      </div>

      <div class="pm-body">
        <div class="pm-stats-grid">
          <div class="pm-stat-card">
            <div class="pm-stat-label">💰 Chip</div>
            <div class="pm-stat-value" id="pm-chips" style="color:#fbbf24;"></div>
          </div>
          <div class="pm-stat-card">
            <div class="pm-stat-label">🏆 Kazanma</div>
            <div class="pm-stat-value" id="pm-wins" style="color:#4ade80;"></div>
          </div>
          <div class="pm-stat-card">
            <div class="pm-stat-label">❌ Kayıp</div>
            <div class="pm-stat-value" id="pm-losses" style="color:#ef4444;"></div>
          </div>
          <div class="pm-stat-card">
            <div class="pm-stat-label">📊 Oran</div>
            <div class="pm-stat-value" id="pm-ratio" style="color:#60a5fa;"></div>
          </div>
        </div>

        <div>
          <div class="pm-history-title">Son Oyunlar</div>
          <div class="pm-history-list" id="pm-history-list"></div>
        </div>
      </div>
    `;

    const closeBtn = this.panel.querySelector('.pm-close') as HTMLButtonElement;
    closeBtn.addEventListener('click', () => this.hide());

    this.elAvatar      = this.panel.querySelector('#pm-avatar') as HTMLDivElement;
    this.elUsername    = this.panel.querySelector('#pm-username') as HTMLSpanElement;
    this.elRoleBadge   = this.panel.querySelector('#pm-role-badge') as HTMLSpanElement;
    this.elChips       = this.panel.querySelector('#pm-chips') as HTMLSpanElement;
    this.elWins        = this.panel.querySelector('#pm-wins') as HTMLSpanElement;
    this.elLosses      = this.panel.querySelector('#pm-losses') as HTMLSpanElement;
    this.elRatio       = this.panel.querySelector('#pm-ratio') as HTMLSpanElement;
    this.elHistoryList = this.panel.querySelector('#pm-history-list') as HTMLDivElement;
  }

  /** Populate data and make modal visible */
  public show(data: ProfileData): void {
    const initials = data.username.substring(0, 2).toUpperCase() || '??';
    const color    = avatarColor(data.username);

    // Avatar
    this.elAvatar.style.background = color;
    this.elAvatar.textContent = initials;

    // Username
    this.elUsername.textContent = data.username;

    // Role badge
    const isAdmin = (data.role || '').toLowerCase() === 'admin';
    this.elRoleBadge.textContent = isAdmin ? 'ADMİN' : 'OYUNCU';
    this.elRoleBadge.className = `pm-role-badge ${isAdmin ? 'admin' : 'player'}`;

    // Stats
    this.elChips.textContent  = fmt(data.chips);
    this.elWins.textContent   = fmt(data.wins);
    this.elLosses.textContent = fmt(data.losses);

    const total = data.wins + data.losses;
    this.elRatio.textContent = total > 0
      ? `${(data.wins / total * 100) | 0}%`
      : '—';

    // History (last 5)
    const history = data.gameHistory ?? [];
    if (history.length === 0) {
      this.elHistoryList.innerHTML =
        `<div class="pm-empty">Henüz oyun oynamamış</div>`;
    } else {
      const items = history.slice(0, 5).map(h => {
        const chipClass = h.chipChange >= 0 ? 'positive' : 'negative';
        const chipText  = (h.chipChange >= 0 ? '+' : '') + fmt(h.chipChange);
        const resultCls = h.won ? 'win' : 'loss';
        const resultTxt = h.won ? 'Kazandı' : 'Kaybetti';
        return `
          <div class="pm-history-item">
            <span class="pm-history-date">${h.date}</span>
            <span class="pm-history-result ${resultCls}">${resultTxt}</span>
            <span class="pm-history-chip ${chipClass}">${chipText}</span>
          </div>`;
      }).join('');
      this.elHistoryList.innerHTML = items;
    }

    this.backdrop.classList.add('active');
  }

  public hide(): void {
    this.backdrop.classList.remove('active');
  }

  public destroy(): void {
    this.backdrop.remove();
  }
}
