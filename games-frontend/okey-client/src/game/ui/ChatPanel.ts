import '../../styles/chat.css';

export interface ChatMsg {
  playerIndex: number;
  playerName: string;
  message: string;
  timestamp: number;
}

const MAX_MESSAGES = 80;
const MAX_INPUT_LEN = 200;

/**
 * Sabit emoji seti — server ile id bazinda senkron olmali (index = emojiId).
 * Yeni emoji eklerken bu diziyi hem server hem client'ta guncelle.
 */
export const EMOJI_SET = ['👍', '👏', '😂', '😮', '😢', '🎉', '🔥', '🤔', '😎', '💀', '🤝', '🙏'];

export class ChatPanel {
  private root: HTMLDivElement;
  private messagesEl: HTMLDivElement;
  private inputEl: HTMLInputElement;
  private sendBtn: HTMLButtonElement;
  private messages: ChatMsg[] = [];
  private isOpen = false;
  private myPlayerIndex: number = -1;
  private onSend: (msg: string) => void;
  private onSendEmoji?: (emojiId: number) => void;
  private onVisibilityChange?: (open: boolean) => void;

  constructor(onSend: (msg: string) => void, onSendEmoji?: (emojiId: number) => void) {
    this.onSend = onSend;
    this.onSendEmoji = onSendEmoji;

    this.root = document.createElement('div');
    this.root.id = 'game-chat-panel';
    this.root.innerHTML = `
      <div class="chat-header">
        <div class="chat-header-icon">💬</div>
        <div style="flex:1;min-width:0;">
          <div class="chat-header-title">Masa Sohbeti</div>
          <div class="chat-header-sub">Herkes okur — nazik ol</div>
        </div>
        <button class="chat-close" aria-label="Kapat" type="button">✕</button>
      </div>
      <div class="chat-messages">
        <div class="chat-empty">
          <span class="chat-empty-icon">💭</span>
          Henüz mesaj yok.<br/>İlk sen başlat!
        </div>
      </div>
      <div class="chat-emojibar">
        ${EMOJI_SET.map((e, i) => `<button class="chat-emoji-btn" type="button" data-emoji-id="${i}" aria-label="Emoji">${e}</button>`).join('')}
      </div>
      <div class="chat-inputbar">
        <input class="chat-input" type="text" maxlength="${MAX_INPUT_LEN}" placeholder="Mesaj yaz…" autocomplete="off" />
        <button class="chat-send" type="button" aria-label="Gönder">➤</button>
      </div>
    `;
    document.body.appendChild(this.root);

    this.messagesEl = this.root.querySelector('.chat-messages') as HTMLDivElement;
    this.inputEl = this.root.querySelector('.chat-input') as HTMLInputElement;
    this.sendBtn = this.root.querySelector('.chat-send') as HTMLButtonElement;
    const closeBtn = this.root.querySelector('.chat-close') as HTMLButtonElement;

    this.sendBtn.disabled = true;

    this.inputEl.addEventListener('input', () => {
      this.sendBtn.disabled = this.inputEl.value.trim().length === 0;
    });
    this.inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.submit();
      }
    });
    this.sendBtn.addEventListener('click', () => this.submit());
    closeBtn.addEventListener('click', () => this.close());

    // Emoji butonlari
    this.root.querySelectorAll<HTMLButtonElement>('.chat-emoji-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.emojiId);
        if (!Number.isNaN(id) && this.onSendEmoji) this.onSendEmoji(id);
      });
    });
  }

  setMyPlayerIndex(idx: number) {
    this.myPlayerIndex = idx;
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    this.root.classList.add('open');
    setTimeout(() => this.inputEl.focus(), 280);
    this.onVisibilityChange?.(true);
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.classList.remove('open');
    this.inputEl.blur();
    this.onVisibilityChange?.(false);
  }

  isVisible() {
    return this.isOpen;
  }

  onVisibility(cb: (open: boolean) => void) {
    this.onVisibilityChange = cb;
  }

  append(msg: ChatMsg) {
    this.messages.push(msg);
    if (this.messages.length > MAX_MESSAGES) {
      this.messages.shift();
      const firstChild = this.messagesEl.querySelector('.chat-msg');
      if (firstChild) firstChild.remove();
    }

    // Remove empty-state
    const empty = this.messagesEl.querySelector('.chat-empty');
    if (empty) empty.remove();

    const isOwn = msg.playerIndex === this.myPlayerIndex;
    const time = new Date(msg.timestamp).toLocaleTimeString('tr-TR', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const msgEl = document.createElement('div');
    msgEl.className = 'chat-msg' + (isOwn ? ' own' : '');
    msgEl.innerHTML = `
      <div class="chat-msg-head">
        <span class="chat-msg-name">${this.escape(msg.playerName)}</span>
        <span class="chat-msg-time">${time}</span>
      </div>
      <div class="chat-msg-body">${this.escape(msg.message)}</div>
    `;
    this.messagesEl.appendChild(msgEl);

    // Auto-scroll if near bottom (or always)
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }

  private submit() {
    const text = this.inputEl.value.trim().slice(0, MAX_INPUT_LEN);
    if (!text) return;
    this.onSend(text);
    this.inputEl.value = '';
    this.sendBtn.disabled = true;
  }

  private escape(s: string) {
    return s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  destroy() {
    this.root.remove();
  }
}
