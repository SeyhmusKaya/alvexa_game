# CLAUDE.md - Alvexa Game Provider Platform

> Son guncelleme: 2026-04-19 (v10 — Faz 1 TAMAMLANDI: any tipleri kaldirildi + OkeyTile sync + 151/16 spec)
> Bu dosya projenin tum teknik bilgilerini, mimari kararlarini, bilinen hatalari, guvenlik acikliklari ve gelistirme yol haritasini icerir. Claude ile calisirken temel referans belgesidir.

---

## 1. Proje Genel Bakis

**Alvexa**, Ezugi ve Pragmatic Play benzeri bir B2B oyun provider platformudur. Ilk urun olarak **101 Okey** multiplayer oyunu gelistirilmektedir.

### Hedef
- Turkiye pazarina yonelik gercek parali cok oyunculu kart/tas oyunlari platformu
- Operator entegrasyonu (Seamless Wallet API) ile dis operatorlerin oyunlari kendi kasalarindan oynatabilmesi
- Ilerde Pisti, Batak, Tavla gibi oyunlarin ayni platform uzerinden sunulmasi

### Teknoloji Stack
| Katman | Teknoloji | Versiyon |
|--------|-----------|----------|
| Backend (Game Server) | NestJS, Socket.IO, TypeORM | NestJS 11, Socket.IO 4.8 |
| Database | MySQL | 8.x |
| Frontend (Game) | Phaser 3, Socket.IO Client, TypeScript | Phaser 3.90, Vite 7.x |
| Frontend (Web) | React, Vite, JSX | React 19 |
| Runtime | Node.js | 20+ |

### Proje Yapisi
```
alvexa_game/
├── game-server/                    # NestJS backend
│   └── src/
│       ├── main.ts                 # Bootstrap, port 3000
│       ├── app.module.ts           # Root module, TypeORM config
│       └── game/
│           ├── game.logic.ts       # Saf oyun kurallari (stateless fonksiyonlar, 472 satir)
│           ├── game.service.ts     # Oda, oyuncu, tur yonetimi (stateful, 1679 satir - REFACTOR GEREKLI)
│           ├── game.gateway.ts     # WebSocket event handler (581 satir)
│           ├── game.module.ts      # NestJS module
│           └── entity/             # TypeORM entities
│               ├── user.entity.ts
│               ├── room.entity.ts
│               ├── transaction.entity.ts
│               └── game-history.entity.ts
├── games-frontend/
│   └── okey-client/                # Phaser 3 oyun istemcisi
│       └── src/
│           ├── main.ts
│           ├── game/
│           │   ├── NetworkManager.ts    # Socket.IO client wrapper (183 satir)
│           │   ├── okeyLogic.ts         # Client-side oyun yardimcilari
│           │   ├── GameConfig.ts        # Oyun context/session
│           │   ├── scenes/
│           │   │   ├── Okey101Scene.ts  # Ana oyun sahnesi (4853 satir - REFACTOR SART)
│           │   │   └── LobbyScene.ts    # Lobi ekrani
│           │   └── ui/
│           │       ├── GameResultOverlay.ts
│           │       ├── ExitConfirmationModal.ts
│           │       └── LobbyUI.ts
│           └── api/
│               └── sessionApi.ts
├── alvexa-company/                 # React sirket sitesi + Admin Panel (JSX)
├── CLAUDE.md                       # Bu dosya
├── PROMPTS.md                      # Gelistirme prompt sablonlari
└── important.md                    # Proje hedefleri ve yol haritasi (TODO: olusturulacak)
```

---

## 2. Mimari Kararlar

### Neden Bu Stack?
- **NestJS**: Modular yapi, TypeORM entegrasyonu, WebSocket gateway destegi, decorator-based DI
- **Socket.IO**: Oturumlu baglanti, oda (room) yonetimi, fallback transport, reconnection
- **Phaser 3**: Canvas-based 2D render, performansli tile/sprite yonetimi, mobil uyumlu
- **TypeORM + MySQL**: Transactional financial data icin, relation/migration destegi
- **Monolith-first**: Henuz microservice ayrimina gidilmedi. game.service.ts icinde oda, oyuncu, bahis, bot, timer hepsi bir arada

### Event-Driven Yaklasim
- Tum oyun aksiyonlari WebSocket event'leri uzerinden yonetilir
- **Server authoritative**: Tum game state server'da tutulur, client sadece gorsel render yapar
- Client tarafindan gelen tile ID'leri server'da dogrulanir (ownership check)

### State Yonetimi
- Oda state'leri `Map<string, GameRoom>` olarak bellekte tutulur
- Her state degisikliginde `saveRoomToDB()` ile MySQL'e persist edilir
- Sunucu restart'inda DB'den yuklenip bellek state'i olusturulur

### Bot Sistemi
- Her bos slot otomatik bot ile doldurulur (1 gercek oyuncu + 3 bot)
- Bot AI: Greedy algorithm (findBestSets/findBestPairs) + heuristic discard
- Timeout olan oyuncularin turlari `playBotTurn()` ile otomatik oynanir
- Disconnect olan oyuncular 60 saniye grace period sonrasi bot'a donusturulur

### Veri Akisi Diyagrami
```
Client (Phaser 3)
  │
  ├── NetworkManager.ts (Socket.IO emit/listen)
  │     │
  │     ▼
  │   game.gateway.ts (@SubscribeMessage)
  │     │
  │     ▼
  │   game.service.ts (state mutation + iş mantigi)
  │     │
  │     ├── game.logic.ts (saf fonksiyonlar: validation, skor, AI)
  │     ├── Entity repositories (TypeORM: User, Room, Transaction, GameHistory)
  │     └── In-memory Map<string, GameRoom>
  │
  └── Okey101Scene.ts (gorsel render, UI)
```

---

## 3. Kod Standartlari

### TypeScript Kurallari
- Strict mode ACIK olmali (simdi kapali -- acilmasi gerekiyor)
- Interface'ler `I` prefix'i olmadan: `Player`, `GameRoom`, `GameSettings`
- Enum'lar PascalCase: `TransactionReason.GAME_WIN`
- Dosya isimlendirme: kebab-case (`game-history.entity.ts`)
- NestJS dekoratorleri: `@Injectable()`, `@SubscribeMessage()`, `@WebSocketGateway()`

### Naming Conventions
- WebSocket event'leri: snake_case (`draw_tile`, `game_started`, `round_ended`)
- Fonksiyonlar: camelCase (`drawTile`, `discardTile`, `calculateScores`)
- Entity class'lari: PascalCase (`User`, `Room`, `Transaction`)
- Sabitler: UPPER_SNAKE_CASE (`TURN_DURATION`, `RESTART_DELAY_SEC`)
- Manager class'lari: PascalCase + sonek (`BoardRenderer`, `RackManager`, `TurnEngine`)

### Dosya Organizasyonu
- Her oyun icin ayri modul: `game/` (Okey), ilerde `pisti/`, `batak/`
- Entity'ler ilgili modulun `entity/` alt klasorunde
- UI component'leri `ui/` alt klasorunde
- Scene'ler `scenes/` alt klasorunde
- Manager'lar `managers/` alt klasorunde
- Backend servisleri `services/` alt klasorunde
- Sabitler `*.constants.ts` dosyalarinda

### Renk Paleti (UI)
```
Ana arkaplan:    #0f172a  (slate-900)
Kart arkaplan:   #1e293b  (slate-800)
Stroke:          #334155
Birincil metin:  #e2e8f0
Ikincil metin:   #94a3b8
Altin vurgu:     #fbbf24  (odul, joker)
Yesil vurgu:     #4ade80  (basari, seri ac)
Kirmizi vurgu:   #ef4444  (hata, ceza)
Teal buton:      #0f766e
```

### Import Sirasi (Yeni Standart)
```typescript
// 1. Node.js built-in modulleri
// 2. NestJS framework modulleri
// 3. Ucuncu parti kutuphane modulleri
// 4. Proje ici modul/dosya modulleri
// 5. Sabitler ve tipler
```

---

## 4. Gelistirme Kurallari

