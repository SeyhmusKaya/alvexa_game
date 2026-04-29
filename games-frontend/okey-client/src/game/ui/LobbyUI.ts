import Phaser from "phaser";
import { NetworkManager } from "../NetworkManager";
import { getGameContext } from "../GameConfig";
import { HowToPlayModal } from "./HowToPlayModal";
import { LoginModal, getStoredProfile, clearAuth } from "./LoginModal";
import { authGetJson, authPostJson } from "../../api/authFetch";

interface LeagueInfo {
  id: string;
  name: string;
  minBet: number;
  maxBet: number;
  icon: string;
  color: string;
  gradient: string;
  description: string;
  order: number;
  activeRooms: number;
  onlinePlayers: number;
  availableTables: number;
}

interface RoomFilterState {
  search: string;
  league: string;           // '' | 'baslangic' | ...
  minBet: number | null;
  maxBet: number | null;
  mode: '' | 'standard' | 'coop';
  folded: '' | 'yes' | 'no';
  assisted: '' | 'yes' | 'no';
  rounds: '' | '1' | '3' | '5' | '7';
  status: '' | 'available' | 'waiting' | 'active';
  sort: 'newest' | 'bet-desc' | 'bet-asc' | 'players-desc' | 'players-asc';
}

export class LobbyUI {
  private network: NetworkManager;
  private container: HTMLElement | null = null;
  private rooms: any[] = [];
  private leagues: LeagueInfo[] = [];
  private selectedLeague: LeagueInfo | null = null;
  private selectedRounds = 1;
  private currentView: 'leagues' | 'league-rooms' | 'rooms' = 'leagues';
  private statsPollTimer: number | null = null;
  private sceneBindings: Array<{ event: string; handler: (...args: any[]) => void }> = [];
  private htpModal: HowToPlayModal | null = null;
  private loginModal: LoginModal | null = null;
  private filters: RoomFilterState = {
    search: '',
    league: '',
    minBet: null,
    maxBet: null,
    mode: '',
    folded: '',
    assisted: '',
    rounds: '',
    status: '',
    sort: 'newest',
  };

  constructor(network: NetworkManager) {
    this.network = network;
  }

