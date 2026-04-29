import '../../styles/settings.css';

const STORAGE_KEY = 'okey_settings_v1';

export interface SettingsState {
  soundEnabled: boolean;
  soundVolume: number;    // 0-100
  autoSortEnabled: boolean;
  notificationsEnabled: boolean;
}

const DEFAULTS: SettingsState = {
  soundEnabled: true,
  soundVolume: 80,
  autoSortEnabled: false,
  notificationsEnabled: true,
};

export class SettingsModal {
  private backdrop: HTMLDivElement;
  private panel: HTMLDivElement;
  private state: SettingsState;
  private onChange?: (state: SettingsState) => void;

  constructor(onChange?: (state: SettingsState) => void) {
    this.onChange = onChange;
    this.state = this.loadState();

    this.backdrop = document.createElement('div');
    this.backdrop.id = 'settings-backdrop';
    this.panel = document.createElement('div');
    this.panel.className = 'settings-panel';
    this.backdrop.appendChild(this.panel);
    document.body.appendChild(this.backdrop);

    // Kapaniş: backdrop tıklaması
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.close();
    });

    this.render();
  }

  private loadState(): SettingsState {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULTS };
      const parsed = JSON.parse(raw);
      return { ...DEFAULTS, ...parsed };
    } catch {
      return { ...DEFAULTS };
    }
  }

  private saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state)); } catch {}
    this.onChange?.(this.state);
  }

  getState(): SettingsState {
    return { ...this.state };
  }

  private render() {
    this.panel.innerHTML = `
      <div class="settings-header">
        <div class="settings-title">
          <div class="settings-title-icon">⚙</div>
          <span>Ayarlar</span>
        </div>
        <button class="settings-close" type="button" aria-label="Kapat">✕</button>
      </div>
      <div class="settings-body">
        <div class="settings-section">
          <div class="settings-section-label">Ses</div>
          <div class="settings-row">
            <div class="settings-row-label">
              <div class="settings-row-title">Ses Efektleri</div>
              <div class="settings-row-desc">Tas sesleri, butonlar, bildirimler</div>
            </div>
            <div class="settings-toggle ${this.state.soundEnabled ? 'on' : ''}" data-field="soundEnabled"></div>
          </div>
          <div class="settings-row">
            <div class="settings-row-label">
              <div class="settings-row-title">Ses Düzeyi</div>
              <div class="settings-row-desc">${this.state.soundVolume}%</div>
            </div>
            <input type="range" class="settings-slider" data-field="soundVolume"
                   min="0" max="100" value="${this.state.soundVolume}" />
          </div>
        </div>

        <div class="settings-section">
          <div class="settings-section-label">Oyun</div>
          <div class="settings-row">
            <div class="settings-row-label">
              <div class="settings-row-title">Otomatik Sıralama</div>
              <div class="settings-row-desc">Her taş çekişte istaka otomatik düzenlenir</div>
            </div>
            <div class="settings-toggle ${this.state.autoSortEnabled ? 'on' : ''}" data-field="autoSortEnabled"></div>
          </div>
        </div>

        <div class="settings-section">
          <div class="settings-section-label">Bildirim</div>
          <div class="settings-row">
            <div class="settings-row-label">
              <div class="settings-row-title">Bildirim Toastları</div>
              <div class="settings-row-desc">Oyun içi bilgilendirme mesajları</div>
            </div>
            <div class="settings-toggle ${this.state.notificationsEnabled ? 'on' : ''}" data-field="notificationsEnabled"></div>
          </div>
        </div>
      </div>
      <div class="settings-footer">
        <button class="settings-btn settings-btn-reset" type="button" data-action="reset">Varsayılana Sıfırla</button>
      </div>
    `;

    // Wire listeners
    const closeBtn = this.panel.querySelector('.settings-close') as HTMLButtonElement;
    closeBtn.addEventListener('click', () => this.close());

    // Toggles
    this.panel.querySelectorAll<HTMLDivElement>('.settings-toggle').forEach((el) => {
      const field = el.dataset.field as keyof SettingsState | undefined;
      if (!field) return;
      el.addEventListener('click', () => {
        (this.state as any)[field] = !(this.state as any)[field];
        this.saveState();
        this.render();
      });
    });

    // Sliders
    this.panel.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach((el) => {
      const field = el.dataset.field as keyof SettingsState | undefined;
      if (!field) return;
      el.addEventListener('input', () => {
        (this.state as any)[field] = Number(el.value);
        // live update desc
        const desc = el.previousElementSibling?.querySelector('.settings-row-desc');
        if (desc && field === 'soundVolume') desc.textContent = `${this.state.soundVolume}%`;
        this.saveState();
      });
    });

    // Reset
    const resetBtn = this.panel.querySelector('[data-action="reset"]') as HTMLButtonElement;
    resetBtn?.addEventListener('click', () => {
      this.state = { ...DEFAULTS };
      this.saveState();
      this.render();
    });
  }

  open() {
    this.backdrop.classList.add('active');
  }

  close() {
    this.backdrop.classList.remove('active');
  }

  toggle() {
    if (this.backdrop.classList.contains('active')) this.close();
    else this.open();
  }

  destroy() {
    this.backdrop.remove();
  }
}