### YAPILMASI GEREKENLER
- Her yeni ozellik icin once backend event + service method yaz, sonra frontend
- Server-side validation her zaman yap (client'a guvenme)
- Financial islemler icin transaction log olustur
- State degisikligi sonrasi `saveRoomToDB()` cagir
- Error response'larinda Turkce kullanici mesaji don
- console.log yerine structured logging kullan (hedef)
- Magic number'lara sabit tanimla (101, 202, 20000 vb.)
- Her fonksiyona JSDoc yorum ekle (parametreler, donus tipi, yan etkiler)
- Yeni WebSocket event eklediginde bu dosyadaki protocol tablosunu guncelle

### YAPILMAMASI GEREKENLER
- Client-side'da oyun state'i uretme/degistirme (server authoritative)
- Database credential'lari kodda hardcode etme (su an oyle, duzeltilmeli)
- `any` type kullanmaktan kacin (su an cok var, azaltilmali)
- Magic number kullanma, sabitleri tanimla
- Tek dosyada 500+ satir birakma (Okey101Scene.ts 4853 satir -- refactor sart)
- `synchronize: true` production'da **ASLA** kullanma
- `fullStateDebug` kullanma -- TAMAMEN KALDIRILMALI
- Ayni event listener'i birden fazla kez tanimlama

### KIRMIZI CIZGILER
- Gercek para islemi yapan herhangi bir kodda race condition olmamali
- Oyuncu balance'i negatife dusurulememeli (su an dusebiliyor -- fix gerekli)
- RNG (random number generation) manipule edilememeli
- Socket event'lerinde authentication olmadan islem yapilamamali (su an yok)
- Discard edilen tasin geri alinamamasi garanti edilmeli (state integrity)
- Rakip oyuncunun eli hicbir sekilde client'a gonderilmemeli

---

## 5. Oyun Mantigi Kurallari (101 Okey)

### Temel Kurallar
- 106 tas: 4 renk x 13 deger x 2 set = 104 + 2 sahte okey = 106
- Renkler: yellow, blue, black, red (+ joker rengi)
- Dagitim: Oyuncular 21-21-21-22 tas alir (ilk oyuncu 22)
- Gosterge tasi: Sahte okey olamaz. Rastgele secilir.
- Joker (Okey): Gosterge + 1 (13 ise 1 olur). Ayni renk, bir sonraki deger.
- Sahte Okey: Joker gorunumlu, 2 adet. Her zaman joker degeri/rengi ile davranir.

### Acma Kurallari
- **Seri Acma**: Minimum toplam 101 puan. 3+ taslik setler (run veya group).
  - Run: Ayni renk, ardisik degerler (ornek: Kirmizi 4-5-6)
  - Group: Ayni deger, farkli renkler (ornek: 7-Kirmizi, 7-Mavi, 7-Siyah)
- **Cift Acma**: Minimum 5 cift. Ayni renk + ayni deger = 1 cift.
- Seri actiysan cift acamazsin (ve tersi)
- Joker (real) herhangi bir tasi temsil edebilir (wildcard)

### Folded Mode (Katlamali) -- EKSIK IMPLEMENTASYON
- Schema mevcut: `room.maxSeriesOpenValue`, `room.maxPairOpenCount`
- `GameSettings.isFolded` flag'i mevcut
- **Eksik kurallar:**
  - Her acma onceki acmadan daha yuksek olmali
  - Seri icin: Toplam puan > onceki en yuksek seri puani (`maxSeriesOpenValue`)
  - Cift icin: Cift sayisi > onceki en yuksek cift sayisi (`maxPairOpenCount`)
  - "Pas gec" aksiyonu yok (yeni `skip_open` event'i gerekli)
  - Tum oyuncular pas gecince folded round sifirlanir veya tur biter
  - UI'da "Minimum X puan acmalisiniz" mesaji gosterilmeli
  - Pas gec butonu folded modda gorunur olmali

### Skor Hesaplama
| Durum | Ceza/Odul | Aciklama |
|-------|-----------|----------|
| Eli hic acamayan | +202 puan | Sabit ceza |
| Eli acmis, bitirememisin | +kalan tas degerleri toplami | Cift actiysa x2 |
| Elde joker (real) kaldi | +101 ekstra | Joker tutma cezasi |
| Joker (okey) atma | +101 | Atma aninda uygulanir |
| Kazanan (eli bitiren) | -101 puan | Bonus |
| Co-op modu | Takim toplami | P0+P2 vs P1+P3 |
| Deste bitmesi | En dusuk cezali kazanir | Esitlik: isDraw=true |

### Tur Mekanigi
- 20 saniye tur suresi (TURN_DURATION = 20000ms)
- Seri/cift acinca +15 saniye eklenir
- Timeout olursa otomatik bot oynar (cek + at)
- Deste biterse round biter (en dusuk cezali kazanir)

### Pick Discard (Sol Oyuncudan Alma)
- Soldaki oyuncunun son attigi tasi alabilirsin
- Aldiysan: Ya o tasi kullanarak el ac, ya da desteden normal cekmis gibi elinde tutup tas at; veya geri birak
- **Geri birakma ceza yok**: Alinan tasi soldaki atik yigina geri birakirsan ceza uygulanmaz. `hasDrawnThisTurn=false` yapilir, tekrar cekmek zorundasin.
- **Client uygulama**: Tasi sol atik alanina surukleyip birak (>40px drag esigi) → `revert_pick_discard` emit
- **Timeout otomasyonu**: Tur suresi dolarken elinde picked tile varsa sistem otomatik geri birakir (ceza 0), sonra desteden cekip heuristik ile tas atar. Server `player_reverted_discard` event'ine `autoReverted: true` ekler.
- `player.pickedTileId` ile takip edilir

### Tas Isleme (Process Tile)
- **On kosul**: Elini acmis olmalisin (seri VEYA cift). `player.openedSets.length > 0 || player.openedPairs.length > 0` olmali, yoksa "Önce elinizi açmalısınız" hatasi.
- **Ne yapar**: Istaka'daki bir tasi sen veya baska bir oyuncunun acilmis seri/grubuna ekler:
  - Run (ardisik seri): Sadece baslangic veya sona eklenebilir (ornek: 5-6-7 kirmizi → 4 kirmizi veya 8 kirmizi)
  - Group (ayni deger farkli renk): Herhangi bir pozisyona eklenebilir (ornek: 7-kirmizi/7-mavi/7-siyah → 7-sari)
- **Client 2 mod**:
  1. **Manuel drag**: Istaka'daki uygun tas (pip kirmizi highlight) → rack ustune surukle + birak → `process_tile` emit (`batch: false`). **Undo edilebilir**.
  2. **TAŞLARI IŞLE butonu**: Tum `processable=true` markali taslari sirayla (280ms arayla) emit eder (`batch: true`). **Undo kapali** — toplu islem geri alinamaz.
- **Server validasyon**: `isValidSeries` ile yeni set dogrulanir, gecersizse reddedilir.
- **Highlight**: `checkProcessableTiles()` her turda calisir, uygun istaka taslari pip'ine kirmizi cerceve koyar.

### Geri Al (Undo Last Action)
Son yapilan geri-alinabilir aksiyonu iade eder. Sadece **kendi turunda** ve **discard edilmeden once** calisir.

| Son aksiyon | GERI AL sonucu |
|---|---|
| `open` (seri/cift actin) | Tum acilmis taslar istakaya geri doner + **101 puan ceza**, `openedSets/Pairs` temizlenir |
| `process` (tekil manuel drag ile islenen tas) | Son islenen tas istakaya geri doner, ceza YOK |
| `batch_process` (ISLE butonu ile toplu islem) | Reddedilir: "Toplu işleme geri alınamaz" |
| yok | Reddedilir: "Geri alınacak işlem yok" |

**State takibi:** `Player.lastAction` alani. `openSeries`/`openPairs`/`processTile` tarafindan set edilir. `advanceTurn` (discard sonrasi), round basi, veya basarili `undoLastAction` sonrasi `undefined` olur — tek kullanimlik.

### Tur Akis Diyagrami
```
Tur Baslangici
  │
  ├── Oyuncu desteden tas ceker (draw_tile)
  │   VEYA
  ├── Oyuncu soldakinin attigini alir (pick_discard)
  │     ├── Basarili acma yapar → devam
  │     └── Geri birakir (revert_pick_discard) → ceza yok, tekrar cekmek zorunda
  │
  ├── [Opsiyonel] Tas isler (process_tile, batch flag ile tekil/toplu ayrimi)
  ├── [Opsiyonel] Geri Al (undo_action) → son aksiyona gore:
  │     ├── open     → istakaya geri topla + 101 ceza
  │     ├── process  → tekil tasi geri al, ceza yok
  │     └── batch    → RED
  │
  ├── [Opsiyonel] Seri acar (open_series) → +15s bonus sure
  ├── [Opsiyonel] Cift acar (open_pairs) → +15s bonus sure
  ├── [Opsiyonel] Tas isler (process_tile)
  │
  ├── Tas atar (discard_tile) → siradaki oyuncuya gec
  │   VEYA
  └── Eli bitirir (finish_hand) → round_ended tetiklenir
```

---

## 6. WebSocket Protocol

### Client -> Server Events
| Event | Payload | Aciklama |
|-------|---------|----------|
| `list_rooms` | - | Oda listesini iste |
| `join_room` | `{ roomId, name, userId?, roomSettings?, autoStart? }` | Odaya katil |
| `start_game` | `{ roomId }` | Oyunu baslat |
| `draw_tile` | `{ roomId }` | Desteden tas cek |
| `discard_tile` | `{ roomId, tileId }` | Tas at |
| `pick_discard` | `{ roomId }` | Soldakinin attigini al |
| `revert_pick_discard` | `{ roomId, userId? }` | Alinan tasi geri birak (ceza yok) |
| `open_series` | `{ roomId, sets[][], userId? }` | Seri ac |
| `open_pairs` | `{ roomId, pairs[][], userId? }` | Cift ac |
| `process_tile` | `{ roomId, tileId, targetPlayerId, targetSetIndex, position?, batch?, userId? }` | Tasi acilmis seriye isle. `batch:true` → ISLE butonu toplu, undo kapali. `batch:false/undefined` → tekil manuel drag, undo acik |
| `undo_action` | `{ roomId, userId? }` | Son aksiyonu geri al (dispatch: open/process/batch) |
| `skip_open` | `{ roomId, userId? }` | Folded mode: Pas gec |
| `chat_message` | `{ roomId, message, userId? }` | Chat mesaji gonder |
| `hint_request` | `{ roomId, userId? }` | Ipucu iste (sadece kendi turunda) |
| `send_emoji` | `{ roomId, emojiId, userId? }` | Emoji gonder (0..N sabit set, EMOJI_SET client+server) |
| `finish_hand` | `{ roomId, tileId, userId? }` | Son tasi at ve eli bitir |

### Server -> Client Events
| Event | Payload | Aciklama |
|-------|---------|----------|
| `room_list` | `Room[]` | Oda listesi |
| `room_state` | `{ room, myPlayerIndex }` | Tam oda durumu |
| `player_joined` | `{ playerIndex, player }` | Yeni oyuncu katildi |
| `player_left` | `{ playerIndex }` | Oyuncu ayrildi |
| `game_started` | `{ deckCount, indicator, jokerColor, jokerValue, settings, players }` | Oyun basladi |
| `draw_success` | `{ tile, deckCount }` | Tas cekildi (sadece cekene) |
| `player_drew` | `{ playerIndex, deckCount }` | Oyuncu tas cekti (herkese) |
| `player_discarded` | `{ playerIndex, discardedTile, nextTurnIndex, okeyDiscarded? }` | Tas atildi |
| `player_opened_series` | `{ playerIndex, sets, score }` | Seri acildi |
| `player_opened_pairs` | `{ playerIndex, pairs, score }` | Cift acildi |
| `tile_processed` | `{ playerIndex, processedTileId, targetPlayerId, targetSetIndex, newSet }` | Tas islendi |
| `player_picked_discard` | `{ playerIndex, tile }` | Soldakinden tas alindi |
| `player_reverted_discard` | `{ playerIndex, penalty, tile, autoReverted? }` | Tas geri birakildi. `autoReverted=true` → timeout muafiyeti |
| `player_took_back` | `{ playerIndex, penalty, handSize }` | Oyuncu acilmis eli geri topladi (+101 ceza). `undo_action` sonucunda yayinlanir |
| `player_undid_process` | `{ playerIndex, tileId, tile, targetPlayerId, targetSetIndex, newSet, handSize }` | Oyuncu son tekil islenen tasi geri aldi (ceza yok) |
| `player_skipped_open` | `{ playerIndex }` | Folded mode: oyuncu pas gecti |
| `hint_response` | `{ suggestedTileIds: number[], suggestedType: 'series' \| 'pairs', score }` | Ipucu cevabi — sadece isteyene gider |
| `new_chat_message` | `{ playerIndex, playerName, message, timestamp }` | Yeni chat mesaji |
| `new_emoji` | `{ playerIndex, emojiId }` | Oyuncu emoji attı — kartinin yaninda 2sn buyuk pop animasyon |
| `round_ended` | `{ winnerIndex, winnerIndices, isDraw, scores, scoresTable, reason, gameOver, currentRound, totalRounds, entryFee, prizeWon }` | Tur bitti |
| `game_over` | `{ winnerIndex, winnerIndices, isDraw }` | Oyun bitti |
| `hand_update` | `{ hand }` | El guncellendi |
| `player_score_update` | `{ playerIndex, scoreDelta }` | Skor guncellendi |
| `error` | `{ message }` | Hata mesaji (Turkce) |

### Planlanmis Yeni Event'ler (Henuz Implement Edilmemis)
| Event | Yon | Payload | Aciklama |
|-------|-----|---------|----------|
| ~~`send_emoji`~~ | — | — | Implement edildi — §6 Client->Server tablosuna bak |
| ~~`new_emoji`~~ | — | — | Implement edildi — §6 Server->Client tablosuna bak |

---

## 7. Database Schema

### users
| Kolon | Tip | Varsayilan | Aciklama |
|-------|-----|-----------|----------|
| id | INT (PK, AUTO) | - | |
| username | VARCHAR(191) UNIQUE | - | |
| chips | INT | 1000 | Oyuncunun bakiyesi |
| currency | VARCHAR(10) | 'TL' | |
| wins | INT | 0 | |
| losses | INT | 0 | |
| createdAt | TIMESTAMP | NOW | |
| updatedAt | DATETIME | NULL | |

> EKLENECEK: `password_hash`, `email`, `role` (player/admin), `is_banned`, `ban_reason`, `last_login`

### rooms
| Kolon | Tip | Aciklama |
|-------|-----|----------|
| id | VARCHAR(191) PK | |
| players | TEXT (JSON) | Oyuncu listesi (4 slot) |
| deck | TEXT (JSON) | Kalan deste |
| discardPiles | TEXT (JSON) | 4 oyuncunun atik yiginlari |
| indicator | TEXT (JSON) | Gosterge tasi |
| jokerColor | VARCHAR | |
| jokerValue | INT | |
| turnIndex | INT | Sira kimdeyse |
| isGameStarted | BOOLEAN | |
| settings | TEXT (JSON) | GameSettings objesi |
| currentRound | INT | |
| currency | VARCHAR(10) | |
| maxSeriesOpenValue | INT | Folded mode icin |
| maxPairOpenCount | INT | Folded mode icin |
| createdAt | TIMESTAMP | |

### transaction
| Kolon | Tip | Aciklama |
|-------|-----|----------|
| id | UUID PK | |
| userId | INT (FK -> users.id) | |
| amount | INT | Pozitif veya negatif |
| reason | ENUM | GAME_WIN, GAME_LOSS, DAILY_BONUS, INITIAL_BONUS, GAME_FEE |
| relatedGameId | VARCHAR | Iliskili oda ID'si |
| createdAt | TIMESTAMP | |

> EKLENECEK: `balance_before`, `balance_after`, `idempotency_key` (UUID, unique)

### game_history
| Kolon | Tip | Aciklama |
|-------|-----|----------|
| id | UUID PK | |
| roomId | VARCHAR | |
| players | JSON | |
| winnerName | VARCHAR | |
| scores | JSON | |
| startTime | TIMESTAMP | |
| endTime | DATETIME | |

### Planlanmis Tablolar (Henuz Olusturulmamis)
| Tablo | Amac |
|-------|------|
| `operators` | Operator kayitlari (id, name, api_key_hash, wallet_endpoint, status) |
| `session_tokens` | Launch URL token'lari (token, playerId, operatorId, expiresAt) |
| `admin_actions` | Admin islem loglari (adminId, action, targetId, reason, createdAt) |

### Migration Stratejisi
- **Su an `synchronize: true` -- TEHLIKELI, production'da kapatilmali**
- TypeORM migration'a gecis yapilmali: `npm run migration:generate`, `npm run migration:run`
- Her schema degisikligi icin migration dosyasi olusturulmali
- Migration dosyalari `game-server/src/migrations/` altinda tutulacak

---

## 8. Security Kurallari

### Mevcut Guvenlik Aciglari — Durum

| # | Acik | Durum | Aciklama |
|---|------|-------|----------|
| 1 | **fullStateDebug** | ✅ CLOSED | Server tarafi tamamen temizlendi, client legacy fallback'ler kaldirildi |
| 2 | **Hardcoded DB credentials** | ✅ CLOSED | ConfigModule + .env/.env.example kurulu (`DB_HOST/DB_USERNAME/DB_PASSWORD/DB_DATABASE`) |
| 3 | **Authentication** | ✅ CLOSED | **Backend**: `AuthModule` + `POST /auth/register` + `/login` + `/refresh` + `GET /auth/me` (JWT guard), bcrypt 10 rounds, JWT access (15m) + refresh (7d), User entity `passwordHash/email/role/lastDailyBonusAt`. `AuthService.verifyToken` access-only. `JwtAuthGuard` + `@Roles('admin')`. **WS handshake**: opsiyonel token verify → `client.data.auth`. **Client**: `LoginModal` + **`authFetch.ts`** (401 → auto-refresh → retry, tek-uçuşlu pattern), `localStorage` accessToken+refreshToken+profile. **Guest upgrade**: register mevcut guest ustune yazar. **Admin API**: `/admin/users`, `/admin/rooms`, `/admin/stats`. **Bonus API**: `GET /bonus/daily` (status) + `POST /bonus/daily/claim` (+100 chip / 24h). |
| 4 | **Negatif chip balance** | ✅ CLOSED | joinRoom'da DB check + startGame'de in-memory check + saveGameResult'da `Math.max(0, ...)` floor |
| 5 | **Input validation yok** | ✅ CLOSED | Tum WebSocket event'leri icin DTO var (JoinRoom/DiscardTile/OpenSeries/OpenPairs/FinishHand/ProcessTile/TakeBack/ChatMessage/SkipOpen/SwapJoker/RoomId), hepsi userId icerir; ValidationPipe global |
| 6 | **synchronize: true** | ✅ CLOSED | Prod'da `false` (NODE_ENV check). `src/data-source.ts` + `src/migrations/` + `migration:generate/run/revert/show` scripts hazir; `1742428800000-InitialSchema.ts` mevcut. Prod: `NODE_ENV=production npm run migration:run`. |
| 7 | **Rate limiting** | ✅ CLOSED | `@nestjs/throttler` HTTP icin global (short/medium/long). WS-level middleware (`ws-rate-limit.ts`) her socket packet'i event adina gore cooldown check eder: draw/discard 150ms, open 500ms, chat 500ms, list 1000ms vs. Ihlal eden paket drop + `error` emit edilir. |
| 8 | **CORS wildcard** | ✅ CLOSED | Regex whitelist localhost:5173/3001-3005 (main.ts) |
| 9 | **CSPRNG** | ✅ CLOSED | Shuffle + dealer selection + bot discard hepsi `crypto.randomInt` kullaniyor |
| 10 | **Financial integrity** | ✅ CLOSED | Kaybedenlerin chip'i DB'ye persist, kazananin net'i (prize-bet), GAME_WIN/GAME_LOSS transaction log |

### fullStateDebug Detayli Analiz
**Dosya:** `game.gateway.ts` -- `game_started` ve `finish_hand` event'lerinde `fullStateDebug` key'i ile tum oda state'i (diger oyuncularin elleri dahil) gonderiliyor.

**Dosya:** `NetworkManager.ts` satir 110 -- `room_state` handler'inda `fullStateDebug: room` olarak tum oda objesini client-side event'e iletiyor.

**Etki:** Bir oyuncu browser DevTools'tan diger oyuncularin ellerini gorebilir.

**Duzeltme Plani:**
1. `fullStateDebug` key'ini tum emit'lerden kaldir
2. `game_started` event'inde her oyuncuya sadece kendi elini gonder
3. `room_state` event'inde diger oyuncularin `hand` alanini `[]` olarak gonder
4. `draw_success` zaten sadece ilgili oyuncuya gidiyor (OK)
5. Client-side'da `fullStateDebug` kullanan tum yerleri temizle

### Guvenlik Yol Haritasi — Kalan Adimlar
1. ~~fullStateDebug~~ ✅
2. ~~Environment variables~~ ✅
3. ~~**JWT authentication**~~ ✅ — register/login/refresh endpoint'leri + LoginModal UI + guest upgrade + localStorage token + JwtAuthGuard + @Roles decorator
4. ~~**WebSocket auth guard**~~ ✅ MVP — handshake'te opsiyonel token dogrulama (`client.data.auth`), zorunlu mode env flag ile acilabilir
5. ~~Input validation tam kapsam~~ ✅
6. ~~Rate limiting (HTTP)~~ ✅ — WS-level full throttle hala ileri asama
7. ~~CORS whitelist~~ ✅
8. ~~**Financial transaction atomicity**~~ ✅ — `saveGameResult` tum DB writes tek `manager.transaction()` icinde, her user `lock: pessimistic_write` ile locklu. Tx fail → rollback → hic commit yok.
9. ~~**Anti-cheat**~~ ✅ — `drawTile`: `hasDrawnThisTurn` guard; `openSeries`: set.length≥3 + tile ownership + min 101 puan Türkçe hata; `openPairs`: pair.length==2 + ownership; `finishHand`: tile-in-hand + hasDrawnThisTurn; `processTile`: tile ownership + hedef set varlığı
10. ~~CSPRNG~~ ✅
11. ~~**Migration altyapisi**~~ ✅ — `src/data-source.ts` + `src/migrations/` + scripts (generate/run/revert/show), prod `synchronize:false`

---

## 9. Bilinen Hatalar & Bug Fix Planlari

### ✅ BUG-001: fullStateDebug (CLOSED)
Server tum emit'lerden temizlendi. Client'ta `Okey101Scene.ts` icindeki legacy fallback'ler kaldirildi. `serializeRoomForPlayer` ile rakip elleri maskelenir.

### ✅ BUG-002: Duplicate Event Listener (CLOSED)
`NetworkManager.ts` `round_ended`/`game_over` listener'lari tek instance. `destroy()` tum listener'lari temizliyor.

### ✅ BUG-003: Negatif Chip Balance + Financial Integrity (CLOSED)
- `joinRoom` DB check (`dbUser.chips < betAmount` → error)
- `startGame` in-memory guard (yetersiz ise pot'a katki 0)
- `saveGameResult` her oyuncu icin `user.chips += chipChange` (winner = +net, loser = -bet), `Math.max(0,...)` floor
- Kazanan ve kaybeden icin transaction log (GAME_WIN / GAME_LOSS)

### ✅ BUG-004: saveGameResult winnerIds Tip Tutarsizligi (CLOSED)
`saveGameResult` sadece `string[]` kabul ediyor. Tum call site'lar normalize edilmis array gonderiyor; `typeof === 'string'` branch'leri kaldirildi.

### 🟡 BUG-005: Duplicate Round-End Logic (PARTIAL CLOSED)
`drawTile` deck-empty bloku `finalizeRoundDeckEmpty()` yardimcisina delege edildi. `discardTile` deck-empty bloku finish_type/okeyDiscarded ile intertwined oldugu icin refactor ileri asama; ayrica P0 refactor fazinda ScoringEngine/TurnEngine ayrildiginda unify edilecek.

### ✅ BUG-006: scheduleAutoRestart Gateway Erisimi (CLOSED)
`room.onAutoRestart?: (room) => void` callback pattern eklendi. Gateway `handleStartGame` + `broadcastGameStarted` yardimcisi kuruluyor, `onAutoRestart = (r) => this.broadcastGameStarted(roomId, r)` set ediyor. Service restart ettiginde callback tetiklenir, Gateway yeni `game_started` broadcast yapar + timer kurar + bot turu basliyor.

### ✅ BUG-007: game_started Oyuncu Eli Gizleme (CLOSED)
`serializeRoomForPlayer` ile her oyuncuya sadece kendi eli gonderilir, rakip hand `[]`.

---

## 10. Testing Stratejisi

### Mevcut Durum (2026-04-19)
- **151 test gecer** (`npm test`) — 16 spec dosyasi aktif
- `game.logic.spec.ts` (619 satir): createAllTiles, createInitialDeal (dealer + 22/21 tas), isValidSeries (run/group/joker), isValidPair, calculateSeriesPoints, findBestSets, findBestPairs, sortTiles
- `scoring.spec.ts` (186 satir): FinishType multiplier cases, winner bonus, joker penalty
- `finish-types.spec.ts` (69 satir): detectFinishType closed/double_okey/open_okey/gosterge
- `dealer-selection.spec.ts` (33 satir): dealer rastgelelik + 22-tas guvencesi
- `app.controller.spec.ts`: User repository mock ile Hello World testi
- `game.service.spec.ts`: 5 entity repo mock'u ile temel instantiation + getRoom/getPlayerIndex
- `game.gateway.spec.ts`: GameService mock ile instantiation
- `game-flow.integration.spec.ts`: Socket-siz integration — oda kurulumu, tas benzersizligi, playBotTurn invariant, undoLastAction dispatch, getHint, pot komisyon matematigi
- `wallet.service.spec.ts`: Seamless Wallet — lazy create, credit/debit, idempotency, insufficient balance, balance audit
- `bot-heuristics.spec.ts`: pickBestDiscardIndex saf fonksiyon — joker koruma, pair/neighbor tercih, izole tas atma
- `ws.e2e.spec.ts`: socket.io-client + gateway handshake + list_rooms round-trip
- `auth.service.spec.ts`: register (new/upgrade/conflict), login (success/fail), verifyToken (access/refresh separation), refresh, /auth/me, bcrypt roundtrip — 12 test
- `bonus.service.spec.ts`: getDailyStatus (yeni/cooldown/24h elapsed/not-found), claimDaily (success/cooldown reject/double-claim) — 8 test
- `operator.service.spec.ts`: create + apiKey hash, slug conflict/case, verifyApiKey, findById, createLaunchToken (TTL + initial balance), consumeLaunchToken (idempotent + expired) — 12 test

**Eksik:**
- Full socket-io WebSocket flow test (join → start event → discard emit → round_ended bekle)
- E2E WebSocket testleri yok
- Wallet/chip integrity test yok
- Coverage: `scoring.spec` + `game.logic.spec` agir, servis/gateway yuzeysel

### Gerekli Testler

#### Unit Tests (Oncelik: YUKSEK)
| Dosya | Test Dosyasi | Test Konulari |
|-------|-------------|---------------|
| `game.logic.ts` | `game.logic.spec.ts` | createAllTiles (106 tas), createInitialDeal (21-21-21-22), isValidSeries (run/group/joker), isValidPair, calculateSeriesPoints, findBestSets, findBestPairs, sortTiles |
| Skor Hesaplama | `scoring.spec.ts` | Kazanan (-101), acamayan (+202), kalan taslar, joker cezasi (+101), okey atma (+101), cift actiysa x2, co-op, deste bitmesi, multi-round |
| WalletService (ilerde) | `wallet.spec.ts` | debit, credit, rollback, negatif balance, atomicity, idempotency |

#### Integration Tests (Oncelik: ORTA)
- joinRoom -> startGame -> drawTile -> discardTile -> round_ended akisi
- openSeries ve openPairs tam akisi
- pick_discard -> revert_pick_discard akisi
- finish_hand akisi
- Reconnection flow (disconnect -> 60s -> bot donusumu)
- Bot conversion flow
- Multi-round game flow

#### E2E Tests (Oncelik: DUSUK)
- WebSocket baglanti + full game cycle
- Concurrent 4 oyuncu senaryolari
- Stress test: 100+ esanli oda

### Test Yazma Kurallari
```typescript
// Her test Turkce describe/it ile yazilsin
describe('createInitialDeal', () => {
  it('4 oyuncuya 21-21-21-22 tas dagitmali', () => { ... });
  it('gosterge tasi sahte okey olmamali', () => { ... });
  it('toplam 106 tas olmali', () => { ... });
});
```

---

## 11. Performance Kriterleri

### Hedefler
| Metrik | Hedef | Mevcut Durum |
|--------|-------|-------------|
| WebSocket event round-trip | < 100ms | Olculmuyor |
| Oda olusturma | < 50ms | Olculmuyor |
| Tas cekme/atma | < 30ms server-side | Olculmuyor |
| Ayni anda aktif oda | 1000+ | Test edilmemis |
| Client FPS | 60fps | ~60fps (hafif dusuyor) |
| Client memory | < 150MB | Olculmuyor |

### Bilinen Darbogazlar
1. **Bellek:** Tum room state'leri bellekte Map<string, GameRoom> -- sinir var
2. **I/O:** `saveRoomToDB()` her aksiyonda cagriliyor -- DB yazma bottleneck
3. **Timer:** Bot timer'lar `setTimeout` ile -- cok odada timer birikebilir
4. **Parse:** Okey101Scene.ts 4853 satir -- parse/compile suresi yuksek, mobile'da agir
5. **JSON serialize:** Room entity'sindeki JSON kolonlari her persist'te serialize/deserialize

### Iyilestirme Planlari
- **Kisa vade:** saveRoomToDB() debounce (100ms) veya sadece round sonu persist
- **Orta vade:** Redis caching ile hot path'i ayir
- **Uzun vade:** Room state sharding, horizontal scaling

---

## 12. Refactoring Oncelikleri

### P0 (ACIL) -- Calisilamaz Buyuklukte Dosyalar

#### `Okey101Scene.ts` parcalanmali (4853 satir -> hedef <300 satir/dosya):
```
games-frontend/okey-client/src/game/
├── scenes/
│   └── Okey101Scene.ts         # Sadece orchestration, <300 satir
├── managers/
│   ├── BoardRenderer.ts        # Masa, grid, gosterge, deck cizimi (~400 satir)
│   ├── RackManager.ts          # Istaka slotlari, drag & drop (~600 satir)
│   ├── PlayerUI.ts             # 4 oyuncu karti, avatar, isim, skor (~300 satir)
│   ├── TurnManager.ts          # Timer bari, tur kontrolu (~200 satir)
│   ├── ActionButtons.ts        # Seri/cift ac, isle, topla butonlari (~300 satir)
│   ├── DiscardManager.ts       # 4 atik yigini render ve etkilesim (~300 satir)
│   └── SoundManager.ts         # Ses efektleri yukleme/oynatma (~100 satir)
├── handlers/
│   └── GameEventHandler.ts     # Tum NetworkManager event listener'lar (~400 satir)
└── types.ts                    # Ortak tipler, interface'ler
```

**Refactoring Sirasi (en az bagimli olandan basla):**
1. `SoundManager.ts` -- Ses logic'i ayir (en bagimsiz)
2. `DiscardManager.ts` -- Atik yiginlari render
3. `PlayerUI.ts` -- Oyuncu karti render
4. `TurnManager.ts` -- Timer bar
5. `ActionButtons.ts` -- Butonlar
6. `BoardRenderer.ts` -- Masa/grid
7. `RackManager.ts` -- Istaka (en karmasik, en son)
8. `GameEventHandler.ts` -- Event listener'lar
9. `Okey101Scene.ts` temizle -- Sadece orchestration

**Onemli:** Her adimda mevcut islevsellik BOZULMAMALI. Her manager cikarildiktan sonra test et.

#### `game.service.ts` parcalanmali (1679 satir):
```
game-server/src/game/
├── services/
│   ├── RoomManager.ts          # Oda CRUD, DB persist, oyuncu ekleme/cikarma (~300 satir)
│   ├── TurnEngine.ts           # Tur yonetimi, timer, advance, timeout handling (~250 satir)
│   ├── ScoringEngine.ts        # Skor hesaplama, ceza, odul, round-end logic (~300 satir)
│   ├── BotEngine.ts            # Bot AI, playBotTurn, greedy algoritma (~200 satir)
│   ├── WalletService.ts        # Bahis, pot, odeme, debit/credit (~200 satir)
│   └── DisconnectHandler.ts    # Disconnect/reconnect/bot conversion (~150 satir)
├── game.service.ts             # Orchestrator, diger servisleri koordine eder (<300 satir)
├── game.constants.ts           # Tum sabitler
└── game.types.ts               # Player, GameRoom, GameSettings interface'leri
```

**Refactoring Sirasi:**
1. `game.constants.ts` -- Magic number'lari cikar
2. `game.types.ts` -- Interface'leri ayir
3. `ScoringEngine.ts` -- Skor hesaplama logic'ini cikar
4. `BotEngine.ts` -- Bot AI logic'ini cikar
5. `WalletService.ts` -- Finansal islemleri cikar
6. `DisconnectHandler.ts` -- Disconnect logic'ini cikar
7. `TurnEngine.ts` -- Tur yonetimini cikar
8. `RoomManager.ts` -- Oda CRUD'u cikar
9. `game.service.ts` -- Orchestrator'a donustur

### P1 (ONEMLI)
- DB credentials `.env`'ye tasinmali
- `any` type'lar kaldirilmali (ozellikle gateway payload'lari)
- Duplicate logic temizlenmeli (discardTile ve drawTile'da ayni round-end logic)
- Frontend/backend `OkeyTile` interface senkronize edilmeli (shared types paketi veya kopyalama)
- NetworkManager.ts'teki duplicate listener'lar temizlenmeli

### P2 (IYI OLUR)
- Magic number'lar constant'a cekilmeli
- `console.log` -> Structured logger (Winston/Pino)
- Custom exception class'lari (GameException, WalletException)
- JSDoc comment'ler eklenmeli

### Sabit Tanimlari Referansi
```typescript
// game-server/src/game/game.constants.ts (OLUSTURULACAK)
export const SCORE_OPENING_MINIMUM = 101;
export const PENALTY_NO_OPEN = 202;
export const PENALTY_OKEY_DISCARD = 101;
export const PENALTY_JOKER_IN_HAND = 101;
export const WINNER_BONUS = -101;
export const TURN_DURATION_MS = 20000;
export const TIMER_EXTENSION_MS = 15000;
export const DISCONNECT_GRACE_PERIOD_MS = 60000;
export const BOT_TURN_DELAY_MS = 5000;
export const RESTART_DELAY_MS = 10000;
export const INITIAL_CHIPS = 1000;
export const MIN_PAIRS_TO_OPEN = 5;
export const MIN_TILES_PER_SET = 3;
export const TOTAL_TILES = 106;
export const FAKE_OKEY_COUNT = 2;
export const PLAYER_COUNT = 4;
export const MAX_TILE_VALUE = 13;
export const CHAT_MAX_LENGTH = 200;
export const CHAT_RATE_LIMIT_PER_SEC = 2;
```

---

## 13. Eksik Ozellikler Detayli Listesi

### Oyun Mekanigi

#### Folded Mode Tam Implementasyonu
- **Durum:** Schema var, implementation eksik
- **Backend gereksinim:**
  - `openSeries` icinde: `totalPoints > room.maxSeriesOpenValue` kontrolu
  - `openPairs` icinde: `pairCount > room.maxPairOpenCount` kontrolu
  - Yeni `skipOpen` metodu ve `skip_open` event'i
  - Tum oyuncular pas gecti mi kontrolu
  - maxSeriesOpenValue ve maxPairOpenCount guncelleme
- **Frontend gereksinim:**
  - "Minimum X puan acmalisiniz" UI mesaji
  - "Pas Gec" butonu (folded modda gorunsun)
  - Pas gecen oyuncuya ikon gosterimi

#### Chat Sistemi
- **Backend:** `chat_message` ve `send_emoji` event'leri, rate limit, profanity filter
- **Frontend:** Acilir/kapanir panel, emoji butonlari, animasyonlu popup

#### Tutorial/Ogretici Mod
- **Hedef:** 5-7 adimlik rehberli oyun
- **Teknik:** Ayri TutorialScene.ts, scripted el ve deste, tooltip/highlight

#### Hint Sistemi
- **Backend:** Ipucu hakki takibi (hile onleme)
- **Frontend:** findBestSets/findBestPairs ile oneri, highlight

#### Animasyon Sistemi (Detayli Spec -- Bolum 16'ya bak)
- Tas cekme, tas atma, seri/cift acma, tur degisimi, timer uyarisi, oyun sonu

#### Diger
- [x] Undo/geri al — `undo_action` event, `undoLastAction()`, open/process/batch dispatch
- [x] Settings menusu — `SettingsModal.ts` (ses, otoSort, bildirim, localStorage)
- [x] Profile menusu — `ProfileModal.ts` (~170 satir): avatar (initial + renk hash), chip/kazan/kayıp/oran kartları, son 5 oyun geçmişi. LobbyUI'a "👤 Profil" butonu eklendi.
- [x] Loading/splash screen — `SplashScene.ts`
- [x] Ses efektleri — `SoundManager.ts` + Web Audio API entegrasyonu

### Backend Altyapi
- [x] JWT Authentication ✅
- [x] WebSocket Auth Guard ✅
- [x] Input validation — 13 DTO + class-validator + global ValidationPipe ✅
- [x] Rate limiting — HTTP throttler + `ws-rate-limit.ts` ✅
- [x] Redis room state caching — `RoomCacheService` (TTL 3600s, Redis-first init) ✅
- [x] Structured logging — `nest-winston` + `winston` (prod JSON, dev pretty) ✅
- [x] Error monitoring (Sentry) — backend + frontend, DSN opsiyonel ✅
- [x] Health check endpoint ✅ | Graceful shutdown ✅ | Migration altyapisi ✅ | .env ✅
- [x] Prometheus `/metrics` + Grafana dashboard (8 panel) + alerts (8 kural) ✅
- [x] Redis Socket.IO adapter (multi-instance) ✅ | Load tests (k6) ✅
- [x] Swagger/OpenAPI (`/docs`) ✅ | BruteForceGuard ✅

### Provider Platform
- [x] Seamless Wallet API (`/wallet/balance|debit|credit|rollback`) ✅
- [x] Operator Management API (`/operators` CRUD + API key) ✅
- [x] Launch URL sistemi (session token, 5dk TTL) ✅
- [x] Admin Panel — `GameAdminPanel.jsx` gercek `:3000` API entegrasyonu ✅
- [x] Real-time monitoring — auto-refresh stats + Prometheus/Grafana ✅
- [x] Game replay sistemi — `GameHistory.moves` JSON kolonu (ReplayMove: turn/playerIndex/action/tileId/sets). `recordMove()` ile draw/discard/openSeries/openPairs/finishHand kayıt. `GET /admin/replays` (son 20) + `GET /admin/replays/:id` (tam move log) — admin guard.
- [x] RNG sertifikasyon — `crypto.randomInt` (shuffle/dealer/bot) ✅

---

## 14. Roadmap & Milestones

### Faz 0: Acil Bug Fix & Guvenlik (1 hafta) ✅
- [x] BUG-001: fullStateDebug tamamen kaldir (gateway + NetworkManager temizlendi)
- [x] BUG-002: Duplicate event listener'lari duzelt (NetworkManager.ts destroy() ile temizleniyor)
- [x] BUG-003: Negatif chip balance onleme (joinRoom DB check + startGame guard + Math.max floor)
- [x] .env / ConfigModule -- hardcoded credential'lari tasii (ConfigService + .env.example)
- [x] `synchronize: true` -> migration altyapisi (NODE_ENV=production → false, src/migrations/ hazir)

### Faz 1: Sabitler & Tip Guvenligi (1 hafta) — TAMAMLANDI ✅
- [x] game.constants.ts olustur, magic number'lari tasii
- [x] game.types.ts olustur, interface'leri ayir (Player/GameSettings/GameRoom)
- [x] `any` type'lari kaldir — game.gateway.ts local helper interface'ler (RoundEndFields/DrawSuccess/DiscardSuccess/OpenPairsSuccess/FinishHandSuccess/RevertSuccess), `'roundEnded' in result` narrowing, `Player._lastChatMs/_timeoutRevertInfo` eklendi. `tsc --noEmit` temiz.
- [x] Shared OkeyTile interface — frontend `okeyLogic.ts` + backend `game.logic.ts` ayni alan yapisi; senkron edildi (farkli paket gerektirmiyor)

### Faz 2: Backend Refactoring (devam ediyor)
- [x] **ScoringEngine** → `scoring-engine.ts` (`calculateScoresFor` pure function, 120 satir cikartildi)
- [x] **BotEngine** kismi → `bot-heuristics.ts` (`pickBestDiscardIndex` pure function, 6 unit test)
- [x] **types.ts** extract (`game.types.ts` — Player/GameSettings/GameRoom)
- [x] scheduleAutoRestart gateway erisim — `room.onAutoRestart` callback (BUG-006)
- [x] Duplicate round-end — drawTile delege edildi; discardTile intertwined (partial)
- [x] **RoomManager** — `services/RoomManager.ts` (544 satir): createRoom, joinRoom, evictFromOtherRooms, cleanupEmptyRooms, league stats
- [x] **DisconnectHandler** — `services/DisconnectHandler.ts` (287 satir): grace period, bot conversion, reconnect
- [x] **TurnEngine** — `services/TurnEngine.ts` (116 satir): startTurnTimer, extendTurnTimer, advanceTurn, handleTimeout (callback pattern)
- [x] **Wallet integration** — oyun sonu game_win/loss'a ek olarak operator wallet proxy

**Faz 2 TAMAMLANDI** ✅

### Faz 3: Frontend Refactoring (2-3 hafta) — TAMAMLANDI ✅
- [x] Okey101Scene.ts parcalama — 4853 → 1602 satir (%67 azalma): SoundManager, DiscardManager, PlayerUI, TurnManager, ActionButtons, BoardRenderer (~558 satir), RackManager (~1287 satir), GameEventHandler (~1043 satir) + icons.ts extract. `tsc --noEmit` + `vite build` temiz.
- [x] NetworkManager.ts temizleme — 330 satir, duplicate listener yok (BUG-002 fix), `destroy()` ile tam cleanup, `any` parametreler minimum

### Faz 4: Core Security — TAMAMLANDI ✅
- [x] JWT Authentication (register, login, refresh, /auth/me)
- [x] WebSocket Auth Guard (opsiyonel mode)
- [x] Input validation — 13 DTO (join-room, discard-tile, open-series, open-pairs, process-tile, finish-hand, take-back, chat-message, skip-open, send-emoji, hint-request, swap-joker, room-id) + class-validator decorators + global ValidationPipe
- [x] Rate limiting — `@nestjs/throttler` HTTP global (short/medium/long) + `ws-rate-limit.ts` WS middleware (draw/discard 150ms, open 500ms, chat 500ms, list 1000ms)
- [x] CORS whitelist — `CORS_ORIGIN` env (comma-separated) prod + regex localhost:5173/3001-3005/8080 dev

### Faz 5: Test Altyapisi — TAMAMLANDI ✅
- [x] game.logic.ts unit testler — `game.logic.spec.ts` (619 satir, 16+ test: createAllTiles, deal, isValidSeries, isValidPair, scoring, AI)
- [x] ScoringEngine unit testler — `scoring.spec.ts` (186 satir: FinishType, winner bonus, joker penalty, cift x2, co-op, deste bitmesi)
- [x] WalletService unit testler — `wallet.service.spec.ts` (155 satir: debit/credit/idempotency/balance audit/insufficient)
- [x] Integration testler (full game flow) — `game-flow.integration.spec.ts` + `full-round.e2e.spec.ts` + `ws.e2e.spec.ts` (toplam 151 test / 16 suite)

### Faz 6: Oyun Ozellikleri (3-4 hafta)
- [x] Loading screen / splash screen — `SplashScene.ts` (halo pulse, parallax tiles, logo shimmer, progress bar + sparkles)
- [x] Animasyon sistemi — 10+ animasyon: cascade open, discard arc, turn pulse, timer flash, confetti, draw fly, pick fly, chat bubble, emoji pop
- [x] Folded Mode implementasyon — `skip_open` event + SkipOpenDto + `gameService.skipOpen()` + `player_skipped_open` broadcast; `maxSeriesOpenValue`/`maxPairOpenCount` state
- [x] Chat + Emoji sistemi — `ChatPanel.ts` + `ChatBubble.ts` + EMOJI_SET (12 emoji) + `send_emoji`/`new_emoji` events
- [x] Settings menusu — `SettingsModal.ts` (soundEnabled/Volume, autoSort, notifications, localStorage persist)
- [x] Hint sistemi — `hint_request`/`hint_response` events, `GameService.getHint()`, sadece isteyen oyuncuya gider
- [x] Tutorial mod — `TutorialScene.ts` (~370 satir): 7 adim (hosgeldin, taslari tan, gosterge/joker, seri acma, cek/at, pick discard, bitirme), inline tile drawing, confetti, progress dots, "Oyuna Basla!" gecisi. LobbyUI'a "Interaktif Rehber" butonu eklendi.

### Faz 7: Backend Altyapi (3-4 hafta)
- [x] WalletService atomic transactions (pessimistic lock) — `wallet.service.ts` + `saveGameResult`: `manager.transaction()` + `lock: { mode: 'pessimistic_write' }`
- [x] **Redis Socket.IO adapter** — `@socket.io/redis-adapter` + `ioredis`, `REDIS_URL` env ile otomatik aktif. Pub/sub channel tabanli cross-instance emit. `redis-io.adapter.ts` + docker-compose'da `redis:7-alpine` servisi. Multi-instance horizontal scale hazir.
- [x] Redis room state caching — `src/cache/room-cache.service.ts` + `cache.module.ts`: `setRoom`/`getRoom`/`deleteRoom`/`getAllRooms` (ioredis, TTL 3600s, key `room:{id}`). `RoomManager` `@Optional()` inject — `saveRoomToDB` fire-and-forget cache write, `initializeRooms` Redis-first sonra DB fallback. Non-serializable alanlar (timer/callbacks/disconnectTimers) exclude edilir.
- [x] Structured logging — `nest-winston` + `winston` (prod JSON, dev nestLike pretty), `LOG_LEVEL` env override
- [x] Sentry error monitoring — backend `@sentry/node` + **frontend `@sentry/browser`** (PII scrubbing, user context on login/logout, DSN opsiyonel)
- [x] Health check endpoint — `/health` (uptime + memory + env)
- [x] Graceful shutdown — `enableShutdownHooks()` + `OnApplicationShutdown` (odalari persist, timer cleanup)

### Faz 8: Provider Core — TAMAMLANDI ✅
- [x] **Seamless Wallet API** (`/wallet/balance|debit|credit|rollback`) — ApiKey guard, idempotency, pessimistic lock, atomic transaction, audit trail (balanceBefore/After)
- [x] **Launch URL sistemi** — `/operators/launch-tokens` (admin) + `/launch/consume?token=...` (public), tek-kullanimlik, 5dk TTL
- [x] **Operator Management API** — `/operators` CRUD + plain apiKey dondurme (bir daha gosterilmez)
- [x] **Operator wallet HTTP proxy** — `OperatorWalletClient` (src/wallet/operator-wallet.client.ts): `operator.walletEndpoint` set ise webhook POST + retry (2x exp backoff 100/200/400ms) + 5s timeout + 4xx=no-retry/5xx=retry. WalletService hybrid mode (endpoint var → proxy, yok → internal). 7 unit test (retry/timeout/headers).
- [x] **Game flow entegrasyonu** — `saveGameResult` operator-backed oyuncular (username `op:{slug}:{playerId}`) icin internal chip mutation SKIP edip, tx commit sonrasi `WalletService.credit/debit` cagriliyor. Idempotency key: `game:{roomId}:round:{N}:{username}`. Hybrid (internal/proxy) mode seffaf.

### Faz 9: Backoffice — TAMAMLANDI ✅
- [x] **Admin Authentication** — `@Roles('admin')` decorator + JwtAuthGuard
- [x] Admin endpoint'ler — `/admin/users`, `/admin/rooms`, `/admin/stats`, `/admin/users/:id/adjust-chips`, `/admin/users/:id/logout-all`, `/admin/rooms/:id/close`
- [x] Oyuncu yonetimi UI — `alvexa-company/src/components/GameAdminPanel.jsx` (~660 satir): game-server `:3000` API'ye baglanir, JWT login, oyuncu tablosu (arama/chip ayarla/cikis yaptir), oda tablosu (kapat), istatistik kartlari
- [x] Oda yonetimi UI — Odalar sekmesi: Oyunda/Bekliyor durumu, 15s auto-refresh, force-close
- [x] Raporlama dashboard — Istatistikler sekmesi: toplam oyuncu, aktif oda, 10s auto-refresh
- [x] Real-time monitoring — Her sekme kendi interval'inda auto-refresh; `/game-admin` route eklendi

### Faz 10: Production Hazirligi — TAMAMLANDI ✅
- [x] Docker containerization — `game-server/Dockerfile` (multi-stage alpine, non-root, HEALTHCHECK) + root `docker-compose.yml` (mysql 8 + game-server, healthcheck-gated depends_on, volumes). Calistirma: `docker compose up -d`
- [x] CI/CD pipeline — `.github/workflows/ci.yml`: game-server (tsc + jest + build), okey-client (tsc + vite build), docker-build (buildx no-push, GHA cache). Tetikleyici: push/PR main/develop branch'leri. `release.yml` ghcr.io push (tag v*.*.*).
- [x] Frontend Dockerfile + nginx — `okey-client/Dockerfile` (multi-stage Vite → nginx:1.27-alpine) + `nginx.conf` (SPA fallback, gzip, immutable cache for hashed assets, security headers). docker-compose'da `okey-client` servisi 8080 port.
- [x] Prometheus + Grafana monitoring — `metrics.service.ts` (prom-client, 5 custom metric) + `ops/grafana/alvexa-dashboard.json` (8 panel) + `ops/grafana/alerts.yml` (8 kural)
- [x] Load testing — `load-tests/health.k6.js` + `load-tests/auth-register-login.k6.js` (k6, ramping-vus, p95 thresholds)
- [x] RNG sertifikasyon hazirligi — `crypto.randomInt` (shuffle + dealer + bot discard), `Math.random` oyun lojiğinde yok
- [x] Security audit + duzeltmeler — `/metrics` opsiyonel `METRICS_API_KEY` guard, operator API key min 32 karakter, contact form HTML sanitize + validasyon, alvexa-company admin mutasyonlari `requireAdminAuth` middleware

---

## 15. Komutlar

### Game Server
```bash
cd game-server
npm run start:dev     # Development (watch mode)
npm run start:prod    # Production
npm run build         # TypeScript compile
npm run test          # Jest unit tests
npm run test:e2e      # E2E tests
npm run lint          # ESLint
npm run format        # Prettier
```

### Okey Client
```bash
cd games-frontend/okey-client
npm run dev           # Vite dev server (port 5173)
npm run build         # Production build
npm run preview       # Preview production build
```

### Alvexa Company
```bash
cd alvexa-company
npm run dev           # Vite dev server
npm run build         # Production build
```

### Servis Portlari
| Servis | Port |
|--------|------|
| Game Server (NestJS) | 3000 |
| Company API | 3001 |
| Okey Client (Vite) | 5173 |
| MySQL | 3306 |

### Database (Gecici -- DEGISTIRILMELI)
```bash
mysql -u root -h localhost -P 3306 okey_sunucu
```

### Yararli Gelistirme Komutlari
```bash
# TypeORM migration (OLUSTURULACAK)
cd game-server
npm run migration:generate -- -n MigrationName
npm run migration:run
npm run migration:revert

# Test tek dosya
npx jest --testPathPattern=game.logic.spec.ts

# Test coverage
npx jest --coverage
```

---

## 16. UI/UX Spesifikasyonlari

### Responsive Layout Kirilim Noktalari

#### Mobile Android (360px-414px, Landscape)
- Istaka (rack): Ekranin alt %25'inde, yatay kaydirma
- 4 oyuncu: Alt (ben), Sol, Ust, Sag -- kucuk avatarlar
- Rack scale: Base * 0.85
- Action butonlari: Yuvarlak, floating, rack'in solunda
- Tas boyutu: ~40x55px
- Dokunma alani: Minimum 44x44px (Apple HIG standardi)
- Font boyutu: Minimum 12px
- Chat paneli: Tam ekran overlay (slide-up)
- Settings: Tam ekran modal

#### Tablet (768px-1024px, Landscape)
- Grid scale: Final * 1.10, max 1.6
- Tum taslar gorunur (kaydirma gereksiz)
- Grid yan margin: 160 * uiScale
- Action butonlari: Sol (Seri/Cift) ve Sag (Ac) olarak bolunmus
- Tas boyutu: ~50x70px
- Chat paneli: Sag kenar cekme paneli (%30 genislik)
- Settings: Merkez modal (%60 genislik)

#### PC Desktop (1200px+)
- Grid scale: Standard
- Side margins: 250px
- Hover efektleri: Tas uzerine gelince hafif buyume (scale 1.05)
- Sag-click: Tas bilgisi tooltip
- Tas boyutu: ~55x75px
- Chat paneli: Sag kenar sabit panel (%25 genislik)
- Settings: Merkez modal (%40 genislik)
- Klavye kisayollari: D (draw), Space (discard secili), S (seri ac), P (cift ac)

### Animasyon Spesifikasyonlari (DETAYLI)

#### 1. Tas Cekme Animasyonu (draw_tile)
```
Kaynak:     Deck pozisyonu (ekran merkezi ustu)
Hedef:      Istaka'daki bos slot
Sure:       300ms
Easing:     Phaser.Math.Easing.Quadratic.Out
Efekt:      Scale 0.5 -> 1.0, Alpha 0.0 -> 1.0
Ses:        "tile_draw.mp3" (kisa 'tik' sesi)
Dikkat:     Animasyon sirasinda istaka disable (input engelle)
```

#### 2. Tas Atma Animasyonu (discard_tile)
```
Kaynak:     Secili tasin istaka pozisyonu
Hedef:      Oyuncunun discard pile pozisyonu
Sure:       300ms
Easing:     Phaser.Math.Easing.Quadratic.In
Efekt:      Arc trajectory (bezier curve, y=-50 apex)
Ses:        "tile_place.mp3" (hafif 'tuk' sesi)
Dikkat:     Atilan tas animasyon bitince discard pile'a eklenir
```

#### 3. Seri/Cift Acma Animasyonu (open_series / open_pairs)
```
Efekt:      Cascade beliris -- her tas sirayla gorunur
Her tas:    Scale 0 -> 1, Alpha 0 -> 1
Tas arasi:  100ms gecikme (stagger)
Toplam:     3 taslik set = 300ms, 5 taslik set = 500ms
Ses:        "tile_open.mp3" (her tas icin)
Ekstra:     Tum set gorunur olduktan sonra hafif bounce efekti
Puan:       Set gorunur olduktan sonra "+X puan" floating text (yesil, yukari kayar)
```

#### 4. Tur Degisimi Animasyonu
```
Aktif oyuncu karti:   Glow efekti (outerGlow, renk: #fbbf24, alpha pulse 0.6-1.0)
                      Pulse suresi: 1000ms, repeat: -1 (surekli)
Diger kartlar:        Alpha 1.0 -> 0.6 (dim)
Gecis suresi:         200ms
```

#### 5. Timer Uyarisi Animasyonu
```
Normal (>5s):         Timer bar yesil (#4ade80)
Uyari (5s-3s):        Timer bar kirmizi (#ef4444), normal hizda azalir
Kritik (<3s):         Timer bar kirmizi, flash efekti (alpha 0.3-1.0, 500ms cycle)
Ses:                  "timer_warning.mp3" (son 5 saniyede tek seferlik)
                      "timer_tick.mp3" (son 3 saniyede her saniye)
```

#### 6. Oyun Sonu Animasyonu (Kazanan icin)
```
Particle:   Confetti efekti (Phaser.GameObjects.Particles)
            Renkler: #fbbf24, #4ade80, #ef4444, #60a5fa
            Miktar: 100 parcacik, spread: 360 derece
            Sure: 3000ms
Text:       "KAZANDIN!" (font: 48px bold, renk: #fbbf24)
            Scale: 0 -> 1.2 -> 1.0 (bounce)
            Sure: 500ms
Ses:        "win_fanfare.mp3"
Kaybeden:   Hafif karartma overlay (alpha 0.3), "Tur Bitti" text
```

#### 7. Pick Discard Animasyonu
```
Tas:        Sol oyuncunun discard pile'indan istakaya ucma
Sure:       400ms
Easing:     Quadratic.Out
Efekt:      Taskin etrafinda kisa parlama (glow flash)
```

#### 8. Loading Screen Spesifikasyonu
```
Arkaplan:   #0f172a (tam ekran)
Logo:       "ALVEXA" text (font: 36px bold, renk: #e2e8f0, merkez)
Alt yazi:   "OKEY 101" (font: 24px, renk: #fbbf24, logo altinda)
Progress:   Yatay bar (genislik: %60 ekran, yukseklik: 8px)
            Arkaplan: #334155, dolu kisim: #0f766e
            Altinda: "Yukleniyor..." / "Baglaniliyor..." / "Masaya oturuluyor..."
Gecis:      Fade out (500ms) -> LobbyScene
```

---

## 17. Hizli Referans -- Onemli Dosyalar ve Satirlar

### Backend
| Dosya | Satir Sayisi | Aciklama | Durum |
|-------|-------------|----------|-------|
| `game-server/src/game/game.service.ts` | 1679 | Ana oyun servisi | REFACTOR GEREKLI |
| `game-server/src/game/game.gateway.ts` | 581 | WebSocket handler | fullStateDebug KALDIRILMALI |
| `game-server/src/game/game.logic.ts` | 472 | Saf oyun kurallari | Stabil |
| `game-server/src/app.module.ts` | 29 | DB config | Hardcoded credential'lar |
| `game-server/src/game/entity/user.entity.ts` | - | Kullanici entity | Eklemeler gerekli |
| `game-server/src/game/entity/room.entity.ts` | - | Oda entity | |
| `game-server/src/game/entity/transaction.entity.ts` | - | Islem entity | balance_before/after eklenecek |
| `game-server/src/game/entity/game-history.entity.ts` | - | Oyun gecmisi | |

### Frontend
| Dosya | Satir Sayisi | Aciklama | Durum |
|-------|-------------|----------|-------|
| `games-frontend/okey-client/src/game/scenes/Okey101Scene.ts` | 4853 | Ana oyun sahnesi | REFACTOR SART |
| `games-frontend/okey-client/src/game/NetworkManager.ts` | 183 | Socket.IO client | Duplicate listener bug |
| `games-frontend/okey-client/src/game/okeyLogic.ts` | - | Client-side yardimcilar | |
| `games-frontend/okey-client/src/game/scenes/LobbyScene.ts` | - | Lobi ekrani | |
| `games-frontend/okey-client/src/game/ui/GameResultOverlay.ts` | - | Oyun sonu overlay | |
| `games-frontend/okey-client/src/game/ui/ExitConfirmationModal.ts` | - | Cikis onay | |
| `games-frontend/okey-client/src/game/ui/LobbyUI.ts` | - | Lobi UI | |

### Admin
| Dosya | Aciklama | Durum |
|-------|----------|-------|
| `alvexa-company/src/components/AdminPanel.jsx` | Admin paneli | Mock, gercek API yok |

---

## 18. Limitasyonlar

1. Tek sunucu mimarisi (horizontal scaling yok)
2. Tum state bellekte (sunucu crash = state kaybi, DB'den partial recovery mumkun)
3. Bot AI basit (greedy, stratejik degil -- medium-term iyilestirme gerekli)
4. Sadece 4 oyunculu oyun destegi
5. Spectator mode yok
6. Replay/game recording yok
7. RNG sertifikasyona uygun degil (Math.random -- CSPRNG gerekli)
8. Tek veritabani instance'i (replikasyon yok)
9. WebSocket sticky session yok (multi-instance'da sorun olur)
10. Client-side asset caching stratejisi yok (service worker)
