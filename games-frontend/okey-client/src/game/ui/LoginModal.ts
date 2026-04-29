import '../../styles/auth.css';
import { setSentryUser, captureException } from '../../instrument';

const API_BASE = 'http://localhost:3000';
export const TOKEN_KEY = 'okey_access_token';
export const REFRESH_KEY = 'okey_refresh_token';
export const PROFILE_KEY = 'okey_user_profile';

export interface AuthUser {
  id: number;
  username: string;
  email: string | null;
  role: string;
  chips: number;
  currency: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

type Mode = 'login' | 'register';

export class LoginModal {
  private backdrop: HTMLDivElement;
  private panel: HTMLDivElement;
  private mode: Mode = 'login';
  private busy = false;
  private onAuthSuccess?: (resp: AuthResponse) => void;

  constructor(onAuthSuccess?: (resp: AuthResponse) => void) {
    this.onAuthSuccess = onAuthSuccess;

    this.backdrop = document.createElement('div');
    this.backdrop.id = 'auth-backdrop';
    this.panel = document.createElement('div');
    this.panel.className = 'auth-panel';
    this.backdrop.appendChild(this.panel);
    document.body.appendChild(this.backdrop);

    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop && !this.busy) this.close();
    });

    this.render();
  }

  open(mode: Mode = 'login') {
    this.mode = mode;
    this.render();
    this.backdrop.classList.add('active');
    // Autofocus username
    setTimeout(() => {
      const el = this.panel.querySelector<HTMLInputElement>('input[name="username"]');
      el?.focus();
    }, 300);
  }

  close() {
    this.backdrop.classList.remove('active');
  }

  destroy() {
    this.backdrop.remove();
  }

  private render() {
    const isLogin = this.mode === 'login';
    this.panel.innerHTML = `
      <div class="auth-header">
        <div class="auth-title">
          <div class="auth-title-icon">${isLogin ? '🔑' : '✨'}</div>
          <span>${isLogin ? 'Giriş Yap' : 'Kayıt Ol'}</span>
        </div>
        <button class="auth-close" type="button" aria-label="Kapat">✕</button>
      </div>

      <div class="auth-tabs">
        <button class="auth-tab ${isLogin ? 'active' : ''}" data-mode="login" type="button">Giriş Yap</button>
        <button class="auth-tab ${!isLogin ? 'active' : ''}" data-mode="register" type="button">Kayıt Ol</button>
      </div>

      <form class="auth-body" autocomplete="off">
        <div class="auth-field">
          <label class="auth-label">Kullanıcı Adı</label>
          <input class="auth-input" name="username" type="text" maxlength="30"
                 placeholder="en az 3 karakter" required autocomplete="username" />
          ${isLogin ? '' : '<div class="auth-hint">Sadece harf, rakam, alt çizgi ve tire</div>'}
        </div>

        <div class="auth-field">
          <label class="auth-label">Parola</label>
          <input class="auth-input" name="password" type="password" maxlength="100"
                 placeholder="${isLogin ? 'parola' : 'en az 6 karakter'}" required
                 autocomplete="${isLogin ? 'current-password' : 'new-password'}" />
        </div>

        ${!isLogin ? `
        <div class="auth-field">
          <label class="auth-label">E-posta <span style="opacity:0.6">(opsiyonel)</span></label>
          <input class="auth-input" name="email" type="email" maxlength="191"
                 placeholder="ornek@mail.com" autocomplete="email" />
        </div>
        ` : ''}

        <div class="auth-message" id="auth-msg"></div>

        <button class="auth-btn" type="submit" data-action="submit">
          ${isLogin ? 'Giriş Yap' : 'Kayıt Ol ve Giriş Yap'}
        </button>

        ${!isLogin ? '<div class="auth-footer-hint">Mevcut chip bakiyen korunur — kayıt sadece hesabı kalıcı yapar.</div>' : ''}
      </form>

      <div class="auth-footer">
        <div class="auth-footer-hint">
          ${isLogin
            ? 'Henüz hesabın yok mu? Yukarıdan "Kayıt Ol" sekmesine geç.'
            : 'Zaten hesabın var mı? Yukarıdan "Giriş Yap" sekmesine geç.'}
        </div>
      </div>
    `;

    // Listeners
    this.panel.querySelector('.auth-close')?.addEventListener('click', () => this.close());
    this.panel.querySelectorAll<HTMLButtonElement>('.auth-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = btn.dataset.mode as Mode;
        if (m && m !== this.mode) {
          this.mode = m;
          this.render();
        }
      });
    });

    const form = this.panel.querySelector('form') as HTMLFormElement;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!this.busy) this.submit(form);
    });
  }

  private async submit(form: HTMLFormElement) {
    this.busy = true;
    const btn = form.querySelector('button[type="submit"]') as HTMLButtonElement;
    const msgEl = this.panel.querySelector('#auth-msg') as HTMLDivElement;
    msgEl.classList.remove('active', 'success', 'error');

    const data = new FormData(form);
    const username = String(data.get('username') || '').trim();
    const password = String(data.get('password') || '');
    const email = String(data.get('email') || '').trim() || undefined;

    if (btn) {
      btn.disabled = true;
      btn.classList.add('loading');
      btn.textContent = 'Lütfen bekleyin…';
    }

    try {
      const url = this.mode === 'login' ? `${API_BASE}/auth/login` : `${API_BASE}/auth/register`;
      const body = this.mode === 'login' ? { username, password } : { username, password, email };

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || `HTTP ${res.status}`);
      }

      const json: AuthResponse = await res.json();

      // Persist
      localStorage.setItem(TOKEN_KEY, json.accessToken);
      if (json.refreshToken) localStorage.setItem(REFRESH_KEY, json.refreshToken);
      localStorage.setItem(PROFILE_KEY, JSON.stringify(json.user));
      setSentryUser({ id: json.user.id, username: json.user.username });

      msgEl.className = 'auth-message active success';
      msgEl.textContent = this.mode === 'login'
        ? 'Giriş başarılı! Lobiye yönlendiriliyor…'
        : 'Hesap oluşturuldu! Lobiye yönlendiriliyor…';

      this.onAuthSuccess?.(json);
      setTimeout(() => this.close(), 700);
    } catch (err: any) {
      msgEl.className = 'auth-message active error';
      const raw = err?.message || 'Bir hata oluştu';
      msgEl.textContent = Array.isArray(raw) ? raw.join(', ') : raw;
      captureException(err, { flow: 'auth', mode: this.mode });
    } finally {
      this.busy = false;
      if (btn) {
        btn.disabled = false;
        btn.classList.remove('loading');
        btn.textContent = this.mode === 'login' ? 'Giriş Yap' : 'Kayıt Ol ve Giriş Yap';
      }
    }
  }
}

// Helper'lar
export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredProfile(): AuthUser | null {
  const raw = localStorage.getItem(PROFILE_KEY);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

export function getStoredRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_KEY);
}

export function clearAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(PROFILE_KEY);
  setSentryUser(null);
}