  /* ── Toast ─────────────────────────────────────────────── */
  private showToast(message: string, type: 'error' | 'success' | 'info' = 'info') {
    const icons = { error: '✕', success: '✓', info: 'ℹ' };
    const toast = document.createElement('div');
    toast.className = `lobby-toast toast-${type}`;
    toast.innerHTML = `<span>${icons[type]}</span><span>${message}</span>`;
    document.body.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('active'));
    setTimeout(() => {
      toast.classList.remove('active');
      setTimeout(() => toast.remove(), 300);
    }, 3500);
  }

  private fmt(n: number): string {
    return n.toLocaleString('tr-TR');
  }

  /* ── Show ───────────────────────────────────────────────── */
  public show() {
    if (document.getElementById('lobby-overlay')) return;

    const context = getGameContext();
    const session = context?.sessionInfo;
    const name    = session?.playerNickname || 'Misafir';
    const balance = session?.balance ?? 0;
    const currency = session?.currency || 'TL';
    const initial  = name.charAt(0).toUpperCase();
    const sym = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : '₺';

    this.container = document.createElement('div');
    this.container.id = 'lobby-overlay';
    this.container.innerHTML = `

      <!-- ── Navigation Bar ──────────────────────────────── -->
      <nav class="lobby-nav">
        <div class="lobby-logo">
          <div class="lobby-logo-icon"><img src="/assets/logo.png" alt="Alvexa" /></div>
          <div class="lobby-logo-text">ALVE<span>XA</span></div>
        </div>
        <div class="lobby-nav-divider"></div>
        <div class="lobby-game-label">101 Okey</div>
        <div class="lobby-live-badge">
          <span class="lobby-live-dot"></span>CANLI
        </div>
        <div class="lobby-nav-spacer"></div>
        ${getStoredProfile()
          ? `<button class="profile-btn" id="btn-logout" style="border-color: rgba(239,68,68,0.3); color: #fca5a5;">
               <span>🚪</span> Çıkış (${getStoredProfile()!.username})
             </button>`
          : `<button class="profile-btn" id="btn-login" style="border-color: rgba(251,191,36,0.4); color: #fde68a;">
               <span>🔑</span> Giriş / Kayıt
             </button>`}
        <button class="profile-btn" id="btn-open-profile">
          <span>📊</span> İstatistiklerim
        </button>
        <button class="profile-btn" id="btn-open-profile-modal" style="border-color: rgba(59,130,246,0.35); color: #93c5fd;">
          <span>👤</span> Profil
        </button>
        <div class="nav-player">
          <div class="nav-balance">
            <span class="nav-balance-label">Bakiye</span>
            <span class="nav-balance-amount" id="nav-balance-amount">${this.fmt(balance)} ${sym}</span>
          </div>
          <div class="lobby-nav-divider"></div>
          <div class="nav-avatar">${initial}</div>
          <div class="nav-player-info">
            <span class="nav-player-name">${name}</span>
            <span class="nav-player-rank" id="nav-rank">⭐ Bronz</span>
          </div>
        </div>
      </nav>


      <!-- ── Body ────────────────────────────────────────── -->
      <div class="lobby-body">

        <!-- Left Sidebar -->
        <aside class="lobby-sidebar">

          <div class="sidebar-profile">
            <div class="sidebar-profile-avatar">${initial}</div>
            <div class="sidebar-profile-info">
              <div class="sidebar-profile-name">${name}</div>
              <div class="sidebar-profile-chips" id="sidebar-balance">${this.fmt(balance)} ${sym}</div>
            </div>
          </div>

          <div class="sidebar-sep"></div>

          <div class="sidebar-section-label">Hızlı Başlat</div>

          <button class="btn-quickplay" id="btn-quick-play">
            <span class="btn-quickplay-icon">⚡</span>
            <div class="btn-quickplay-text">
              <div class="line1">HEMEN OYNA</div>
              <div class="line2">Uygun masa otomatik bulunur</div>
            </div>
            <span class="btn-quickplay-arrow">›</span>
          </button>

          <button class="btn-create" id="btn-create-room-modal">
            <div class="btn-create-icon">＋</div>
            <div class="btn-create-text">
              <div class="line1">Masa Oluştur</div>
              <div class="line2">Kendi kuralların</div>
            </div>
          </button>

          ${getStoredProfile()
            ? `<button class="btn-create" id="btn-daily-bonus" style="border-color: rgba(16,185,129,0.35);">
                 <div class="btn-create-icon" style="background: rgba(16,185,129,0.18);">🎁</div>
                 <div class="btn-create-text">
                   <div class="line1" style="color: #6ee7b7;">Günlük Bonus</div>
                   <div class="line2" id="daily-bonus-sub">Her 24 saatte +100 chip</div>
                 </div>
               </button>`
            : ''}

          <button class="btn-create" id="btn-how-to-play" style="border-color: rgba(251,191,36,0.3);">
            <div class="btn-create-icon" style="background: rgba(251,191,36,0.15);">📖</div>
            <div class="btn-create-text">
              <div class="line1" style="color: #fde68a;">Nasıl Oynanır?</div>
              <div class="line2">8 adımlık 101 Okey rehberi</div>
            </div>
          </button>

          <button class="btn-create" id="btn-tutorial" style="border-color: rgba(74,222,128,0.3);">
            <div class="btn-create-icon" style="background: rgba(74,222,128,0.12);">🎓</div>
            <div class="btn-create-text">
              <div class="line1" style="color: #4ade80;">İnteraktif Rehber</div>
              <div class="line2">7 adımda oyna, öğren</div>
            </div>
          </button>

        </aside>

        <!-- Main Content -->
        <main class="lobby-main">
          <div class="view-tabs">
            <button class="view-tab active" data-view="leagues">🏆 Ligler</button>
            <button class="view-tab" data-view="rooms">🎴 Tüm Masalar</button>
          </div>

          <!-- Leagues View -->
          <section class="leagues-wrapper" id="view-leagues">
            <div class="leagues-header">
              <div>
                <div class="leagues-title">Bahse göre <span class="leagues-title-accent">ligini seç</span></div>
                <div class="leagues-subtitle">Her lig için belirli bir bahis aralığı vardır. Seviyene uygun masaya katıl.</div>
              </div>
            </div>
            <div class="leagues-grid" id="leagues-grid">
              <div class="room-empty" style="grid-column: 1 / -1;">
                <span class="room-empty-icon">🏆</span>
                <span class="room-empty-text">Ligler yükleniyor...</span>
              </div>
            </div>
          </section>

          <!-- League Rooms Panel -->
          <section class="league-rooms-panel" id="view-league-rooms" style="display:none;"></section>

          <!-- All Rooms View with Filters -->
          <section class="lobby-main-content" id="view-rooms" style="display:none; flex:1; flex-direction:column;">
            <div class="lobby-main-header">
              <span class="lobby-main-title">Tüm Masalar</span>
              <span class="lobby-main-count" id="room-count">0 masa</span>
              <div class="lobby-main-spacer"></div>
              <button class="btn-filter-toggle" id="btn-filter-toggle">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                  <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>
                </svg>
                Filtreler
                <span class="filter-badge" id="filter-active-count" style="display:none;">0</span>
              </button>
              <button class="btn-refresh" id="btn-refresh">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/>
                  <path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/>
                </svg>
                Yenile
              </button>
            </div>

            <!-- Filter Panel -->
            <div class="filter-panel" id="filter-panel">
              <div class="filter-row">
                <div class="filter-group filter-search">
                  <label class="filter-label">🔍 Arama</label>
                  <input type="text" class="filter-input" id="f-search" placeholder="Masa ID...">
                </div>
                <div class="filter-group">
                  <label class="filter-label">🏆 Lig</label>
                  <select class="filter-select" id="f-league">
                    <option value="">Tümü</option>
                    <option value="baslangic">🥉 Başlangıç (50-499)</option>
                    <option value="amator">🥈 Amatör (500-1.999)</option>
                    <option value="profesyonel">🥇 Profesyonel (2.000-9.999)</option>
                    <option value="usta">💎 Usta (10.000-49.999)</option>
                    <option value="elit">👑 Elit (50.000+)</option>
                  </select>
                </div>
                <div class="filter-group">
                  <label class="filter-label">💰 Min Bahis</label>
                  <input type="number" class="filter-input" id="f-min-bet" placeholder="0">
                </div>
                <div class="filter-group">
                  <label class="filter-label">💰 Max Bahis</label>
                  <input type="number" class="filter-input" id="f-max-bet" placeholder="∞">
                </div>
              </div>

              <div class="filter-row">
                <div class="filter-group">
                  <label class="filter-label">👥 Oyun Modu</label>
                  <select class="filter-select" id="f-mode">
                    <option value="">Tümü</option>
                    <option value="standard">👤 Tekli</option>
                    <option value="coop">👥 Eşli</option>
                  </select>
                </div>
                <div class="filter-group">
                  <label class="filter-label">📈 Katlamalı</label>
                  <select class="filter-select" id="f-folded">
                    <option value="">Tümü</option>
                    <option value="yes">Evet</option>
                    <option value="no">Hayır</option>
                  </select>
                </div>
                <div class="filter-group">
                  <label class="filter-label">🤖 Yardımlı</label>
                  <select class="filter-select" id="f-assisted">
                    <option value="">Tümü</option>
                    <option value="yes">Evet</option>
                    <option value="no">Hayır</option>
                  </select>
                </div>
                <div class="filter-group">
                  <label class="filter-label">🔄 Tur</label>
                  <select class="filter-select" id="f-rounds">
                    <option value="">Tümü</option>
                    <option value="1">1 El</option>
                    <option value="3">3 El</option>
                    <option value="5">5 El</option>
                    <option value="7">7 El</option>
                  </select>
                </div>
              </div>

              <div class="filter-row filter-row-chips">
                <div class="filter-chips">
                  <button class="filter-chip" data-chip="available">🟢 Boş Koltuk Var</button>
                  <button class="filter-chip" data-chip="waiting">⏳ Henüz Başlamamış</button>
                  <button class="filter-chip" data-chip="active">▶ Devam Eden</button>
                </div>
                <div class="filter-spacer"></div>
                <div class="filter-group filter-sort">
                  <label class="filter-label">📊 Sıralama</label>
                  <select class="filter-select" id="f-sort">
                    <option value="newest">En Yeni</option>
                    <option value="bet-desc">Bahis (Yüksek → Düşük)</option>
                    <option value="bet-asc">Bahis (Düşük → Yüksek)</option>
                    <option value="players-desc">Oyuncu (Çok → Az)</option>
                    <option value="players-asc">Oyuncu (Az → Çok)</option>
                  </select>
                </div>
                <button class="filter-btn-clear" id="btn-clear-filters">🗑 Temizle</button>
              </div>
            </div>

            <div class="room-scroll">
              <div class="room-grid" id="room-grid">
                <div class="room-empty">
                  <span class="room-empty-icon">🎴</span>
                  <span class="room-empty-text">Yükleniyor...</span>
                </div>
              </div>
            </div>
          </section>
        </main>

      </div>

      <!-- ── Create Room Modal ───────────────────────────── -->
      <div class="modal-backdrop" id="create-room-modal">
        <div class="modal-panel">
          <div class="modal-header">
            <div class="modal-title">
              <div class="modal-title-icon">🎲</div>
              Masa Oluştur
            </div>
            <button class="modal-close" id="btn-modal-cancel">✕</button>
          </div>
          <div class="modal-body">
            <div class="bet-input-group">
              <div class="bet-input-symbol">${sym}</div>
              <div class="bet-input-inner">
                <div class="bet-input-label">Bahis Miktarı</div>
                <input class="bet-input-field" type="number" id="input-bet" value="100" min="50" placeholder="100">
              </div>
              <div class="bet-quick-amounts">
                <button class="bet-quick-btn" data-val="50">50</button>
                <button class="bet-quick-btn" data-val="100">100</button>
                <button class="bet-quick-btn" data-val="500">500</button>
                <button class="bet-quick-btn" data-val="2000">2K</button>
              </div>
            </div>
            <div class="modal-options-grid">
              <label class="modal-option" id="opt-coop">
                <input type="checkbox" id="input-coop">
                <div class="modal-option-label">
                  <span class="modal-option-name">👥 Eşli Oyun</span>
                  <span class="modal-option-desc">İkişer kişilik takım</span>
                </div>
                <div class="modal-toggle"></div>
              </label>
              <label class="modal-option" id="opt-folded">
                <input type="checkbox" id="input-folded">
                <div class="modal-option-label">
                  <span class="modal-option-name">📈 Katlamalı</span>
                  <span class="modal-option-desc">Artan açılış limiti</span>
                </div>
                <div class="modal-toggle"></div>
              </label>
              <label class="modal-option checked" id="opt-assisted">
                <input type="checkbox" id="input-assisted" checked>
                <div class="modal-option-label">
                  <span class="modal-option-name">🤖 Yardımlı</span>
                  <span class="modal-option-desc">Otomatik sıralama</span>
                </div>
                <div class="modal-toggle"></div>
              </label>
            </div>
            <div>
              <div class="rounds-label">Tur Sayısı</div>
              <div class="rounds-selector">
                <button class="rounds-btn active" data-rounds="1">1 El</button>
                <button class="rounds-btn" data-rounds="3">3 El</button>
                <button class="rounds-btn" data-rounds="5">5 El</button>
                <button class="rounds-btn" data-rounds="7">7 El</button>
              </div>
            </div>
          </div>
          <div class="modal-footer">
            <button class="modal-btn-cancel" id="btn-modal-cancel-2">İptal</button>
            <button class="modal-btn-create" id="btn-modal-confirm">🚀 Masayı Oluştur</button>
          </div>
        </div>
      </div>

      <!-- ── Profile Modal ───────────────────────────────── -->
      <div class="profile-backdrop" id="profile-backdrop">
        <div class="profile-panel">
          <div class="profile-hero">
            <div class="profile-avatar" id="profile-avatar">${initial}</div>
            <div class="profile-hero-info">
              <div class="profile-hero-name" id="profile-name">${name}</div>
              <div class="profile-hero-chips">
                <span class="profile-hero-amount" id="profile-balance">${this.fmt(balance)}</span>
                <span class="profile-hero-currency">${sym}</span>
              </div>
            </div>
            <button class="profile-close" id="btn-profile-close">✕</button>
          </div>
          <div class="profile-tabs">
            <button class="profile-tab active" data-ptab="stats">İstatistikler</button>
            <button class="profile-tab" data-ptab="history">Oyun Geçmişi</button>
          </div>
          <div class="profile-body" id="profile-body">
            <div class="stats-grid" id="profile-stats">
              <div class="history-empty">
                <span class="history-empty-icon">⏳</span>
                İstatistikler yükleniyor...
              </div>
            </div>
          </div>
        </div>
      </div>

    `;

    document.body.appendChild(this.container);

    const sceneEvents = this.network['scene'].events;

    const bind = (event: string, handler: (...args: any[]) => void) => {
      sceneEvents.on(event, handler);
      this.sceneBindings.push({ event, handler });
    };

    bind('room_list', (rooms: any[]) => {
      this.rooms = rooms;
      this.renderRooms();
    });
    bind('league_list', (data: LeagueInfo[]) => {
      this.leagues = Array.isArray(data) ? data : [];
      this.renderLeagues();
      this.updateTopStats();
    });
    bind('league_rooms', (data: any) => {
      if (this.currentView === 'league-rooms' && this.selectedLeague?.id === data?.leagueId) {
        this.renderLeagueRooms(data?.rooms || []);
      }
    });
    bind('user_stats', (data: any) => this.renderStatsTab(data));
    bind('game_history', (data: any[]) => this.renderHistoryTab(data || []));
    bind('server_error', (data: any) => {
      // Only show toast while the lobby DOM is actually visible.
      // After hide() this listener is removed, but defensive check in case
      // an in-flight event fires during teardown.
      if (!this.container) return;
      this.showToast(data?.message || 'Bir hata oluştu', 'error');
    });

    this.network.listLeagues();
    this.refreshRooms();
    this.attachListeners();

    // Poll league stats periodically
    this.statsPollTimer = window.setInterval(() => {
      this.network.listLeagues();
      if (this.currentView === 'rooms') this.network.listRooms();
    }, 8000);
  }

  private updateTopStats() {
    const online = this.leagues.reduce((s, l) => s + (l.onlinePlayers || 0), 0);
    const tables = this.leagues.reduce((s, l) => s + (l.activeRooms || 0), 0);
    const o = document.getElementById('stat-online');
    const t = document.getElementById('stat-tables');
    if (o) o.textContent = String(online);
    if (t) t.textContent = String(tables);
  }

  /* ── Hide ───────────────────────────────────────────────── */
  private async wireDailyBonusButton() {
    const btn = document.getElementById('btn-daily-bonus') as HTMLButtonElement | null;
    if (!btn) return;
    const subEl = document.getElementById('daily-bonus-sub');

    const setState = (text: string, enabled: boolean) => {
      if (subEl) subEl.textContent = text;
      btn.disabled = !enabled;
      btn.style.opacity = enabled ? '1' : '0.55';
      btn.style.cursor = enabled ? 'pointer' : 'not-allowed';
    };

    // Ilk status fetch
    try {
      const status: any = await authGetJson('/bonus/daily');
      if (status.available) {
        setState(`${status.amount} chip hazır — tıkla al!`, true);
      } else {
        const hours = Math.ceil(status.cooldownRemainingMs / 3_600_000);
        setState(`${hours} saat sonra tekrar`, false);
      }
    } catch {
      setState('Durum alınamadı', false);
    }

    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      setState('Alınıyor...', false);
      try {
        const result: any = await authPostJson('/bonus/daily/claim', {});
        this.showToast(`+${result.amount} chip alındı! Yeni bakiye: ${result.newBalance}`, 'success');
        setState('24 saat sonra tekrar', false);
        // Nav balance guncelle
        const balEl = document.getElementById('nav-balance-amount');
        if (balEl) balEl.textContent = `${this.fmt(result.newBalance)} ₺`;
        const sbBal = document.getElementById('sidebar-balance');
        if (sbBal) sbBal.textContent = `${this.fmt(result.newBalance)} ₺`;
      } catch (err: any) {
        this.showToast(err?.message || 'Bonus alınamadı', 'error');
        setState('Hata — yeniden dene', false);
      }
    });
  }

  public hide() {
    if (this.statsPollTimer !== null) {
      window.clearInterval(this.statsPollTimer);
      this.statsPollTimer = null;
    }
    if (this.htpModal) {
      this.htpModal.destroy();
      this.htpModal = null;
    }
    if (this.loginModal) {
      this.loginModal.destroy();
      this.loginModal = null;
    }
    // Unregister all scene-event bindings so post-hide events (like server_error)
    // don't produce stray toasts while Okey101Scene is active.
    try {
      const sceneEvents = this.network['scene'].events;
      for (const { event, handler } of this.sceneBindings) {
        sceneEvents.off(event, handler);
      }
    } catch (e) {
      console.warn('LobbyUI.hide listener cleanup failed:', e);
    }
    this.sceneBindings = [];
    this.container?.remove();
    this.container = null;
  }

  /* ── Render Leagues ─────────────────────────────────────── */
  private renderLeagues() {
    const grid = document.getElementById('leagues-grid');
    if (!grid) return;
    const ctx = getGameContext();
    const myBalance = ctx?.sessionInfo?.balance ?? 0;

    if (!this.leagues.length) {
      grid.innerHTML = `<div class="room-empty" style="grid-column: 1 / -1;">
        <span class="room-empty-icon">🏆</span>
        <span class="room-empty-text">Lig bilgisi yüklenemedi</span>
      </div>`;
      return;
    }

    grid.innerHTML = this.leagues.map(l => {
      const canAfford = myBalance >= l.minBet;
      const betRange = l.maxBet >= Number.MAX_SAFE_INTEGER / 2
        ? `${this.fmt(l.minBet)}+ TL`
        : `${this.fmt(l.minBet)} - ${this.fmt(l.maxBet)} TL`;
      const activeBadge = l.onlinePlayers > 0
        ? `<div class="league-card-badge"><span class="dot"></span>${l.onlinePlayers} Çevrimiçi</div>` : '';
      return `
        <div class="league-card ${canAfford ? '' : 'disabled'}" data-league="${l.id}"
             style="--league-gradient: ${l.gradient}; --league-color: ${l.color};">
          ${activeBadge}
          <div class="league-card-inner">
            <div class="league-card-top">
              <div class="league-card-icon">${l.icon}</div>
              <div class="league-card-title-wrap">
                <div class="league-card-title">${l.name}</div>
                <div class="league-card-desc">${l.description}</div>
              </div>
            </div>
            <div class="league-card-bet">
              Bahis: <span class="league-card-bet-range">${betRange}</span>
            </div>
            <div class="league-card-stats">
              <div class="league-stat">
                <span class="league-stat-value">${l.activeRooms}</span>
                <span class="league-stat-label">Aktif Masa</span>
              </div>
              <div class="league-stat">
                <span class="league-stat-value">${l.onlinePlayers}</span>
                <span class="league-stat-label">Oyuncu</span>
              </div>
              <div class="league-stat">
                <span class="league-stat-value">${l.availableTables}</span>
                <span class="league-stat-label">Boş</span>
              </div>
            </div>
            <div class="league-card-cta">›</div>
          </div>
        </div>`;
    }).join('');

    grid.querySelectorAll('.league-card').forEach(card => {
      card.addEventListener('click', () => {
        if (card.classList.contains('disabled')) {
          this.showToast('Bu lige katılmak için yeterli bakiyeniz yok', 'error');
          return;
        }
        const id = card.getAttribute('data-league');
        const league = this.leagues.find(l => l.id === id);
        if (league) this.openLeague(league);
      });
    });
  }

  private openLeague(league: LeagueInfo) {
    this.selectedLeague = league;
    this.switchView('league-rooms');
    // Show loading state immediately
    const panel = document.getElementById('view-league-rooms');
    if (panel) {
      const betRange = league.maxBet >= Number.MAX_SAFE_INTEGER / 2
        ? `${this.fmt(league.minBet)}+ TL`
        : `${this.fmt(league.minBet)} - ${this.fmt(league.maxBet)} TL`;
      panel.innerHTML = `
        <div class="league-panel-header">
          <button class="league-back-btn" id="btn-league-back">←</button>
          <div class="league-panel-icon">${league.icon}</div>
          <div class="league-panel-info">
            <div class="league-panel-title" style="color:${league.color};">${league.name}</div>
            <div class="league-panel-sub">Bahis aralığı: ${betRange}</div>
          </div>
          <button class="league-panel-newroom" id="btn-league-newroom">＋ Yeni Masa</button>
          <button class="league-panel-quickstart" id="btn-league-quickstart">⚡ Hızlı Başlat</button>
        </div>
        <div class="room-grid">
          <div class="room-empty" style="grid-column: 1 / -1;">
            <span class="room-empty-icon">⏳</span>
            <span class="room-empty-text">Masalar yükleniyor...</span>
          </div>
        </div>`;
      this.wireLeaguePanelControls(league);
    }
    this.network.listRoomsByLeague(league.id);
  }

  private renderLeagueRooms(rooms: any[]) {
    const panel = document.getElementById('view-league-rooms');
    if (!panel || !this.selectedLeague) return;
    const l = this.selectedLeague;
    const betRange = l.maxBet >= Number.MAX_SAFE_INTEGER / 2
      ? `${this.fmt(l.minBet)}+ TL`
      : `${this.fmt(l.minBet)} - ${this.fmt(l.maxBet)} TL`;

    const available = rooms.filter(r => !r.isGameStarted && (r.players || 0) < (r.maxPlayers || 4)).length;
    const active = rooms.filter(r => r.isGameStarted).length;

    const roomsHtml = rooms.length === 0
      ? `<div class="room-empty" style="grid-column: 1 / -1;">
           <span class="room-empty-icon">🎴</span>
           <span class="room-empty-text">Bu ligde henüz açık masa yok</span>
           <span class="room-empty-sub">İlk sen yeni bir masa oluşturabilirsin</span>
         </div>`
      : rooms.map(room => this.buildRoomCard(room)).join('');

    panel.innerHTML = `
      <div class="league-panel-header">
        <button class="league-back-btn" id="btn-league-back">←</button>
        <div class="league-panel-icon">${l.icon}</div>
        <div class="league-panel-info">
          <div class="league-panel-title" style="color:${l.color};">${l.name}</div>
          <div class="league-panel-sub">
            Bahis: ${betRange} · ${rooms.length} masa · ${available} boş · ${active} devam eden
          </div>
        </div>
        <button class="league-panel-newroom" id="btn-league-newroom">＋ Yeni Masa</button>
        <button class="league-panel-quickstart" id="btn-league-quickstart">⚡ Hızlı Başlat</button>
      </div>
      <div class="room-grid">${roomsHtml}</div>
    `;
    this.wireLeaguePanelControls(l);
    panel.querySelectorAll('.room-card').forEach(card => {
      card.addEventListener('click', () => {
        const rid = card.getAttribute('data-id');
        if (rid) this.joinRoom(rid);
      });
    });
  }

  private wireLeaguePanelControls(league: LeagueInfo) {
    document.getElementById('btn-league-back')?.addEventListener('click', () => {
      this.selectedLeague = null;
      this.switchView('leagues');
      this.network.listLeagues();
    });
    document.getElementById('btn-league-quickstart')?.addEventListener('click', () => {
      this.quickStartInLeague(league);
    });
    document.getElementById('btn-league-newroom')?.addEventListener('click', () => {
      this.openCreateRoomForLeague(league);
    });
  }

  private openCreateRoomForLeague(league: LeagueInfo) {
    const modal = document.getElementById('create-room-modal');
    const betInput = document.getElementById('input-bet') as HTMLInputElement | null;
    if (betInput) {
      // Pre-fill with league's minimum bet (smallest valid for this league)
      betInput.value = String(league.minBet);
      betInput.min = String(league.minBet);
    }
    modal?.classList.add('active');
  }

  private quickStartInLeague(league: LeagueInfo) {
    const ctx = getGameContext();
    const myCurrency = ctx?.sessionInfo?.currency || 'TL';
    const myBalance  = ctx?.sessionInfo?.balance ?? 0;
    if (myBalance < league.minBet) {
      this.showToast(`Bu lige katılmak için en az ${this.fmt(league.minBet)} TL gerekli`, 'error');
      return;
    }
    const avail = this.rooms.find(r => {
      const bet = parseInt(String(r.betAmount || '').match(/\d+/)?.[0] || '0');
      return r.currency === myCurrency && !r.isGameStarted &&
             r.players < (r.maxPlayers || 4) &&
             bet >= league.minBet && bet <= league.maxBet;
    });
    if (avail) {
      this.joinRoom(avail.id);
      return;
    }
    const bet = Math.max(league.minBet, 100);
    const roomId = 'room_' + Math.random().toString(36).substr(2, 6);
    const userId = localStorage.getItem('okey_user_id') || 'user_guest';
    const name   = ctx?.sessionInfo?.playerNickname || 'Misafir';
    this.network.joinRoom(roomId, name, userId, {
      betAmount: bet + ' TL',
      isCoop: false, isFolded: false, isAssisted: true,
      totalRounds: 1, gameMode: 'Standard',
    }, true);
  }

  private switchView(view: 'leagues' | 'league-rooms' | 'rooms') {
    this.currentView = view;
    const vLeagues = document.getElementById('view-leagues');
    const vLeagueRooms = document.getElementById('view-league-rooms');
    const vRooms = document.getElementById('view-rooms');
    if (vLeagues) vLeagues.style.display = view === 'leagues' ? '' : 'none';
    if (vLeagueRooms) vLeagueRooms.style.display = view === 'league-rooms' ? '' : 'none';
    if (vRooms) vRooms.style.display = view === 'rooms' ? 'flex' : 'none';
    // Top tabs: 'leagues' ve 'league-rooms' ikisi de Ligler tab'ı aktif gorunsun
    document.querySelectorAll('.view-tab').forEach(t => {
      const tView = (t as HTMLElement).dataset.view;
      const isLeaguesGroup = view === 'leagues' || view === 'league-rooms';
      t.classList.toggle('active', isLeaguesGroup ? tView === 'leagues' : tView === view);
    });
  }

  /* ── Legacy Room List (all rooms tab) ───────────────────── */
  public updateRoomList(rooms: any[]) {
    this.rooms = rooms;
    this.renderRooms();
  }

  private buildRoomCard(room: any): string {
    const tileColors = ['t-yellow','t-blue','t-black','t-red'];
    const tileNums   = ['5','7','9','11','🃏'];
    const filled  = room.players || 0;
    const max     = room.maxPlayers || 4;
    const slots   = Array.from({ length: max }, (_, i) => {
      if (i < filled) return `<div class="room-slot filled">${String.fromCharCode(65 + i)}</div>`;
      return `<div class="room-slot empty">+</div>`;
    }).join('');
    const tags: string[] = [];
    const s = room.settings || {};
    tags.push(s.isCoop
      ? `<span class="tag tag-purple">👥 Eşli</span>`
      : `<span class="tag tag-blue">👤 Tekli</span>`);
    if (s.isFolded) tags.push(`<span class="tag tag-red">📈 Katlamalı</span>`);
    tags.push(s.isAssisted === false
      ? `<span class="tag tag-gray">Manuel</span>`
      : `<span class="tag tag-green">Yardımlı</span>`);
    if (room.settings?.totalRounds > 1)
      tags.push(`<span class="tag tag-gold">${room.settings.totalRounds} El</span>`);
    const shuffled = [...tileColors].sort(() => 0.5 - Math.random()).slice(0, 4);
    const felts = shuffled.map((c, i) =>
      `<div class="felt-tile ${c}">${tileNums[i]}</div>`).join('');
    return `
      <div class="room-card" data-id="${room.id}">
        <div class="room-card-felt">
          <div class="felt-tiles">${felts}</div>
          <div class="felt-bet-badge">${room.betAmount || '100 TL'}</div>
        </div>
        <div class="room-card-body">
          <div class="room-card-title-row">
            <span class="room-card-name">Masa ${room.id.slice(-6).toUpperCase()}</span>
            <span class="room-card-id">#${room.id.slice(0, 6)}</span>
          </div>
          <div class="room-slots">
            ${slots}
            <span class="room-slot-count">${filled}/${max}</span>
          </div>
          <div class="room-tags">${tags.join('')}</div>
          <button class="room-join-btn">Masaya Katıl →</button>
        </div>
      </div>`;
  }

  private parseBet(bet: any): number {
    if (typeof bet === 'number') return bet;
    const m = String(bet || '').match(/\d+/);
    return m ? parseInt(m[0], 10) : 0;
  }

  private leagueIdForBet(bet: number): string {
    if (bet < 500) return 'baslangic';
    if (bet < 2000) return 'amator';
    if (bet < 10000) return 'profesyonel';
    if (bet < 50000) return 'usta';
    return 'elit';
  }

  private applyFilters(rooms: any[]): any[] {
    const f = this.filters;
    const ctx = getGameContext();
    const myCurrency = ctx?.sessionInfo?.currency || 'TL';

    let out = rooms.filter(r => r.currency === myCurrency);

    // Search by room id
    if (f.search.trim()) {
      const q = f.search.trim().toLowerCase();
      out = out.filter(r => String(r.id || '').toLowerCase().includes(q));
    }

    // League filter
    if (f.league) {
      out = out.filter(r => this.leagueIdForBet(this.parseBet(r.betAmount)) === f.league);
    }

    // Bet range
    if (f.minBet !== null) out = out.filter(r => this.parseBet(r.betAmount) >= (f.minBet as number));
    if (f.maxBet !== null) out = out.filter(r => this.parseBet(r.betAmount) <= (f.maxBet as number));

    // Mode (coop / standard)
    if (f.mode) {
      out = out.filter(r => {
        const isCoop = !!r.settings?.isCoop;
        return f.mode === 'coop' ? isCoop : !isCoop;
      });
    }

    // Folded
    if (f.folded) {
      out = out.filter(r => {
        const isFolded = !!r.settings?.isFolded;
        return f.folded === 'yes' ? isFolded : !isFolded;
      });
    }

    // Assisted
    if (f.assisted) {
      out = out.filter(r => {
        const isAssisted = r.settings?.isAssisted !== false;
        return f.assisted === 'yes' ? isAssisted : !isAssisted;
      });
    }

    // Rounds
    if (f.rounds) {
      const rr = parseInt(f.rounds);
      out = out.filter(r => (r.settings?.totalRounds || 1) === rr);
    }

    // Status
    if (f.status === 'available') {
      out = out.filter(r => !r.isGameStarted && (r.players || 0) < (r.maxPlayers || 4));
    } else if (f.status === 'waiting') {
      out = out.filter(r => !r.isGameStarted);
    } else if (f.status === 'active') {
      out = out.filter(r => r.isGameStarted);
    }

    // Sort
    switch (f.sort) {
      case 'bet-desc':
        out.sort((a, b) => this.parseBet(b.betAmount) - this.parseBet(a.betAmount));
        break;
      case 'bet-asc':
        out.sort((a, b) => this.parseBet(a.betAmount) - this.parseBet(b.betAmount));
        break;
      case 'players-desc':
        out.sort((a, b) => (b.players || 0) - (a.players || 0));
        break;
      case 'players-asc':
        out.sort((a, b) => (a.players || 0) - (b.players || 0));
        break;
      // 'newest' => keep server order
    }

    return out;
  }

  private updateActiveFilterBadge() {
    const f = this.filters;
    let count = 0;
    if (f.search.trim()) count++;
    if (f.league) count++;
    if (f.minBet !== null) count++;
    if (f.maxBet !== null) count++;
    if (f.mode) count++;
    if (f.folded) count++;
    if (f.assisted) count++;
    if (f.rounds) count++;
    if (f.status) count++;
    const badge = document.getElementById('filter-active-count');
    if (!badge) return;
    if (count > 0) {
      badge.textContent = String(count);
      badge.style.display = '';
    } else {
      badge.style.display = 'none';
    }
  }

  private renderRooms() {
    const grid = document.getElementById('room-grid');
    const countEl = document.getElementById('room-count');
    if (!grid) return;

    const filtered = this.applyFilters(this.rooms);
    if (countEl) {
      const total = this.rooms.filter(r => {
        const ctx = getGameContext();
        return r.currency === (ctx?.sessionInfo?.currency || 'TL');
      }).length;
      countEl.textContent = filtered.length === total
        ? `${filtered.length} masa`
        : `${filtered.length} / ${total} masa`;
    }

    if (filtered.length === 0) {
      const hasActiveFilters =
        this.filters.search.trim() || this.filters.league || this.filters.minBet !== null ||
        this.filters.maxBet !== null || this.filters.mode || this.filters.folded ||
        this.filters.assisted || this.filters.rounds || this.filters.status;
      grid.innerHTML = `
        <div class="room-empty">
          <span class="room-empty-icon">🎴</span>
          <span class="room-empty-text">${hasActiveFilters ? 'Filtreye uygun masa yok' : 'Açık masa bulunamadı'}</span>
          <span class="room-empty-sub">${hasActiveFilters ? 'Filtreleri değiştir ya da temizle' : 'Yeni bir masa oluşturabilirsiniz'}</span>
        </div>`;
      return;
    }

    grid.innerHTML = filtered.map(r => this.buildRoomCard(r)).join('');
    grid.querySelectorAll('.room-card').forEach(card => {
      card.addEventListener('click', () => {
        const rid = card.getAttribute('data-id');
        if (rid) this.joinRoom(rid);
      });
    });
    this.updateActiveFilterBadge();
  }

  /* ── Profile ────────────────────────────────────────────── */
  private renderStatsTab(stats: any) {
    const body = document.getElementById('profile-body');
    if (!body) return;
    if (!stats) {
      body.innerHTML = `<div class="history-empty">
        <span class="history-empty-icon">📊</span>
        İstatistik bulunamadı
      </div>`;
      return;
    }
    const ctx = getGameContext();
    const sym = (ctx?.sessionInfo?.currency === 'USD') ? '$' : '₺';
    const wins = stats.wins || 0;
    const losses = stats.losses || 0;
    const winRate = stats.winRate || 0;
    // Kazanma / Kaybetme ratio (1.5 gibi) — loss 0 ise oynadığı kazancın sayısı
    const ratio = losses > 0 ? (wins / losses).toFixed(2) : (wins > 0 ? '∞' : '0.00');

    body.innerHTML = `
      <div class="stats-grid">
        <div class="stat-card" style="--stat-color: #fbbf24;">
          <div class="stat-card-label">Oynanan Oyun</div>
          <div class="stat-card-value">${this.fmt(stats.gamesPlayed || 0)}</div>
        </div>
        <div class="stat-card" style="--stat-color: #10b981;">
          <div class="stat-card-label">Galibiyet</div>
          <div class="stat-card-value">${this.fmt(wins)}</div>
          <div class="stat-card-sub">%${winRate} kazanç</div>
        </div>
        <div class="stat-card" style="--stat-color: #ef4444;">
          <div class="stat-card-label">Mağlubiyet</div>
          <div class="stat-card-value">${this.fmt(losses)}</div>
        </div>
        <div class="stat-card" style="--stat-color: #a855f7;">
          <div class="stat-card-label">Kazanma / Kaybetme Oranı</div>
          <div class="stat-card-value">${ratio}</div>
          <div class="stat-card-sub">${wins} G / ${losses} M</div>
        </div>
        <div class="stat-card" style="--stat-color: #60a5fa;">
          <div class="stat-card-label">En Büyük Kazanç</div>
          <div class="stat-card-value">${this.fmt(stats.biggestWin || 0)} ${sym}</div>
        </div>
        <div class="stat-card" style="--stat-color: #10b981;">
          <div class="stat-card-label">Toplam Kazanç</div>
          <div class="stat-card-value">${this.fmt(stats.totalChipsWon || 0)}</div>
          <div class="stat-card-sub">${sym}</div>
        </div>
        <div class="stat-card" style="--stat-color: #ef4444;">
          <div class="stat-card-label">Toplam Kayıp</div>
          <div class="stat-card-value">${this.fmt(stats.totalChipsLost || 0)}</div>
          <div class="stat-card-sub">${sym}</div>
        </div>
        <div class="stat-card" style="--stat-color: #a855f7;">
          <div class="stat-card-label">Aktif Seri</div>
          <div class="stat-card-value">${stats.currentStreak || 0}</div>
          <div class="stat-card-sub">En İyi: ${stats.bestStreak || 0}</div>
        </div>
        <div class="stat-card" style="--stat-color: #fbbf24;">
          <div class="stat-card-label">Mevcut Bakiye</div>
          <div class="stat-card-value">${this.fmt(stats.chips || 0)}</div>
          <div class="stat-card-sub">${sym}</div>
        </div>
      </div>`;
  }

  private renderHistoryTab(history: any[]) {
    const body = document.getElementById('profile-body');
    if (!body) return;
    if (!history.length) {
      body.innerHTML = `<div class="history-empty">
        <span class="history-empty-icon">📜</span>
        Henüz oynanmış oyun yok
      </div>`;
      return;
    }
    const leagueNameMap: Record<string, string> = {
      baslangic: 'Başlangıç', amator: 'Amatör', profesyonel: 'Profesyonel',
      usta: 'Usta', elit: 'Elit',
    };
    const ctx = getGameContext();
    const sym = (ctx?.sessionInfo?.currency === 'USD') ? '$' : '₺';
    body.innerHTML = `
      <div class="history-list">
        ${history.map(h => {
          const isWin = h.isWinner;
          const chip = h.chipChange || 0;
          const when = h.playedAt ? new Date(h.playedAt) : null;
          const timeStr = when ? when.toLocaleString('tr-TR', {
            day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
          }) : '';
          const leagueName = leagueNameMap[h.leagueId] || 'Standart';
          return `
            <div class="history-row">
              <div class="history-result-badge ${isWin ? 'history-result-win' : 'history-result-loss'}">
                ${isWin ? '🏆' : '✕'}
              </div>
              <div class="history-info">
                <div class="history-league">${leagueName} Ligi · ${this.fmt(h.betAmount || 0)} ${sym}</div>
                <div class="history-meta">
                  <span>${timeStr}</span>
                  <span>Skor: ${h.finalScore || 0}</span>
                </div>
              </div>
              <div class="history-chip ${chip >= 0 ? 'positive' : 'negative'}">
                ${chip >= 0 ? '+' : ''}${this.fmt(chip)}
              </div>
              <div class="history-position">#${h.position || '?'}</div>
            </div>`;
        }).join('')}
      </div>`;
  }

  private openProfile() {
    const ctx = getGameContext();
    const name = ctx?.sessionInfo?.playerNickname || 'Misafir';
    document.getElementById('profile-backdrop')?.classList.add('active');
    // Default = stats tab
    document.querySelectorAll('.profile-tab').forEach(t => {
      t.classList.toggle('active', (t as HTMLElement).dataset.ptab === 'stats');
    });
    const body = document.getElementById('profile-body');
    if (body) body.innerHTML = `<div class="history-empty"><span class="history-empty-icon">⏳</span>Yükleniyor...</div>`;
    this.network.getUserStats(name);

    // Fallback: 5sn sonra hâlâ yükleniyorsa boş state
    window.setTimeout(() => {
      const b = document.getElementById('profile-body');
      if (b && b.innerHTML.includes('Yükleniyor')) {
        b.innerHTML = `<div class="history-empty">
          <span class="history-empty-icon">📊</span>
          İstatistik bulunamadı
        </div>`;
      }
    }, 5000);
  }

  /* ── Attach Listeners ───────────────────────────────────── */
  private attachListeners() {
    // View tabs
    document.querySelectorAll('.view-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        const v = (tab as HTMLElement).dataset.view as 'leagues' | 'rooms';
        this.switchView(v);
        if (v === 'rooms') this.refreshRooms();
        else this.network.listLeagues();
      });
    });

    // Quick Play
    document.getElementById('btn-quick-play')?.addEventListener('click', () => {
      const ctx = getGameContext();
      const myCurrency = ctx?.sessionInfo?.currency || 'TL';
      const available = this.rooms.find(r =>
        !r.isGameStarted && r.currency === myCurrency && r.players < r.maxPlayers
      );
      if (available) {
        this.joinRoom(available.id);
      } else {
        const roomId  = 'room_' + Math.random().toString(36).substr(2, 6);
        const userId  = localStorage.getItem('okey_user_id') || 'user_guest';
        const name    = ctx?.sessionInfo?.playerNickname || 'Misafir';
        this.network.joinRoom(roomId, name, userId, {
          betAmount: '100 TL', isCoop: false, isFolded: false,
          totalRounds: 1, gameMode: 'standard', isAssisted: true,
        }, true);
      }
    });

    document.getElementById('btn-refresh')?.addEventListener('click', () => this.refreshRooms());

    // ── Filter Panel ─────────────────────────────────────
    const filterPanel = document.getElementById('filter-panel');
    document.getElementById('btn-filter-toggle')?.addEventListener('click', () => {
      filterPanel?.classList.toggle('open');
    });

    const searchEl = document.getElementById('f-search') as HTMLInputElement | null;
    const leagueEl = document.getElementById('f-league') as HTMLSelectElement | null;
    const minBetEl = document.getElementById('f-min-bet') as HTMLInputElement | null;
    const maxBetEl = document.getElementById('f-max-bet') as HTMLInputElement | null;
    const modeEl = document.getElementById('f-mode') as HTMLSelectElement | null;
    const foldedEl = document.getElementById('f-folded') as HTMLSelectElement | null;
    const assistedEl = document.getElementById('f-assisted') as HTMLSelectElement | null;
    const roundsEl = document.getElementById('f-rounds') as HTMLSelectElement | null;
    const sortEl = document.getElementById('f-sort') as HTMLSelectElement | null;

    let searchTimer: any = null;
    searchEl?.addEventListener('input', () => {
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        this.filters.search = searchEl.value;
        this.renderRooms();
      }, 220);
    });

    leagueEl?.addEventListener('change', () => {
      this.filters.league = leagueEl.value;
      this.renderRooms();
    });
    minBetEl?.addEventListener('input', () => {
      const v = minBetEl.value.trim();
      this.filters.minBet = v === '' ? null : parseInt(v);
      this.renderRooms();
    });
    maxBetEl?.addEventListener('input', () => {
      const v = maxBetEl.value.trim();
      this.filters.maxBet = v === '' ? null : parseInt(v);
      this.renderRooms();
    });
    modeEl?.addEventListener('change', () => {
      this.filters.mode = modeEl.value as any;
      this.renderRooms();
    });
    foldedEl?.addEventListener('change', () => {
      this.filters.folded = foldedEl.value as any;
      this.renderRooms();
    });
    assistedEl?.addEventListener('change', () => {
      this.filters.assisted = assistedEl.value as any;
      this.renderRooms();
    });
    roundsEl?.addEventListener('change', () => {
      this.filters.rounds = roundsEl.value as any;
      this.renderRooms();
    });
    sortEl?.addEventListener('change', () => {
      this.filters.sort = sortEl.value as any;
      this.renderRooms();
    });

    // Status chips (toggle behaviour)
    document.querySelectorAll('.filter-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const key = (chip as HTMLElement).dataset.chip as RoomFilterState['status'];
        if (this.filters.status === key) {
          this.filters.status = '';
          chip.classList.remove('active');
        } else {
          this.filters.status = key || '';
          document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
          chip.classList.add('active');
        }
        this.renderRooms();
      });
    });

    // Clear filters
    document.getElementById('btn-clear-filters')?.addEventListener('click', () => {
      this.filters = {
        search: '',
        league: '',
        minBet: null,
        maxBet: null,
        mode: '',
        folded: '',
        assisted: '',
        rounds: '',
        status: '',
        sort: 'newest',
      };
      if (searchEl) searchEl.value = '';
      if (leagueEl) leagueEl.value = '';
      if (minBetEl) minBetEl.value = '';
      if (maxBetEl) maxBetEl.value = '';
      if (modeEl) modeEl.value = '';
      if (foldedEl) foldedEl.value = '';
      if (assistedEl) assistedEl.value = '';
      if (roundsEl) roundsEl.value = '';
      if (sortEl) sortEl.value = 'newest';
      document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
      this.renderRooms();
    });

    // Modal
    const modal = document.getElementById('create-room-modal');
    document.getElementById('btn-create-room-modal')?.addEventListener('click', () => modal?.classList.add('active'));

    // Nasıl Oynanır? — ilk tiklamada modal insa edilir (lazy)
    document.getElementById('btn-how-to-play')?.addEventListener('click', () => {
      if (!this.htpModal) this.htpModal = new HowToPlayModal();
      this.htpModal.open();
    });

    // İnteraktif Rehber — Phaser TutorialScene'e gec
    document.getElementById('btn-tutorial')?.addEventListener('click', () => {
      try {
        const scene = this.network['scene'] as Phaser.Scene;
        this.hide();
        scene.scene.start('TutorialScene');
      } catch (e) {
        console.warn('TutorialScene gecisi basarisiz:', e);
      }
    });

    // Giris / Kayit butonu (lazy modal)
    document.getElementById('btn-login')?.addEventListener('click', () => {
      if (!this.loginModal) {
        this.loginModal = new LoginModal(() => {
          // Basari: token persist edildi, socket reconnect icin sayfayi yenile
          setTimeout(() => window.location.reload(), 900);
        });
      }
      this.loginModal.open('login');
    });

    // Cikis butonu
    document.getElementById('btn-logout')?.addEventListener('click', () => {
      clearAuth();
      window.location.reload();
    });

    // Gunluk bonus — status'u kontrol et, kullanilabilir degilse disable
    this.wireDailyBonusButton();
    document.getElementById('btn-modal-cancel')?.addEventListener('click',   () => modal?.classList.remove('active'));
    document.getElementById('btn-modal-cancel-2')?.addEventListener('click', () => modal?.classList.remove('active'));
    modal?.addEventListener('click', (e) => { if (e.target === modal) modal.classList.remove('active'); });

    document.querySelectorAll('.bet-quick-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const val = (btn as HTMLElement).dataset.val;
        const inp = document.getElementById('input-bet') as HTMLInputElement;
        if (inp && val) inp.value = val;
      });
    });

    ['opt-coop','opt-folded','opt-assisted'].forEach(id => {
      document.getElementById(id)?.addEventListener('click', () => {
        document.getElementById(id)?.classList.toggle('checked');
      });
    });

    document.querySelectorAll('.rounds-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.rounds-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.selectedRounds = parseInt((btn as HTMLElement).dataset.rounds || '1');
      });
    });

    document.getElementById('btn-modal-confirm')?.addEventListener('click', () => {
      const betInput = document.getElementById('input-bet') as HTMLInputElement;
      const betValue = parseInt(betInput.value);
      if (isNaN(betValue) || betValue < 50) {
        this.showToast('En az 50 TL bahis giriniz.', 'error');
        return;
      }
      const isCoop     = document.getElementById('opt-coop')?.classList.contains('checked') ?? false;
      const isFolded   = document.getElementById('opt-folded')?.classList.contains('checked') ?? false;
      const isAssisted = document.getElementById('opt-assisted')?.classList.contains('checked') ?? true;

      const roomId = 'room_' + Math.random().toString(36).substr(2, 6);
      const ctx    = getGameContext();
      const userId = localStorage.getItem('okey_user_id') || 'user_guest';
      const name   = ctx?.sessionInfo?.playerNickname || 'Misafir';

      this.network.joinRoom(roomId, name, userId, {
        betAmount: betValue + ' TL',
        isCoop, isFolded, isAssisted,
        totalRounds: this.selectedRounds,
        gameMode: isCoop ? 'Co-op' : 'Standard',
      }, true);

      modal?.classList.remove('active');
    });

    // Profile (inline stats panel)
    document.getElementById('btn-open-profile')?.addEventListener('click', () => this.openProfile());

    // Profil — Phaser ProfileModal araciligiyla goster
    document.getElementById('btn-open-profile-modal')?.addEventListener('click', () => {
      const sceneEvents = this.network['scene'].events;
      const ctx = getGameContext();
      const name = ctx?.sessionInfo?.playerNickname || 'Misafir';
      this.network.getUserStats(name);
      sceneEvents.once('user_stats', (data: any) => {
        sceneEvents.emit('show_profile', {
          username: data?.username || name,
          chips: data?.chips || 0,
          wins: data?.wins || 0,
          losses: data?.losses || 0,
          role: data?.role || 'player',
          gameHistory: undefined,
        });
      });
    });
    document.getElementById('btn-profile-close')?.addEventListener('click', () => {
      document.getElementById('profile-backdrop')?.classList.remove('active');
    });
    const pBackdrop = document.getElementById('profile-backdrop');
    pBackdrop?.addEventListener('click', (e) => {
      if (e.target === pBackdrop) pBackdrop.classList.remove('active');
    });
    document.querySelectorAll('.profile-tab').forEach(t => {
      t.addEventListener('click', () => {
        document.querySelectorAll('.profile-tab').forEach(x => x.classList.remove('active'));
        t.classList.add('active');
        const tab = (t as HTMLElement).dataset.ptab;
        const ctx = getGameContext();
        const name = ctx?.sessionInfo?.playerNickname || 'Misafir';
        const body = document.getElementById('profile-body');
        if (body) body.innerHTML = `<div class="history-empty"><span class="history-empty-icon">⏳</span>Yükleniyor...</div>`;

        if (tab === 'stats') {
          this.network.getUserStats(name);
        } else {
          this.network.getGameHistory(name, 30);
        }

        // Timeout fallback: 5sn içinde response gelmezse boş state göster
        const tabAtRequest = tab;
        window.setTimeout(() => {
          const b = document.getElementById('profile-body');
          if (!b || !b.innerHTML.includes('Yükleniyor')) return;
          // Hâlâ yükleniyor → server cevap vermedi, boş state göster
          if (tabAtRequest === 'history') {
            this.renderHistoryTab([]);
          } else {
            b.innerHTML = `<div class="history-empty">
              <span class="history-empty-icon">⚠️</span>
              Veri alınamadı. Lütfen tekrar deneyin.
            </div>`;
          }
        }, 5000);
      });
    });
  }

  private joinRoom(roomId: string) {
    const ctx    = getGameContext();
    const userId = localStorage.getItem('okey_user_id') || 'user_guest';
    const name   = ctx?.sessionInfo?.playerNickname || 'Misafir';
    // autoStart: true → server yeterli oyuncu varsa countdown'u tetikler.
    // Eğer oda zaten oynuyor veya countdown başlamışsa server duplicate guard ile skip eder.
    this.network.joinRoom(roomId, name, userId, undefined, true);
  }

  private refreshRooms() {
    this.network.listRooms();
  }
}
