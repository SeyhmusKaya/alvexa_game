/**
 * SoundManager.ts
 * Tum ses efektlerini merkezi olarak yoneten sinif.
 * Okey101Scene'den ayrilmis, bagimsiz bir manager.
 */

export class SoundManager {
  private scene: Phaser.Scene;
  private sounds: Map<string, Phaser.Sound.BaseSound> = new Map();
  private _muted = false;

  // Ses dosyasi anahtarlari
  static readonly KEYS = {
    PICK:       'sfx-pick',
    PLACE:      'sfx-place',
    DRAW:       'sfx-draw',
    TAS_ISLE:   'sfx-tas-isle',
    EL_ACMA:    'sfx-el-acma',
    SERI_DIZ:   'sfx-seri-diz',
    CIFT_DIZ:   'sfx-cift-diz',
  } as const;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  /**
   * Phaser preload() icinde cagir.
   */
  preload() {
    this.scene.load.audio(SoundManager.KEYS.PICK,     '/assets/sounds/tas-alma.wav');
    this.scene.load.audio(SoundManager.KEYS.PLACE,    '/assets/sounds/tas-birakma.wav');
    this.scene.load.audio(SoundManager.KEYS.DRAW,     '/assets/sounds/tas-atma.wav');
    this.scene.load.audio(SoundManager.KEYS.TAS_ISLE, '/assets/sounds/tas-isle.wav');
    this.scene.load.audio(SoundManager.KEYS.EL_ACMA,  '/assets/sounds/el-acma.wav');
    this.scene.load.audio(SoundManager.KEYS.SERI_DIZ, '/assets/sounds/seri-diz.wav');
    this.scene.load.audio(SoundManager.KEYS.CIFT_DIZ, '/assets/sounds/cift-diz.wav');
  }

  /**
   * Phaser create() icinde cagir.
   */
  create() {
    for (const key of Object.values(SoundManager.KEYS)) {
      if (this.scene.cache.audio.has(key)) {
        this.sounds.set(key, this.scene.sound.add(key));
      }
    }
  }

  /** Herhangi bir ses calar */
  play(key: string) {
    if (this._muted) return;
    const sfx = this.sounds.get(key);
    if (sfx) sfx.play();
  }

  playPick()    { this.play(SoundManager.KEYS.PICK); }
  playPlace()   { this.play(SoundManager.KEYS.PLACE); }
  playDraw()    { this.play(SoundManager.KEYS.DRAW); }
  playTasIsle() { this.play(SoundManager.KEYS.TAS_ISLE); }
  playElAcma()  { this.play(SoundManager.KEYS.EL_ACMA); }
  playSeriDiz() { this.play(SoundManager.KEYS.SERI_DIZ); }
  playCiftDiz() { this.play(SoundManager.KEYS.CIFT_DIZ); }

  get muted(): boolean { return this._muted; }

  toggleMute(): boolean {
    this._muted = !this._muted;
    this.scene.sound.mute = this._muted;
    return this._muted;
  }

  setMute(value: boolean) {
    this._muted = value;
    this.scene.sound.mute = value;
  }

  destroy() {
    this.sounds.forEach(s => s.destroy());
    this.sounds.clear();
  }
}
