# PROMPTS.md - Alvexa Gelistirme Prompt Sablonlari

> Bu dosya, Claude ile calisirken kullanilacak standart prompt sablonlarini icerir.
> `[DEGISKEN]` alanlarini kendi degerlerinle degistir.
> Her prompt CLAUDE.md dosyasini okudugunuzu varsayar.
> Son guncelleme: 2026-03-20

---

## ICINDEKILER

1. [Oyun Ozelligi Ekleme](#1-oyun-ozelligi-ekleme)
2. [Backend API Gelistirme](#2-backend-api-gelistirme)
3. [Frontend Component Gelistirme](#3-frontend-component-gelistirme)
4. [Bug Fix](#4-bug-fix)
5. [Refactoring](#5-refactoring)
6. [Security Fix](#6-security-fix)
7. [Test Yazma](#7-test-yazma)
8. [Yeni Oyun Ekleme](#8-yeni-oyun-ekleme)
9. [Provider Platform](#9-provider-platform)
10. [Admin Panel](#10-admin-panel)
11. [Hizli Referans](#11-hizli-referans)
12. [Debugging Sablonu](#12-debugging-sablonu)

---

## 1. OYUN OZELLIGI EKLEME

### 1.1 Genel Oyun Mechanic Ekleme

```
Alvexa 101 Okey projesinde [OZELLIK_ADI] ozelligini implement etmem gerekiyor.

Mevcut Durum:
- game.service.ts icinde GameRoom interface'i var
- game.logic.ts icinde saf oyun fonksiyonlari var
- game.gateway.ts WebSocket event handler

Oyun Kurali:
[KURALI ACIKLA]

Beklentiler:
1. Backend: game.service.ts'e gerekli method ekle
2. Backend: game.gateway.ts'e WebSocket event handler ekle
3. Frontend: NetworkManager.ts'e emit/listen ekle
4. Frontend: Okey101Scene.ts'e UI entegrasyonu
5. Validation: Server-side input dogrulamasi
6. Hata durumlarini Turkce mesajlarla dondur

Dikkat:
- Server authoritative yaklasim (client state uretmesin)
- Mevcut turn timer mekanigini bozma
- saveRoomToDB() cagirmayi unutma
- Yeni WebSocket event'i CLAUDE.md'deki protocol tablosuna ekle
```

### 1.2 Folded Mode Tam Implementasyonu

```
101 Okey projesinde Folded (Katlamali) mode'u tam olarak implement et.

Mevcut durum:
- GameRoom.maxSeriesOpenValue ve maxPairOpenCount alanlari var (game.service.ts satir ~63-64)
- GameSettings.isFolded flag'i var (game.service.ts satir ~45)
- openSeries ve openPairs icinde kismi kontrol var AMA tam implementasyon YOK

Kurallar:
- Her acma onceki acmadan DAHA YUKSEK olmali
- Seri: Toplam puan > maxSeriesOpenValue (baslangic: 101)
- Cift: Cift sayisi > maxPairOpenCount (baslangic: 5)
- "Pas gec" aksiyonu: Oyuncu acmak istemezse pas gececek (yeni event)
- Herkes pas gecince folded deger sifirlanir VEYA tur biter (tasarim karari gerekli)

Backend implementasyonu (game.service.ts):
1. openSeries metodu icinde:
   - if (room.settings.isFolded && totalPoints <= room.maxSeriesOpenValue) -> hata don
   - Basarili olursa: room.maxSeriesOpenValue = totalPoints
   - saveRoomToDB() cagir

2. openPairs metodu icinde:
   - if (room.settings.isFolded && pairCount <= room.maxPairOpenCount) -> hata don
   - Basarili olursa: room.maxPairOpenCount = pairCount
   - saveRoomToDB() cagir

3. Yeni metod: skipOpen(roomId, playerId)
   - Oyuncuyu "pas gecti" olarak isaretle
   - Tum aktif oyuncular pas gecti mi kontrol et
   - Eger herkes pas gectiyse: maxSeriesOpenValue ve maxPairOpenCount sifirla
   - VEYA alternatif: Round sona ersin (tasarim karari)

4. Yeni WebSocket event: skip_open { roomId }
   - game.gateway.ts'e @SubscribeMessage('skip_open') ekle
   - Server->Client: player_skipped_open { playerIndex }

Frontend implementasyonu:
5. NetworkManager.ts'e:
   - skipOpen(roomId) emit metodu
   - player_skipped_open listener

6. Okey101Scene.ts'e (veya ActionButtons manager):
   - "Pas Gec" butonu: Sadece folded modda ve sira bendeyse gorunsun
   - "Minimum X puan acmalisiniz" text: Seri ac butonunun ustunde
   - "Minimum X cift acmalisiniz" text: Cift ac butonunun ustunde
   - Pas gecen oyunculara ikon/gosterge

Hata mesajlari (Turkce):
- "Katlamali modda en az {X} puan acmalisiniz. Mevcut minimum: {Y}"
- "Katlamali modda en az {X} cift acmalisiniz. Mevcut minimum: {Y}"

DIKKAT:
- Folded mod kapali iken (isFolded=false) mevcut davranis degismemeli
- maxSeriesOpenValue ve maxPairOpenCount her round basinda sifirlanmali
- Round-end logic'e folded mode sifirlama ekle
```

### 1.3 Chat Sistemi

```
101 Okey projesinde oyun ici chat sistemi ekle.

Gereksinimler:
- Oyuncular metin mesaji gonderebilmeli
- Hazir emoji/tepki gonderebilmeli (ornek: "Guzel!", "Vay!", "GG", "Haha")
- Mesajlar sadece ayni odadaki oyunculara gitmeli
- Rate limit: Saniyede max 2 mesaj
- Mesaj uzunlugu: Max 200 karakter
- Basit profanity filter (keyword listesi)

WebSocket Events:
- Client->Server: chat_message { roomId, message }
- Client->Server: send_emoji { roomId, emojiId }
- Server->Client: new_chat_message { playerIndex, playerName, message, timestamp }
- Server->Client: new_emoji { playerIndex, emojiId }

Backend (game.service.ts veya ayri ChatService):
1. handleChatMessage(roomId, playerId, message) metodu
   - Rate limit kontrolu (son mesaj zamani + sayac)
   - Mesaj uzunlugu kontrolu (max 200)
   - Profanity filter (basit keyword listesi ile replace)
   - Oda broadcast

2. handleEmoji(roomId, playerId, emojiId) metodu
   - Gecerli emoji kontrolu (whitelist)
   - Rate limit
   - Oda broadcast

3. Profanity filter keyword listesi:
   - game-server/src/game/profanity-list.ts (export const PROFANITY_LIST = [...])
   - Turkce ve Ingilizce temel kelimeler

Frontend:
4. Acilir/kapanir chat paneli (Phaser HTML overlay veya DOM element)
   - Mobile: Tam ekran slide-up panel
   - Tablet: Sag kenar %30 genislik
   - Desktop: Sag kenar %25 genislik

5. Emoji butonlari (5-8 adet):
   - "Guzel!", "Vay!", "GG", "Haha", "Uzuldum", "Sansliyim", "Tebrikler"
   - Her birinin iconu + text'i

6. Animasyonlu emoji popup:
   - Emoji'yi gonderen oyuncunun kartinin ustunde gorunsun
   - 2 saniye gorunur, sonra fade out (500ms)
   - Scale-in animasyon (0 -> 1.2 -> 1.0, 300ms)

7. Chat mesaj gosterimi:
   - Oyuncu ismi (renk kodlu) + mesaj
   - Son 20 mesaj gorunsun
   - Auto-scroll yeni mesaja
```

### 1.4 Tutorial/Ogretici Mod

```
101 Okey icin interaktif tutorial modu implement et.

Hedef:
- 5-7 adimlik rehberli oyun deneyimi
- Scripted (onceden belirlenmis) el ve deste
- Bot'lar scripted hareket yapsin
- Adimda ne yapilacagi tooltip/highlight ile gosterilsin
- LocalStorage'da "tutorial_completed" flag'i tut
- Lobby'de "Nasil Oynanir?" butonu ekle

Tutorial Adimlari:
1. Karsila ekrani: "Hos geldin! Amac taslarini seri/cift halinde acmak."
2. "Desteden tas cek" -- Deck highlight, click bekleniyor
3. "Elindeki taslara bak. Ayni renk ardisik = SERI."
4. "Bir tas at" -- Discard zone highlight
5. "101 puan serin oldugunda 'Seri Ac' butonuna bas"
6. "Elindeki tum taslari acarsan kazanirsin!"
7. Tebrikler ekrani + "Gercek Oyuna Gec" butonu

Teknik:
- Ayri TutorialScene.ts olustur (Okey101Scene extends veya compose)
  - Dosya: games-frontend/okey-client/src/game/scenes/TutorialScene.ts
- Onceden belirlenmis el: her adim icin fixture data
  - Dosya: games-frontend/okey-client/src/game/data/tutorial-fixtures.ts
- Scripted bot hareketleri (array-based action queue)
- Her adim icin:
  - Highlight zone (semi-transparent overlay + cutout)
  - Tooltip text (pozisyonlanabilir)
  - Beklenen aksiyon (click/drag target)
  - Sonraki adima gecis koşulu

- LobbyScene.ts'e "Nasil Oynanir?" butonu ekle
  - localStorage.getItem("tutorial_completed") kontrolu
  - Tamamlanmamissa otomatik yonlendir (ilk giris)

DIKKAT:
- Tutorial sirasinda server'a baglanma (offline calismali)
- Tum game logic client-side simulate edilmeli (mock)
- Tutorial fixture'lari deterministik olmali (her seferinde ayni el)
```

### 1.5 Hint Sistemi (Ipucu)

```
101 Okey'e oyun ici ipucu sistemi ekle.

Ozellikler:
- "Ipucu" butonu: Elindeki taslara gore en iyi seri/cift onerisi goster
- Sadece kendi turunda aktif
- Tur basina 1 ipucu hakki (veya oyun basina 3)
- Highlight: Onerilen taslar parlak/farkli renkte gorunsun (3 saniye)

Backend (hile onleme):
1. GameRoom interface'ine ekle: hintsUsed: Map<string, number> (playerId -> kullanilan ipucu sayisi)
2. hint_request event'i:
   - Sira bu oyuncuda mi kontrol
   - Ipucu hakki kaldi mi kontrol
   - hintsUsed sayacini artir
   - saveRoomToDB() cagir (opsiyonel -- performans icin atlayabilir)
3. hint_response event'i: { suggestedTileIds: number[] }
   - Client'a sadece tile ID'lerini gonder (seti gosterme, sadece oneri)

Frontend:
4. Ipucu hesaplama (client-side de yapilabilir ama server'dan almak daha guvenli):
   - okeyLogic.ts'teki findBestSets/findBestPairs kullan
   - En iyi seriyi bul -> o taslarin ID'lerini dondur
   - Seri yoksa en iyi cifti bul
   - Hicbiri yoksa "Onerilen bir kombinasyon yok" mesaji

5. UI:
   - "Ipucu" butonu: Ampul ikonu, action butonlari yaninsa
   - Kalan ipucu hakki gosterimi: "2/3"
   - Highlight efekti: Onerilen taslarin etrafinda altin glow (#fbbf24)
   - 3 saniye sonra glow kaybolur (fade out 500ms)
   - Ipucu hakki bittiyse buton disabled + tooltip "Ipucu hakkiniz bitti"
```

### 1.6 Settings Menusu

```
Oyun ici settings menusu ekle.

Erisim: Sag ust kosede gear ikon butonu (her scene'de gorunsun)

Secenekler:
1. Ses Efektleri: Slider (0-100), varsayilan 80
2. Muzik: Slider (0-100), varsayilan 50
3. Otomatik Siralama: "Renk bazli" / "Deger bazli" toggle, varsayilan "Renk bazli"
4. Tur Suresi Gosterimi: Acik/Kapali toggle, varsayilan Acik
5. Bildirimler: Acik/Kapali toggle, varsayilan Acik

Depolama: localStorage
- okey_settings_sfx_volume: number (0-100)
- okey_settings_music_volume: number (0-100)
- okey_settings_sort_mode: "color" | "value"
- okey_settings_show_timer: boolean
- okey_settings_notifications: boolean

Teknik:
- HTML overlay (Phaser DOM element) tercihli (daha kolay form kontrolleri)
- Dosya: games-frontend/okey-client/src/game/ui/SettingsModal.ts
- CLAUDE.md renk paletini kullan:
  - Modal arkaplan: #1e293b
  - Overlay: rgba(15, 23, 42, 0.8)
  - Slider track: #334155, slider fill: #0f766e
  - Toggle on: #4ade80, toggle off: #334155
  - Baslik: #e2e8f0, aciklama: #94a3b8
  - Kaydet butonu: #0f766e (teal)

- SoundManager ile ses kontrolu entegre et:
  - Volume degisikligi anlik uygulansin
  - SoundManager.setVolume(type, value) metodu ekle

- Kapatma: X butonu (sag ust), ESC tusu, arkaplan click
- Acilma: Fade in (200ms), slide down (200ms)
- Kapanma: Fade out (200ms)

Erisim Butonu:
- Pozisyon: Sag ust kose (x: width-50, y: 50)
- Boyut: 40x40px
- Ikon: Gear (Unicode: ⚙ veya Phaser sprite)
- Hover: Scale 1.0 -> 1.1
```

### 1.7 Profile Menusu

```
Oyun ici profil menusu ekle.

Erisim: Sol ust kosede kullanici avatar/isim alani (tiklanabilir)

Gosterilecek Bilgiler:
1. Kullanici adi
2. Avatar (ilerde secebilecek, simdilik varsayilan)
3. Toplam bakiye (chips)
4. Kazanma/Kaybetme istatistikleri (wins/losses)
5. Kazanma orani (%)
6. Toplam oynanan oyun sayisi
7. Son 10 oyun sonucu (basit liste)

Teknik:
- Backend: Kullanici istatistikleri zaten users tablosunda (wins, losses, chips)
- Backend: Son oyunlar game_history tablosundan cekilebilir
- Yeni REST endpoint gerekebilir: GET /api/user/:userId/stats
  VEYA WebSocket event: get_profile { userId } -> profile_data { ... }

- Frontend dosya: games-frontend/okey-client/src/game/ui/ProfileModal.ts
- HTML overlay (Phaser DOM element)
- CLAUDE.md renk paleti
- Kapatma: X butonu, ESC, arkaplan click
```

---

## 2. BACKEND API GELISTIRME

### 2.1 Yeni REST Endpoint

```
Game server'a yeni bir REST endpoint ekle.

Endpoint: [METHOD] [PATH]
Amac: [NE YAPIYOR]
Auth: [JWT gerekli mi?]

Request Body / Query Params:
[PAYLOAD ACIKLA]

Beklenen Response:
[BEKLENEN RESPONSE]

Kurallar:
1. NestJS controller + service pattern kullan
2. DTO'lar icin class-validator decorator'leri ekle
3. Hata durumlari icin HttpException kullan (Turkce mesaj)
4. Financial islem ise transaction log olustur
5. Swagger decorator'leri ekle (@ApiOperation, @ApiResponse)
```

### 2.2 Wallet Service (Atomic Transactions)

```
Provider Core icin atomik WalletService tasi/olustur.

Mevcut Durum:
- users tablosunda 'chips' kolonu var
- transaction tablosunda islem kaydi tutuluyor
- game.service.ts icinde inline bet deduction ve prize distribution var
- Negatif balance bug'i mevcut (BUG-003)

Hedef:
- Ayri bir WalletService class'i: game-server/src/game/services/WalletService.ts
- Tum financial islemleri buradan yonet
- DB transaction ile atomicity garanti et
- Negatif balance bug'ini kok sebebinden duzelt

Metodlar:
1. debit(userId, amount, reason, gameId?) -> { success, newBalance, txnId }
   - Pessimistic lock: SELECT chips FROM users WHERE id = ? FOR UPDATE
   - Negatif kontrolu: if (currentChips < amount) throw
   - chips -= amount
   - Transaction log kaydi (balance_before, balance_after)

2. credit(userId, amount, reason, gameId?) -> { success, newBalance, txnId }
   - Pessimistic lock
   - chips += amount
   - Transaction log kaydi

3. rollback(txnId) -> { success, newBalance }
   - Orijinal transaction'i bul
   - Ters islem olustur
   - Pessimistic lock ile uygula

4. getBalance(userId) -> { balance, currency }
   - Basit SELECT

5. debitBulk(debits: Array<{userId, amount}>, reason, gameId?) -> { success, results[] }
   - Birden fazla oyuncunun bahsini tek transaction'da topla
   - Hepsi basarili olmali (all-or-nothing)

Guvenlik:
- Race condition: Pessimistic lock (SELECT ... FOR UPDATE)
- Double-spend: idempotency_key kolonu (UUID, unique constraint)
- transaction tablosuna balance_before ve balance_after ekle (migration gerekli)
- Tum DB islemleri queryRunner.startTransaction() icinde

NestJS Pattern:
@Injectable()
export class WalletService {
  constructor(
    @InjectRepository(User) private userRepo: Repository<User>,
    @InjectRepository(Transaction) private txnRepo: Repository<Transaction>,
    private dataSource: DataSource,
  ) {}
}

game.service.ts'te mevcut inline chip islemlerini WalletService cagrilarina donustur.
```

### 2.3 JWT Authentication

```
NestJS game server'a JWT authentication ekle.

Mevcut Durum: Hicbir auth yok. Herhangi bir WebSocket baglantisi herhangi bir odaya join olabilir.

Gerekenler:

1. Yeni dosyalar:
   - game-server/src/auth/auth.module.ts
   - game-server/src/auth/auth.controller.ts
   - game-server/src/auth/auth.service.ts
   - game-server/src/auth/jwt.strategy.ts
   - game-server/src/auth/jwt-auth.guard.ts
   - game-server/src/auth/ws-auth.guard.ts
   - game-server/src/auth/dto/register.dto.ts
   - game-server/src/auth/dto/login.dto.ts

2. users tablosuna migration ile ekle:
   - password_hash VARCHAR(255) (bcrypt)
   - email VARCHAR(191) (opsiyonel, unique)
   - role ENUM('player', 'admin') DEFAULT 'player'

3. Endpoint'ler:
   - POST /auth/register -> { username, password } -> { token, refreshToken, user }
   - POST /auth/login -> { username, password } -> { token, refreshToken, user }
   - POST /auth/refresh -> { refreshToken } -> { token }
   - GET /auth/me -> { user } (JWT gerekli)

4. Token:
   - Access token: 15 dakika sureli
   - Refresh token: 7 gun sureli
   - Payload: { userId, username, currency, role }
   - Secret: process.env.JWT_SECRET

5. HTTP Guard: @UseGuards(JwtAuthGuard) -- REST endpoint'ler icin

6. WebSocket Guard: ws-auth.guard.ts
   - Socket.IO handshake sirasinda token dogrula
   - client.handshake.auth.token VEYA client.handshake.headers.authorization
   - Basarisiz olursa: client.disconnect()
   - Basarili olursa: client.data.user = decoded payload

7. NetworkManager.ts'te:
   - constructor'da token'i localStorage'dan al
   - Socket.IO connection'a auth ekle:
     io("http://localhost:3000", {
       auth: { token: localStorage.getItem("okey_jwt_token") }
     })

Paketler: @nestjs/jwt, @nestjs/passport, passport, passport-jwt, bcrypt, @types/bcrypt

DIKKAT:
- Mevcut userId (localStorage random ID) ile gecis sureci dusun
- Eski kullanicilar icin migration: password_hash nullable olabilir baslangicta
- JWT_SECRET .env dosyasinda olmali (hardcoded degil)
```

### 2.4 Redis Entegrasyonu

```
Room state yonetimi icin Redis entegrasyonu ekle.

Mevcut: Room state'leri bellekte Map<string, GameRoom> + MySQL persist

Hedef:
- Hot path (aktif oda): Redis
- Cold storage (gecmis, istatistik): MySQL
- Sunucu restart'inda Redis'ten yukle

Implementasyon:
1. Paketler: @nestjs/cache-manager, cache-manager-ioredis-yet, ioredis

2. .env'ye ekle:
   REDIS_HOST=localhost
   REDIS_PORT=6379
   REDIS_PASSWORD=

3. Yeni dosya: game-server/src/game/services/RoomCacheService.ts
   - set(roomId, room): Redis'e serialize edip yaz (JSON.stringify)
   - get(roomId): Redis'ten oku, deserialize et
   - delete(roomId): Sil
   - getAll(): Tum aktif odalari listele (KEYS pattern)
   - TTL: 24 saat (oyunsuz odalar otomatik temizlensin)

4. game.service.ts'te degisiklikler:
   - Map<string, GameRoom> yerine RoomCacheService kullan
   - saveRoomToDB() -> hem Redis'e hem MySQL'e yaz
   - getRooms() -> Redis'ten oku (MySQL fallback)

5. Sunucu baslangicinda:
   - Once Redis'ten yukle
   - Redis bossa MySQL'den yukle ve Redis'e yaz

Pub/Sub (ileri faz -- multi-instance icin):
- Birden fazla sunucu instance'i icin Redis Pub/Sub
- room:{roomId} channel uzerinden state sync
- Socket.IO adapter: @socket.io/redis-adapter
```

### 2.5 Input Validation (DTO'lar)

```
Game gateway'deki tum WebSocket payload'lari icin DTO class'lari ve validation ekle.

Mevcut: Payload'lar `any` type ile aliniyor, HICBIR validation yok.
Bu ciddi bir guvenlik acigidir.

Yeni dosyalar:
- game-server/src/game/dto/join-room.dto.ts
- game-server/src/game/dto/draw-tile.dto.ts
- game-server/src/game/dto/discard-tile.dto.ts
- game-server/src/game/dto/open-series.dto.ts
- game-server/src/game/dto/open-pairs.dto.ts
- game-server/src/game/dto/process-tile.dto.ts
- game-server/src/game/dto/finish-hand.dto.ts
- game-server/src/game/dto/pick-discard.dto.ts

DTO Tanimlari:

JoinRoomDto:
  roomId: string (@IsString, @MaxLength(50), @IsNotEmpty)
  name: string (@IsString, @MinLength(2), @MaxLength(20))
  userId: string (@IsOptional, @IsString)
  roomSettings: GameSettingsDto (@IsOptional, @ValidateNested)
  autoStart: boolean (@IsOptional, @IsBoolean)

DrawTileDto:
  roomId: string (@IsString, @IsNotEmpty)

DiscardTileDto:
  roomId: string (@IsString, @IsNotEmpty)
  tileId: number (@IsNumber, @Min(1), @Max(106))

OpenSeriesDto:
  roomId: string (@IsString, @IsNotEmpty)
  sets: number[][] (@IsArray, @ArrayMinSize(1), her set @ArrayMinSize(3))
  userId: string (@IsOptional, @IsString)

OpenPairsDto:
  roomId: string (@IsString, @IsNotEmpty)
  pairs: number[][] (@IsArray, @ArrayMinSize(5), her pair @ArrayMinSize(2))
  userId: string (@IsOptional, @IsString)

ProcessTileDto:
  roomId: string (@IsString, @IsNotEmpty)
  tileId: number (@IsNumber, @Min(1), @Max(106))
  targetPlayerId: string (@IsString, @IsNotEmpty)
  targetSetIndex: number (@IsNumber, @Min(0))
  position: string (@IsOptional, @IsIn(['start', 'end']))

FinishHandDto:
  roomId: string (@IsString, @IsNotEmpty)
  tileId: number (@IsNumber, @Min(1), @Max(106))

Implementasyon:
1. Paketler: class-validator, class-transformer
2. main.ts'e global ValidationPipe ekle:
   app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
3. game.gateway.ts'te:
   - @UsePipes(new ValidationPipe({ whitelist: true }))
   - Her @SubscribeMessage handler'inda payload tipini DTO olarak belirt
4. Validation hatasi durumunda client'a Turkce error mesaji gonder:
   client.emit('error', { message: 'Gecersiz veri: [alan_adi] [hata_aciklamasi]' });

DIKKAT:
- WebSocket'te ValidationPipe NestJS 10+ ile farkli calisiyor
- WsException kullan (HttpException degil)
- Transform: true ile string'den number'a otomatik donusum
```

### 2.6 Environment Variables Gecisi

```
Hardcoded database credentials'lari ve diger konfigurasyonlari .env dosyasina tasii.

Etkilenen Dosyalar:
- game-server/src/app.module.ts (satir 13-22: DB config tamamen hardcoded)
- game-server/src/game/game.gateway.ts (satir 13: CORS origin hardcoded)

Yapilacaklar:

1. game-server/.env dosyasi olustur:
   # Database
   DB_HOST=localhost
   DB_PORT=3306
   DB_USERNAME=root
   DB_PASSWORD=
   DB_DATABASE=okey_sunucu
   DB_SYNCHRONIZE=false

   # JWT
   JWT_SECRET=guclu-bir-random-secret-min-32-karakter
   JWT_EXPIRATION=15m
   JWT_REFRESH_EXPIRATION=7d

   # Server
   PORT=3000
   CORS_ORIGIN=http://localhost:5173

   # Redis (ilerde)
   REDIS_HOST=localhost
   REDIS_PORT=6379
   REDIS_PASSWORD=

   # Environment
   NODE_ENV=development

2. game-server/.env.example olustur (bos/ornek degerlerle, git'e eklenebilir):
   - Ayni yapiyi kopyala, hassas degerleri bosalt

3. game-server/.gitignore dosyasina .env ekle (yoksa dosyayi olustur)

4. @nestjs/config paketi yukle:
   npm install @nestjs/config

5. app.module.ts'i guncelle:
   - ConfigModule.forRoot({ isGlobal: true }) ekle
   - TypeORM config'te environment variable'lari kullan:
     host: configService.get('DB_HOST'),
     port: configService.get<number>('DB_PORT'),
     username: configService.get('DB_USERNAME'),
     password: configService.get('DB_PASSWORD'),
     database: configService.get('DB_DATABASE'),
     synchronize: configService.get('DB_SYNCHRONIZE') === 'true',

6. game.gateway.ts'te CORS origin'i .env'den al:
   cors: {
     origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
     credentials: true
   }

ONEMLI:
- synchronize: .env'de DB_SYNCHRONIZE=false olarak ayarla (default guvenli)
- Development icin ayri .env.development dosyasi kullanilabilir
- Production'da ASLA synchronize: true olmamali
```

### 2.7 TypeORM Migration Altyapisi

```
TypeORM migration altyapisini kur ve synchronize:true'dan gec.

Mevcut: app.module.ts satir 21'de synchronize: true -- production'da tehlikeli.

Yapilacaklar:

1. game-server/src/data-source.ts dosyasi olustur:
   import { DataSource } from 'typeorm';
   import { config } from 'dotenv';
   config();

   export default new DataSource({
     type: 'mysql',
     host: process.env.DB_HOST,
     port: parseInt(process.env.DB_PORT || '3306'),
     username: process.env.DB_USERNAME,
     password: process.env.DB_PASSWORD,
     database: process.env.DB_DATABASE,
     entities: ['src/**/*.entity.ts'],
     migrations: ['src/migrations/*.ts'],
     synchronize: false,
   });

2. package.json'a script'ler ekle:
   "migration:generate": "ts-node -r tsconfig-paths/register ./node_modules/typeorm/cli.js migration:generate src/migrations/Migration -d src/data-source.ts",
   "migration:run": "ts-node -r tsconfig-paths/register ./node_modules/typeorm/cli.js migration:run -d src/data-source.ts",
   "migration:revert": "ts-node -r tsconfig-paths/register ./node_modules/typeorm/cli.js migration:revert -d src/data-source.ts",
   "migration:create": "ts-node -r tsconfig-paths/register ./node_modules/typeorm/cli.js migration:create src/migrations/Migration"

3. Ilk migration'i olustur:
   - Mevcut schema'yi migration'a cevir (generate)
   - game-server/src/migrations/ klasoru olusmali

4. app.module.ts'te:
   - synchronize: false
   - migrations: ['dist/migrations/*.js']
   - migrationsRun: true (opsiyonel -- otomatik migration)

5. .env'de: DB_SYNCHRONIZE=false

DIKKAT:
- Oncelikle mevcut veritabaninin yedeğini al
- synchronize: true ile olusturulmus tablolar migration tarihcesinde olmayacak
- Ilk migration "InitialSchema" olarak olusturup mevcut yapıyi belgele
```

### 2.8 Structured Logging

```
console.log kullanimini structured logging'e donustur.

Mevcut: Tum dosyalarda console.log/console.error/console.warn

Hedef: Winston veya Pino ile structured JSON logging

Implementasyon:

1. Paketler: nest-winston, winston (VEYA nestjs-pino, pino, pino-pretty)

2. Yeni dosya: game-server/src/common/logger.config.ts
   - Development: pino-pretty (renkli, okunabilir)
   - Production: JSON format (ELK/CloudWatch icin)
   - Log seviyeleri: error, warn, info, debug
   - Metadata: timestamp, requestId, roomId, playerId

3. app.module.ts'te global logger olarak ayarla

4. game.service.ts'teki console.log'lari degistir:
   Oncesi: console.log(`Player ${name} joined room ${roomId}`);
   Sonrasi: this.logger.log('Player joined room', { playerName: name, roomId });

5. game.gateway.ts'teki console.log'lari degistir:
   Oncesi: console.log(`Client connected: ${client.id}`);
   Sonrasi: this.logger.log('Client connected', { clientId: client.id });

6. NetworkManager.ts (frontend) -- console.log kalabilir (browser icin sorun degil)
   Ama production build'de console.log'lari strip etmek iyi olur (vite plugin)

Log Formati (JSON):
{
  "level": "info",
  "timestamp": "2026-03-20T10:30:00.000Z",
  "context": "GameService",
  "message": "Player joined room",
  "metadata": {
    "roomId": "abc123",
    "playerName": "Ali",
    "playerId": "user_xyz"
  }
}

DIKKAT:
- Hassas verileri loglamama: password, token, oyuncu eli (hand)
- Error log'larinda stack trace dahil et
- Performance: debug seviyesi production'da kapali olmali
```

### 2.9 Health Check Endpoint

```
Game server'a health check endpoint ekle.

Endpoint: GET /health

Response (200 OK):
{
  "status": "ok",
  "uptime": 12345,
  "timestamp": "2026-03-20T10:30:00.000Z",
  "database": "connected",
  "activeRooms": 42,
  "activePlayers": 168,
  "version": "1.0.0"
}

Response (503 Service Unavailable):
{
  "status": "error",
  "database": "disconnected",
  "error": "..."
}

Implementasyon:
1. Paket: @nestjs/terminus
2. game-server/src/health/health.controller.ts
3. game-server/src/health/health.module.ts
4. DB baglanti kontrolu: TypeOrmHealthIndicator
5. Aktif oda/oyuncu sayisi: GameService'den al
6. Docker/K8s readiness/liveness probe olarak kullanilacak
```

---

## 3. FRONTEND COMPONENT GELISTIRME

### 3.1 Yeni Phaser UI Component

```
Okey client'a yeni bir UI component ekle.

Component: [COMPONENT_ADI]
Konum: games-frontend/okey-client/src/game/ui/[DOSYA].ts
Gorevi: [NE YAPIYOR]

Gereksinimler:
- Phaser 3 GameObject olarak implement et VEYA HTML overlay
- Mobile/tablet/PC responsive olmali (CLAUDE.md responsive kurallari)
- Animasyonlu gosterim (fade in/out veya slide)
- Temiz destroy() method'u (memory leak onleme)
- Scene'e bagli eventleri destroy'da kaldir

Renk Paleti (CLAUDE.md'den):
- Background: #0f172a
- Card BG: #1e293b
- Stroke: #334155
- Primary Text: #e2e8f0
- Secondary Text: #94a3b8
- Accent: #fbbf24
- Success: #4ade80
- Error: #ef4444
- Teal Button: #0f766e

Font: "Segoe UI, system-ui, sans-serif"
```

### 3.2 Okey101Scene.ts Refactoring -- SoundManager Cikarma (ADIM 1)

```
Okey101Scene.ts'ten ses yonetimi logic'ini ayri SoundManager.ts dosyasina cikar.

Bu refactoring'in ILKI. En bagimsiz parcayi cikariyoruz.

Hedef Dosya: games-frontend/okey-client/src/game/managers/SoundManager.ts

Cikarilacak Islevler:
- Ses dosyasi yukleme (preload asamasinda)
- Ses calma fonksiyonlari (play, stop, volume)
- Ses ayarlari (localStorage entegrasyonu)

SoundManager API:
class SoundManager {
  constructor(scene: Phaser.Scene)

  preload(): void  // scene.load.audio(...) cagrilari
  create(): void   // Ses objeleri olustur

  playDrawSound(): void
  playDiscardSound(): void
  playOpenSound(): void
  playTimerWarning(): void
  playTimerTick(): void
  playWinFanfare(): void
  playLoseFanfare(): void
  playButtonClick(): void
  playTurnChange(): void

  setVolume(type: 'sfx' | 'music', value: number): void  // 0-100
  mute(): void
  unmute(): void

  destroy(): void  // Tum sesleri durdur, referanslari temizle
}

Okey101Scene.ts'te degisiklik:
- Ses ile ilgili tum kodlari kaldir
- this.soundManager = new SoundManager(this)
- preload()'da this.soundManager.preload()
- create()'da this.soundManager.create()
- Ses calmak gerektiginde this.soundManager.playXxx() cagir

DIKKAT:
- Mevcut ses islevselligini BOZMA
- Eger ses dosyalari yoksa (henuz eklenmemis), dummy metodlar yaz (console.log)
- destroy() metodunu scene shutdown'da cagir
```

### 3.3 Okey101Scene.ts Refactoring -- DiscardManager Cikarma (ADIM 2)

```
Okey101Scene.ts'ten atik yigini (discard pile) render logic'ini ayri DiscardManager.ts'ye cikar.

Hedef Dosya: games-frontend/okey-client/src/game/managers/DiscardManager.ts

Cikarilacak Islevler:
- 4 oyuncunun atik yiginlarini render etme
- Atik yiginina tas ekleme animasyonu
- Atik yiginini guncelleme (yeni tas atildiginda)
- Pick discard (soldakinin attigi tasi alma) gorsel etkilesimi

DiscardManager API:
class DiscardManager {
  constructor(scene: Phaser.Scene)

  create(boardLayout: BoardLayout): void  // 4 discard pile pozisyonunu ayarla

  addTileToDiscard(playerIndex: number, tile: OkeyTile, animate?: boolean): void
  getLastDiscardedTile(playerIndex: number): OkeyTile | null
  removeLastDiscardedTile(playerIndex: number): void  // pick_discard icin
  clearAll(): void  // Yeni round basinda temizle
  updateAll(discardPiles: OkeyTile[][]): void  // Tam guncelleme (reconnect icin)

  highlightPickable(playerIndex: number, highlight: boolean): void  // Alinabilir tasi vurgula

  destroy(): void
}

Okey101Scene.ts'te degisiklik:
- Discard ile ilgili tum render kodlarini kaldir
- this.discardManager = new DiscardManager(this)
- create()'da this.discardManager.create(boardLayout)
- player_discarded event'inde this.discardManager.addTileToDiscard(...)
- pick_discard event'inde this.discardManager.removeLastDiscardedTile(...)

DIKKAT:
- BoardLayout tipini types.ts'de tanimla (pozisyon bilgileri)
- Responsive pozisyonlari BoardRenderer'dan alacak (simdili sabit)
- Mevcut gorunum/islevselligi degistirme
```

### 3.4 Okey101Scene.ts Refactoring -- PlayerUI Cikarma (ADIM 3)

```
Okey101Scene.ts'ten oyuncu karti UI logic'ini ayri PlayerUI.ts'ye cikar.

Hedef Dosya: games-frontend/okey-client/src/game/managers/PlayerUI.ts

Cikarilacak Islevler:
- 4 oyuncu kartini render etme (isim, skor, avatar, timer)
- Aktif oyuncu vurgulama (turn indicator)
- Skor guncelleme animasyonu
- Disconnect gosterimi
- Bot gosterimi

PlayerUI API:
class PlayerUI {
  constructor(scene: Phaser.Scene)

  create(players: Player[], myPlayerIndex: number): void

  setActivePlayer(playerIndex: number): void  // Aktif oyuncuyu vurgula
  updateScore(playerIndex: number, newScore: number, delta?: number): void
  updateName(playerIndex: number, name: string): void
  setDisconnected(playerIndex: number, isDisconnected: boolean): void
  setBot(playerIndex: number, isBot: boolean): void
  showEmoji(playerIndex: number, emojiId: string): void  // Ilerde chat icin

  getPlayerPosition(playerIndex: number): { x: number, y: number }

  destroy(): void
}

DIKKAT:
- 4 oyuncu pozisyonu: Alt (ben), Sol, Ust, Sag (saat yonu)
- myPlayerIndex'e gore relatif pozisyonlama
- Responsive boyutlar (mobile/tablet/PC)
```

### 3.5 Okey101Scene.ts Refactoring -- TurnManager Cikarma (ADIM 4)

```
Okey101Scene.ts'ten tur zamanlayicisi logic'ini ayri TurnManager.ts'ye cikar.

Hedef Dosya: games-frontend/okey-client/src/game/managers/TurnManager.ts

Cikarilacak Islevler:
- Timer bar render ve animasyon
- Tur baslatma/durdurma
- Timer countdown gorsel guncelleme
- Son 5 saniye uyarisi (kirmizi + flash)
- Tur suresi uzatma (seri/cift actiktan sonra +15s)

TurnManager API:
class TurnManager {
  constructor(scene: Phaser.Scene)

  create(): void

  startTurn(playerIndex: number, durationMs: number): void
  stopTurn(): void
  extendTurn(extraMs: number): void  // +15s acma sonrasi

  getCurrentPlayerIndex(): number
  getRemainingTime(): number
  isMyTurn(): boolean

  // Gorsel
  setTimerBarPosition(x: number, y: number, width: number): void

  // Olaylar (Phaser events uzerinden)
  // Emit: 'turn_timeout' (eger client-side timeout gosterimi gerekiyorsa)

  destroy(): void
}

Timer Gorsel Spesifikasyonu:
- Normal (>5s): Yesil bar (#4ade80), duz azalma
- Uyari (5s-3s): Kirmizi bar (#ef4444)
- Kritik (<3s): Kirmizi bar, flash efekti (alpha 0.3-1.0, 500ms cycle)
- Bar yuksekligi: 6px
- Bar genisligi: Aktif oyuncu kartinin genisligi
- Bar pozisyonu: Oyuncu kartinin hemen altinda
```

### 3.6 Okey101Scene.ts Refactoring -- ActionButtons Cikarma (ADIM 5)

```
Okey101Scene.ts'ten aksiyon butonlari logic'ini ayri ActionButtons.ts'ye cikar.

Hedef Dosya: games-frontend/okey-client/src/game/managers/ActionButtons.ts

Cikarilacak Islevler:
- "Seri Ac" butonu
- "Cift Ac" butonu
- "Isle" butonu (process_tile)
- "Topla" butonu (pick_discard)
- "Geri Birak" butonu (revert_pick_discard)
- "Bitir" butonu (finish_hand)
- Buton durumu yonetimi (enabled/disabled/visible/hidden)

ActionButtons API:
class ActionButtons {
  constructor(scene: Phaser.Scene)

  create(): void

  showOpenSeriesButton(enabled: boolean): void
  showOpenPairsButton(enabled: boolean): void
  showProcessButton(enabled: boolean): void
  showPickDiscardButton(enabled: boolean): void
  showRevertButton(enabled: boolean): void
  showFinishButton(enabled: boolean): void
  showSkipOpenButton(enabled: boolean): void  // Folded mode icin
  showHintButton(enabled: boolean, remaining: number): void  // Hint sistemi icin

  hideAll(): void

  // Buton click callback'leri Phaser events uzerinden:
  // 'action_open_series', 'action_open_pairs', 'action_process',
  // 'action_pick_discard', 'action_revert', 'action_finish',
  // 'action_skip_open', 'action_hint'

  destroy(): void
}

Layout:
- Mobile: Yuvarlak, floating, rack'in sol/sag tarafinda
- Tablet: Sol grup (Seri/Cift) ve Sag grup (Ac/Bitir)
- Desktop: Yatay bar, rack'in ustunde
- Buton boyutu: Min 44x44px (dokunma alani)
- Renk: Teal #0f766e (aktif), #334155 (disabled)
```

### 3.7 Okey101Scene.ts Refactoring -- GameEventHandler Cikarma (ADIM 6)

```
Okey101Scene.ts'ten tum network event listener'lari ayri GameEventHandler.ts'ye cikar.

Hedef Dosya: games-frontend/okey-client/src/game/handlers/GameEventHandler.ts

Cikarilacak Islevler:
- game_started event handler
- draw_success event handler
- player_drew event handler
- player_discarded event handler
- open_series_success event handler
- open_pairs_success event handler
- round_ended event handler
- game_over event handler
- hand_update event handler
- player_score_update event handler
- server_error event handler
- room_state event handler
- player_joined event handler
- connection_lost / connection_restored handler

GameEventHandler API:
class GameEventHandler {
  constructor(
    scene: Phaser.Scene,
    managers: {
      board: BoardRenderer,
      rack: RackManager,
      playerUI: PlayerUI,
      turn: TurnManager,
      actions: ActionButtons,
      discard: DiscardManager,
      sound: SoundManager,
    }
  )

  setupListeners(): void    // Tum scene.events.on(...) tanimla
  removeListeners(): void   // Tum scene.events.off(...) temizle

  destroy(): void
}

Bu handler, scene event'lerini dinler ve ilgili manager'lara yonlendirir.
Ornek:
  scene.events.on('draw_success', (data) => {
    managers.rack.addTile(data.tile);
    managers.board.updateDeckCount(data.deckCount);
    managers.sound.playDrawSound();
  });

DIKKAT:
- Event isimleri NetworkManager.ts'teki emit isimlerine uyumlu olmali
- Her listener'da null/undefined kontrolu yap (reconnect senaryolari)
- removeListeners()'da TUM listener'lari kaldirdigindan emin ol
```

### 3.8 Okey101Scene.ts Refactoring -- BoardRenderer ve RackManager (ADIM 7-8)

```
Okey101Scene.ts'ten kalan buyuk parclari cikar: BoardRenderer ve RackManager.

Bu EN KARMASIK adim. Onceki 6 manager cikarildiktan sonra yapilmali.

--- BoardRenderer ---
Dosya: games-frontend/okey-client/src/game/managers/BoardRenderer.ts

Islevler:
- Masa (table) arkaplan render
- Grid/layout hesaplama (responsive)
- Gosterge tasi render
- Deck (deste) gorseli ve sayi gosterimi
- Genel board layout pozisyon hesaplari

API:
class BoardRenderer {
  constructor(scene: Phaser.Scene)
  create(): void
  setIndicator(tile: OkeyTile): void
  updateDeckCount(count: number): void
  getLayout(): BoardLayout  // Diger manager'larin kullanacagi pozisyonlar
  resize(width: number, height: number): void  // Responsive
  destroy(): void
}

--- RackManager ---
Dosya: games-frontend/okey-client/src/game/managers/RackManager.ts

Islevler:
- Istaka slotlari render
- Tas ekleme/cikarma
- Drag & drop
- Tas secimi (tile selection)
- Secili taslari gruplama (seri/cift acma icin)
- Otomatik siralama

API:
class RackManager {
  constructor(scene: Phaser.Scene)
  create(hand: OkeyTile[]): void

  addTile(tile: OkeyTile, animate?: boolean): void
  removeTile(tileId: number): void
  updateHand(hand: OkeyTile[]): void  // Tam guncelleme

  getSelectedTiles(): OkeyTile[]
  clearSelection(): void
  selectTile(tileId: number): void
  deselectTile(tileId: number): void

  sortByColor(): void
  sortByValue(): void

  enableDragDrop(enabled: boolean): void

  // Events:
  // 'tile_selected', 'tile_deselected', 'tile_double_clicked',
  // 'tile_drag_start', 'tile_drag_end', 'tile_dropped'

  destroy(): void
}

DIKKAT:
- RackManager en karmasik manager -- drag & drop, touch, responsive hepsi burada
- BoardRenderer'dan layout bilgisini almali (pozisyonlar)
- Mevcut drag & drop mantigi birebir korunmali
- Her adimda test et, regresyon olmadigindan emin ol
```

### 3.9 Loading Screen Ekleme

```
Okey client icin loading/splash screen ekle.

Gecis Akisi: BootScene (yeni) -> PreloadScene (yeni) -> LobbyScene -> Okey101Scene

1. BootScene (minimal):
   - Dosya: games-frontend/okey-client/src/game/scenes/BootScene.ts
   - Sadece temel fontlari ve logo'yu yukle
   - Hizli gecis (< 1s)
   - Arkaplan: #0f172a

2. PreloadScene (asil loading):
   - Dosya: games-frontend/okey-client/src/game/scenes/PreloadScene.ts
   - Tum asset'leri yukle (taslar, sesler, sprite'lar)

   Gorunum:
   - Arkaplan: #0f172a (tam ekran)
   - Merkez: "ALVEXA" text (font: 36px bold, renk: #e2e8f0)
   - Altinda: "OKEY 101" (font: 24px, renk: #fbbf24)
   - Progress bar: Yatay (%60 genislik, 8px yukseklik)
     - Arkaplan: #334155
     - Dolu: #0f766e (teal)
     - Altinda text: "Yukleniyor..." (renk: #94a3b8)

   Yukleme asamalari (text degisir):
   - "Taslar yukleniyor..." (sprite'lar)
   - "Sesler yukleniyor..." (audio)
   - "Baglaniliyor..." (socket connect)
   - "Hazir!"

   Progress bar:
   - this.load.on('progress', (value) => { bar.width = maxWidth * value; })
   - this.load.on('complete', () => { /* gecis */ })

   Gecis: Fade out (500ms) -> LobbyScene

3. main.ts'te scene sirasini guncelle:
   scene: [BootScene, PreloadScene, LobbyScene, Okey101Scene]

4. Mevcut LobbyScene ve Okey101Scene'deki preload() icindeki asset yuklemeleri
   PreloadScene'e tasi (tek noktadan yukleme)

DIKKAT:
- Asset'lerin preload'da tamamen yuklenmesi gerekiyor (lazy load yok)
- Socket.IO baglantisi PreloadScene sonunda veya LobbyScene basinda kurulabilir
- Mobile'da progress bar ozellikle onemli (yavas aglar)
```

### 3.10 Animasyon Sistemi Implementasyonu

```
Oyun animasyonlarini implement et. CLAUDE.md Bolum 16'daki detayli spesifikasyonlari takip et.

Yeni dosya: games-frontend/okey-client/src/game/managers/AnimationManager.ts
(VEYA her manager kendi animasyonunu yapsin -- tercih meselesi)

Oncelik sirasi:
1. Tas cekme animasyonu (draw_tile) -- EN ONEMLI
2. Tas atma animasyonu (discard_tile) -- EN ONEMLI
3. Tur degisimi (aktif oyuncu highlight) -- ONEMLI
4. Timer uyarisi (son 5s kirmizi, son 3s flash) -- ONEMLI
5. Seri/cift acma cascade -- ORTA
6. Oyun sonu confetti/kazanma -- ORTA
7. Pick discard animasyonu -- DUSUK

Her animasyon icin:
- Phaser.Tweens.TweenManager kullan
- Animasyon sirasinda input disable (gerekiyorsa)
- Animasyon bitisinde callback (onComplete)
- Animasyonu skip edebilme (hizli mod icin)

Animasyon config (sabitler):
games-frontend/okey-client/src/game/config/animation.config.ts

export const ANIM = {
  DRAW_DURATION: 300,
  DRAW_EASING: 'Quad.easeOut',
  DISCARD_DURATION: 300,
  DISCARD_EASING: 'Quad.easeIn',
  DISCARD_ARC_HEIGHT: -50,
  OPEN_STAGGER: 100,
  OPEN_DURATION: 300,
  TURN_PULSE_DURATION: 1000,
  TIMER_FLASH_DURATION: 500,
  WIN_CONFETTI_DURATION: 3000,
  WIN_CONFETTI_COUNT: 100,
  WIN_TEXT_BOUNCE_DURATION: 500,
  PICK_DISCARD_DURATION: 400,
  FADE_DURATION: 200,
};

Ornek tween (tas cekme):
this.scene.tweens.add({
  targets: tileSprite,
  x: targetX,
  y: targetY,
  scaleX: 1,
  scaleY: 1,
  alpha: 1,
  duration: ANIM.DRAW_DURATION,
  ease: ANIM.DRAW_EASING,
  onComplete: () => { /* istakaya ekle */ }
});

DIKKAT:
- Animasyon sirasinda state mutation olmasin (once state guncelle, sonra animate et)
- Mobile'da animasyon daha kisa olabilir (performans)
- Tum animasyonlar opsiyonel olmali (skip mode)
```

---

## 4. BUG FIX

### 4.0 Genel Bug Fix Sablonu

```
101 Okey projesinde bir bug var.

Dosya: [DOSYA_YOLU]
Satir: ~[SATIR_NUMARASI]
Sorun: [NE OLUYOR]
Beklenen Davranis: [NE OLMALI]
Reproduce Adimlari:
1. [ADIM 1]
2. [ADIM 2]
3. [ADIM 3]

Ek Bilgi:
- Bug sadece [KOSUL] durumunda olusuyor
- Console'da hata: [HATA MESAJI varsa]
- Son commit sonrasi mi olustu: [EVET/HAYIR]

Lutfen:
1. Root cause analizi yap
2. Fix'i implement et
3. Ayni hatanin baska dosyalarda olup olmadigini kontrol et
4. Edge case'leri dusun
5. Regression riski varsa belirt
```

### 4.1 Bilinen Bug -- fullStateDebug Guvenlik Acigi (BUG-001)

```
game.gateway.ts ve NetworkManager.ts icindeki fullStateDebug guvenlik acigini duzelt.

Sorun: Tum oyun state'i (diger oyuncularin elleri dahil) client'a gonderiliyor.
Bu, bir oyuncunun browser DevTools'tan baskalarinin elindeki taslari gormesine olanak taniyor.

Etkilenen Dosyalar ve Satirlar:

1. game.gateway.ts -- game_started event emit:
   - fullStateDebug alanini KALDIR
   - Her oyuncuya ayri emit yap (sadece kendi eli)

   Oncesi:
   this.server.to(roomId).emit('game_started', { ...data, fullStateDebug: room });

   Sonrasi:
   for (const player of room.players) {
     if (player && !player.isBot) {
       const socket = this.server.sockets.sockets.get(player.id);
       if (socket) {
         socket.emit('game_started', {
           ...commonData,
           hand: player.hand,  // Sadece bu oyuncunun eli
           myPlayerIndex: room.players.indexOf(player),
         });
       }
     }
   }

2. game.gateway.ts -- room_state event emit:
   - Diger oyuncularin hand alanini [] olarak gonder
   - Kendi hand'ini gonder

3. NetworkManager.ts satir 110:
   - fullStateDebug: room referansini kaldir
   - room_state handler'inda fullStateDebug kullanma

4. Okey101Scene.ts:
   - fullStateDebug'a referans veren tum yerleri bul ve kaldir
   - Sadece kendi hand'i ve diger oyuncularin hand.length bilgisini kullan

Test:
- Browser DevTools -> Network -> WebSocket -> mesajlari incele
- Hicbir mesajda diger oyuncularin el taslari (hand array icerikleri) olmamali
- Sadece hand.length (tas sayisi) gorunmeli

DIKKAT:
- Bu duzeltme sonrasi reconnect senaryosunu test et
- room_state event'inde kendi elinin dogru geldigini dogrula
- game_started event'inde commonData'ya hand EKLEME (her oyuncuya ayri)
```

### 4.2 Bilinen Bug -- Duplicate Event Listener (BUG-002)

```
NetworkManager.ts dosyasinda duplicate event listener'lari duzelt.

Sorun:
- round_ended: Satir 66 VE satir 132'de iki kez tanimli -> double-fire
- game_over: Satir 71 VE satir 136'da iki kez tanimli -> double-fire

Dosya: games-frontend/okey-client/src/game/NetworkManager.ts

Duzeltme Adimlari:

1. Satir 132-138 arasindaki duplicate listener'lari SIL:
   // KALDIRILACAK (duplicate):
   this.socket.on("round_ended", (data) => { ... });   // satir 132
   this.socket.on("game_over", (data) => { ... });     // satir 136

2. Satir 66-74 arasindaki listener'lari KORU (bunlar dogru olan):
   this.socket.on("round_ended", (data: any) => { ... });  // satir 66
   this.socket.on("game_over", (data: any) => { ... });    // satir 71

3. Tum listener'lari kontrol et -- baska duplicate var mi:
   - room_state: 1 kez (OK)
   - game_started: 1 kez (OK)
   - draw_success: 1 kez (OK)
   - player_discarded: 1 kez (OK)
   - player_opened_series: 1 kez (OK)
   - player_opened_pairs: 1 kez (OK)
   - round_ended: 2 KEZ -> 1'ini sil
   - game_over: 2 KEZ -> 1'ini sil

4. Cleanup metodu ekle (veya mevcut varsa dogrula):
   public destroy() {
     this.socket.off("round_ended");
     this.socket.off("game_over");
     this.socket.off("draw_success");
     // ... tum listener'lar
     this.socket.disconnect();
   }

5. Scene destroy/shutdown'da NetworkManager.destroy() cagrildigini dogrula.

Regression Testi:
- Oyun sonunda (round_ended) overlay'in bir kez gorunmesi lazim
- game_over event'inin bir kez fire etmesi lazim
- Console'da duplicate log olmamali
```

### 4.3 Bilinen Bug -- Negatif Chip Balance (BUG-003)

```
game.service.ts icindeki negatif chip balance bug'ini duzelt.

Sorun: p.chips -= betAmount satiri yeterli kontrol yapmadan
       oyuncunun bakiyesini negatife dusrebiliyor.

Beklenen: Yeterli bakiye yoksa islem reddedilmeli ve Turkce hata donmeli.

Duzeltilecek Yerler (game.service.ts icinde):

1. joinRoom metodu:
   - Oyuncu katilmadan ONCE chip kontrolu:
     const betAmount = parseBetAmount(room.settings.betAmount); // "5-100 TL" -> 5
     if (user.chips < betAmount) {
       return { success: false, error: 'Yetersiz bakiye. Bu masaya katilmak icin en az ' + betAmount + ' TL gereklidir.' };
     }

2. startGame metodu:
   - Oyun baslamadan ONCE tum gercek oyuncular icin kontrol:
     for (const player of room.players) {
       if (player && !player.isBot) {
         if (player.chips < betAmount) {
           // Bu oyuncuyu cikar veya oyunu baslatma
           return { success: false, error: player.name + ' oyuncusunun bakiyesi yetersiz.' };
         }
       }
     }
   - Chip deduction'i kontrol sonrasinda yap

3. Genel guard fonksiyonu ekle:
   private ensureSufficientBalance(player: Player, amount: number): void {
     if (player.chips < amount) {
       throw new Error('Yetersiz bakiye');
     }
   }

4. parseBetAmount yardimci fonksiyonu:
   - "5-100 TL" -> 5 (minimum bet)
   - "50-1000 TL" -> 50 (minimum bet)

5. Ilerde WalletService.debit() icinde atomik kontrol:
   - SELECT chips FROM users WHERE id = ? FOR UPDATE
   - if (chips < amount) throw
   - UPDATE users SET chips = chips - amount WHERE id = ?

DIKKAT:
- Bot'larin chip kontrolune tabi tutulmasi gerekmiyor (sonsuz bakiye)
- Mevcut oyundaki oyuncular icin mid-game chip kontrolu yapma (sadece giris ve baslangic)
- parseBetAmount: betAmount string formati tutarli mi kontrol et
```

### 4.4 Bilinen Bug -- Duplicate Round-End Logic (BUG-005)

```
game.service.ts icindeki duplicate round-end logic'ini birlestir.

Sorun: discardTile ve drawTile metodlarinin ikisinde de
       "deste bittiyse round'u bitir" mantigi tekrarlaniyor.

Mevcut (pseudocode):
  // drawTile icinde:
  if (room.deck.length === 0) {
    // skor hesapla, round_ended emit et, state guncelle
  }

  // discardTile icinde:
  if (room.deck.length === 0) {
    // AYNI skor hesapla, AYNI round_ended emit et, AYNI state guncelle
  }

Duzeltme:

1. Ortak metod olustur:
   private checkAndEndRound(room: GameRoom, reason: string): RoundEndResult | null {
     if (room.deck.length > 0 && reason !== 'hand_finished') {
       return null; // Round devam ediyor
     }

     // Skor hesapla
     const scores = this.calculateRoundScores(room, reason);

     // State guncelle
     room.isGameStarted = false;
     this.clearTimer(room);

     // DB kayit
     this.saveGameResult(room, scores);
     this.saveRoomToDB(room);

     return { scores, winnerIndex, reason };
   }

2. drawTile'dan round-end kontrolunu cikar, yerine:
   const roundEnd = this.checkAndEndRound(room, 'deck_empty');
   if (roundEnd) return roundEnd;

3. discardTile'dan round-end kontrolunu cikar, yerine:
   const roundEnd = this.checkAndEndRound(room, 'deck_empty');
   if (roundEnd) return roundEnd;

4. finishHand'dan da ayni mekanizmayi kullan:
   const roundEnd = this.checkAndEndRound(room, 'hand_finished');

DIKKAT:
- Gateway'deki emit logic'i de buna uyumlu olmali
- Round-end event payload'i degismemeli (backward compatible)
- lastCalculatedRound kontrolu ile double calculation onle
```

### 4.5 Bilinen Bug -- scheduleAutoRestart Gateway Erisimi (BUG-006)

```
game.service.ts icindeki scheduleAutoRestart metodunun gateway'e erisememesi sorununu duzelt.

Sorun: GameService icinden broadcast yapilamiyor cunku Gateway referansi yok.

Cozum Alternatifleri:

1. NestJS EventEmitter2 kullan (ONERILEN):
   - Paket: @nestjs/event-emitter
   - Service'te: this.eventEmitter.emit('game.autoRestart', { roomId });
   - Gateway'de: @OnEvent('game.autoRestart') handleAutoRestart(data) { ... }

2. Gateway referansini Service'e inject et:
   - Service constructor'ina @Inject(forwardRef(() => GameGateway)) ekle
   - Circular dependency dikkat!

3. Callback pattern:
   - Service'te: room.onAutoRestart callback'i tut
   - Gateway'de: room olusturulurken callback'i ata

Onerilen implementasyon (EventEmitter2):

game-server/src/game/game.service.ts:
  constructor(
    private eventEmitter: EventEmitter2,
    // ... diger injection'lar
  ) {}

  private scheduleAutoRestart(roomId: string) {
    setTimeout(() => {
      this.eventEmitter.emit('game.autoRestart', { roomId });
    }, RESTART_DELAY_MS);
  }

game-server/src/game/game.gateway.ts:
  @OnEvent('game.autoRestart')
  handleAutoRestart({ roomId }) {
    const room = this.gameService.getRoom(roomId);
    if (room) {
      this.server.to(roomId).emit('game_restarting', { countdown: 5 });
      // ... restart logic
    }
  }

game.module.ts:
  imports: [EventEmitterModule.forRoot(), ...]
```

---

## 5. REFACTORING

### 5.0 Genel Refactoring Sablonu

```
[DOSYA_ADI] refactor etmem gerekiyor.

Mevcut Sorun:
[SORUN_ACIKLAMASI]

Hedef:
[HEDEF_YAPI]

Kisitlar:
- Mevcut API/interface degismemeli (backward compatible)
- Hicbir feature kaybolmamali
- Adim adim yapilabilmeli (big bang degil)
- Her adim sonrasinda calisan durumda olmali

Oncelik:
- Okunabilirlik > Performans
- Tip guvenligi artmali (any azalmali)
- Test edilebilirlik artmali
```

### 5.1 Sabit Tanimlama Refactor (Constants)

```
game.service.ts ve game.logic.ts icindeki magic number'lari sabitlere cek.

Yeni Dosya: game-server/src/game/game.constants.ts

Magic Number'lar ve Karsilik Gelen Sabitler:
- 101    -> SCORE_OPENING_MINIMUM = 101
- 202    -> PENALTY_NO_OPEN = 202
- 101    -> PENALTY_OKEY_DISCARD = 101
- 101    -> PENALTY_JOKER_IN_HAND = 101
- -101   -> WINNER_BONUS = -101
- 20000  -> TURN_DURATION_MS = 20000
- 60000  -> DISCONNECT_GRACE_PERIOD_MS = 60000
- 5000   -> BOT_TURN_DELAY_MS = 5000
- 10000  -> RESTART_DELAY_MS = 10000
- 15000  -> TIMER_EXTENSION_MS = 15000
- 1000   -> INITIAL_CHIPS = 1000
- 5      -> MIN_PAIRS_TO_OPEN = 5
- 3      -> MIN_TILES_PER_SET = 3
- 106    -> TOTAL_TILES = 106
- 2      -> FAKE_OKEY_COUNT = 2
- 4      -> PLAYER_COUNT = 4
- 13     -> MAX_TILE_VALUE = 13

Adimlar:
1. game.constants.ts dosyasini olustur, tum sabitleri tanimla
2. game.service.ts'te: import ve kullan
3. game.logic.ts'te: import ve kullan
4. game.gateway.ts'te: gerekli sabitleri import et
5. Eger frontend'te de ayni sabitler varsa: shared constants paketi veya kopyala

DIKKAT:
- Her degisiklik sonrasi mevcut davranisi bozmadigindan emin ol
- Sabit isimlerini net ve aciklayici yap
- Gruplayarak tanimla (score, timer, penalty, game)
```

### 5.2 game.service.ts Backend Refactoring -- ScoringEngine Cikarma

```
game.service.ts'ten skor hesaplama logic'ini ayri ScoringEngine.ts'ye cikar.

Hedef Dosya: game-server/src/game/services/ScoringEngine.ts

Cikarilacak Metodlar:
- calculateRoundScores(room, reason) -> ScoreResult[]
- calculatePlayerPenalty(player, room) -> number
- applyWinnerBonus(scores, winnerIndex) -> void
- handleCoopScoring(scores, room) -> void
- handleDeckEmptyScoring(room) -> ScoreResult
- buildScoresTable(room, scores) -> ScoresTableRow[]

ScoringEngine API:
@Injectable()
export class ScoringEngine {
  calculateRoundScores(room: GameRoom, winnerIndex: number, reason: 'hand_finished' | 'deck_empty'): RoundScoreResult {
    // Her oyuncu icin ceza hesapla
    // Kazanana bonus ver
    // Co-op modda takim skorlarini birle
    // ScoresTable olustur
    return { scores, scoresTable, winnerIndex, winnerIndices, isDraw };
  }
}

Interface'ler (game.types.ts'e ekle):
interface ScoreResult {
  playerIndex: number;
  playerName: string;
  penalty: number;
  jokerPenalty: number;
  okeyDiscardPenalty: number;
  totalRoundScore: number;
  cumulativeScore: number;
}

interface RoundScoreResult {
  scores: ScoreResult[];
  scoresTable: ScoresTableRow[];
  winnerIndex: number;
  winnerIndices: number[];
  isDraw: boolean;
}

game.service.ts'te degisiklik:
- constructor'a ScoringEngine inject et
- Inline skor hesaplamalarini this.scoringEngine.calculateRoundScores(...) ile degistir

DIKKAT:
- Mevcut skor hesaplama mantigi BIREBIR korunmali
- Testler yazildiktan sonra refactor yapmak daha guvenli
- CLAUDE.md'deki skor tablosuna (Bolum 5) uygunlugu dogrula
```

### 5.3 game.service.ts Backend Refactoring -- BotEngine Cikarma

```
game.service.ts'ten bot AI logic'ini ayri BotEngine.ts'ye cikar.

Hedef Dosya: game-server/src/game/services/BotEngine.ts

Cikarilacak Metodlar:
- playBotTurn(room) -> BotAction
- botDecideDiscard(hand, openedSets) -> tileId
- botDecideOpen(hand, room) -> { type: 'series' | 'pairs' | 'none', sets/pairs }
- fillEmptySlotsWithBots(room) -> void
- convertPlayerToBot(room, playerIndex) -> void

BotEngine API:
@Injectable()
export class BotEngine {
  constructor(private scoringEngine: ScoringEngine) {}

  playBotTurn(room: GameRoom): BotTurnResult {
    const player = room.players[room.turnIndex];

    // 1. Tas cek (desteden veya soldakinden -- basit: her zaman desteden)
    const drawnTile = this.drawForBot(room);

    // 2. Acma deneme
    const openResult = this.tryBotOpen(player, room);

    // 3. Atilacak tasi sec (greedy: en az faydalı tas)
    const discardTileId = this.selectDiscardTile(player, room);

    // 4. Eli bitirme kontrolu
    const canFinish = this.checkBotFinish(player, room);

    return { drawnTile, openResult, discardTileId, canFinish };
  }

  fillEmptySlotsWithBots(room: GameRoom): void { ... }
  convertPlayerToBot(room: GameRoom, playerIndex: number): void { ... }
}

Bot AI Iyilestirme Onerileri (ilerde):
- Mevcut: Greedy (findBestSets + en dusuk degerli tasi at)
- Hedef: Heuristic-based (rakibin attiklarina bakararak strateji)
- Uzun vade: Monte Carlo simulasyonu (en iyi hamle tahmini)

DIKKAT:
- Mevcut bot davranisi degismemeli (sadece kod organizasyonu)
- Bot timer'lar (setTimeout) TurnEngine'e tasinmali, BotEngine sadece karar versin
- findBestSets ve findBestPairs game.logic.ts'te kalmali (BotEngine bunlari kullansın)
```

### 5.4 game.service.ts Backend Refactoring -- WalletService Cikarma

```
game.service.ts'ten finansal islem logic'ini ayri WalletService.ts'ye cikar.

Detayli spec icin Prompt 2.2'ye bak.

Onceki:
  // game.service.ts icinde inline:
  player.chips -= betAmount;
  await this.userRepo.save(user);
  await this.txnRepo.save(new Transaction({ ... }));

Sonraki:
  // game.service.ts icinde:
  await this.walletService.debit(player.userId, betAmount, TransactionReason.GAME_FEE, room.id);
```

### 5.5 Frontend/Backend Shared Types

```
Frontend ve backend arasinda paylasilan tipleri senkronize et.

Sorun: OkeyTile, Player, GameSettings gibi tipler hem backend'te (game.service.ts, game.logic.ts)
hem de frontend'te (okeyLogic.ts, Okey101Scene.ts) farkli sekillerde tanimli.

Cozum Alternatifleri:

1. Manuel senkronizasyon (BASIT, SIMDIKI COZUM):
   - games-frontend/okey-client/src/game/types/shared.types.ts dosyasi olustur
   - game-server/src/game/game.types.ts ile ayni interface'leri tanimla
   - Degisiklik olursa HER IKI dosyayi da guncelle

2. Shared package (ILERI FAZ):
   - alvexa_game/shared/ klasoru
   - npm workspace ile her iki proje bu paketi kullansın

Paylasilan Tipler:
- OkeyTile { id, color, value, isFakeOkey }
- OkeyColor (type alias)
- GameSettings { betAmount, gameMode, isCoop, isAssisted, isFolded, totalRounds }
- PlayerPublic { name, isBot, score, handCount, openedSets, openedPairs, disconnected }
  (Hand icerigini degil, sadece sayisini paylas!)
- RoundEndPayload { winnerIndex, winnerIndices, isDraw, scores, ... }

DIKKAT:
- Player.hand ASLA client'a gonderilmemeli (security -- fullStateDebug bug'i)
- PlayerPublic interface'i sadece client'in gorebilecegi bilgileri icersin
```

---

## 6. SECURITY FIX

### 6.0 Genel Security Fix Sablonu

```
Guvenlik acigi var.

Acik Tipi: [XSS/INJECTION/AUTH_BYPASS/INFO_LEAK/RACE_CONDITION]
Dosya: [DOSYA_YOLU]
Etki: [NE OLABILIR]
Severity: [CRITICAL/HIGH/MEDIUM/LOW]

Ilgili Kod:
[KISACA ACIKLA]

Lutfen:
1. Acigi analiz et
2. Fix implement et
3. Benzer aciklar icin ilgili dosyalari tara
4. Regression testi onerileri ver
5. Defense-in-depth ekstra katmanlar oner

DIKKAT: Financial integrity soz konusuysa atomicity garanti edilmeli.
```

### 6.1 fullStateDebug Guvenlik Acigi (KRITIK)

```
Detayli spec icin Prompt 4.1'e bak (BUG-001).

Ozet:
1. fullStateDebug key'ini tum event emit'lerden kaldir
2. Her oyuncuya sadece kendi elini gonder
3. room_state'te diger oyuncularin hand'ini [] yap
4. Client-side'da fullStateDebug kullanan yerleri temizle
5. NetworkManager.ts satir 110'daki fullStateDebug: room referansini kaldir
```

### 6.2 CSPRNG Gecisi (Math.random -> crypto)

```
Oyun icin kullanilan rastgele sayi uretimini kriptografik olarak guvenli hale getir.

Sorun: Math.random() kriptografik olarak guvenli degil.
Gercek parali bir oyunda RNG manipulasyonu riski var.

Etkilenen Yerler:
- game.logic.ts: createInitialDeal() icindeki shuffle
- game.service.ts: Bot hareketlerinde rastgele secim

Duzeltme:

1. Yeni dosya: game-server/src/common/secure-random.ts

import { randomInt, randomBytes } from 'crypto';

export function secureShuffleArray<T>(array: T[]): T[] {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export function secureRandomInt(min: number, max: number): number {
  return randomInt(min, max);
}

2. game.logic.ts'te:
   - Math.random() ile yapilan shuffle'i secureShuffleArray ile degistir
   - Fisher-Yates shuffle zaten kullaniliyor olabilir -- sadece RNG kaynagini degistir

3. game.service.ts'te:
   - Bot tile secimi, random islemler -> secureRandomInt

DIKKAT:
- crypto.randomInt() Node.js 14.10+ gerektirir (mevcut: 20+, OK)
- Performance: crypto.randomInt() Math.random()'dan yavasir ama oyun icin onemli degil
- Bu degisiklik GLI/RNG sertifikasyonu icin onkosul
- Frontend'te Math.random kalabilir (client-side RNG guvenlik gerektirmez)
```

---

## 7. TEST YAZMA

### 7.0 Genel Test Sablonu

```
[DOSYA/MODUL] icin [UNIT/INTEGRATION] test yaz.

Test Framework: Jest + @nestjs/testing
Dosya Konumu: [TEST_DOSYA_YOLU]

Test Edilecek:
1. [FONKSIYON_1] - [NE YAPIYOR]
2. [FONKSIYON_2] - [NE YAPIYOR]

Senaryolar:
- Happy path: [NORMAL AKIS]
- Edge case 1: [SINIR DURUMU]
- Edge case 2: [SINIR DURUMU]
- Error case: [HATA DURUMU]

Kurallar:
- describe/it/expect pattern kullan
- Mock'lar acik ve anlasilir olsun
- Her test isolated (baska testlere bagli degil)
- Turkce describe/it metinleri
```

### 7.1 game.logic.ts Unit Testleri

```
game.logic.ts dosyasi icin kapsamli unit testler yaz.

Dosya: game-server/src/game/game.logic.spec.ts

Test Edilecek Fonksiyonlar:

1. createAllTiles()
   - 106 tas olusturulmali (104 normal + 2 sahte okey)
   - 4 renk (yellow, blue, black, red), 13 deger (1-13), 2 kopya = 104
   - 2 sahte okey (color: 'joker', value: 0, isFakeOkey: true)
   - Tum ID'ler unique olmali
   - ID'ler 1'den baslamali

2. createInitialDeal()
   - 4 oyuncuya dagitim: Toplam 85 tas (22+21+21+21)
   - Ilk oyuncu 22 tas, digerleri 21 tas
   - Gosterge tasi sahte okey olmamali (isFakeOkey !== true)
   - Kalan destede 106 - 85 - 1 (gosterge) = 20 tas olmali
   - Joker degeri: gosterge.value + 1 (13 ise 1)
   - Joker rengi: gosterge.color ile ayni
   - Toplam (el + deste + gosterge) = 106

3. isValidSeries()
   - Gecerli run: Ayni renk, 3+ ardisik deger (ornek: red 4-5-6)
   - Gecerli run (uzun): Ayni renk, 5 ardisik (ornek: blue 1-2-3-4-5)
   - Gecerli group: Ayni deger, 3+ farkli renk (ornek: 7-red, 7-blue, 7-black)
   - Gecerli group (4): 4 farkli renk ayni deger
   - Gecersiz: 2 taslik set (cok kisa)
   - Gecersiz: Farkli renk ardisik (red 4, blue 5, black 6)
   - Gecersiz: Ayni renk ardisik degil (red 4, red 6, red 7)
   - Gecersiz: Ayni renk ayni deger group'ta (red 7, red 7, blue 7)
   - Joker ile gecerli run: red 4, JOKER, red 6
   - Joker ile gecerli group: JOKER, blue 7, black 7
   - Sahte okey ile gecerli (joker gibi davranir)
   - Bos set -> false

4. isValidPair()
   - Gecerli: Ayni renk + ayni deger, 2 adet
   - Gecersiz: Farkli renk
   - Gecersiz: Farkli deger
   - Gecersiz: 1 taslik "pair"
   - Joker pair: joker + herhangi bir tas

5. calculateSeriesPoints()
   - 3 taslik run (4-5-6): 15 puan
   - 4 taslik run (10-11-12-13): 46 puan
   - Group (7-7-7): 21 puan
   - Jokerli: Joker, tasi temsil ettigi degerde sayilir

6. findBestSets() ve findBestPairs()
   - Bos el: bos array donus
   - Acilabilir seri bulunan el: En az bir set donmeli
   - Cift bulunan el: En az bir pair donmeli
   - Karmasik el: Birden fazla set/pair bulunabilir

Her test Turkce aciklama icersin:
describe('createInitialDeal', () => {
  it('4 oyuncuya toplam 85 tas dagitmali (22+21+21+21)', () => { ... });
  it('gosterge tasi sahte okey olmamali', () => { ... });
  it('joker degeri gosterge+1 olmali (13 ise 1)', () => { ... });
});
```

### 7.2 Skor Hesaplama Testleri

```
Skor hesaplama senaryolari icin kapsamli testler yaz.

Dosya: game-server/src/game/scoring.spec.ts

Mock veri olustur: Farkli durumlarda Player ve GameRoom objeleri

Senaryolar:

1. Eli Bitiren Kazanan (Normal)
   - Kazanan: -101 puan
   - Kalan 3 oyuncu: Acmamissa 202, acmissa kalan tas toplami

2. Eli Hic Acamamis Oyuncu
   - Beklenen: 202 puan ceza (sabit)
   - openedSets ve openedPairs bos array olmali

3. Seri Acmis Ama Bitirememis
   - Beklenen: Elde kalan taslarin degerleri toplami
   - Ornek: Elde [3, 5, 8] -> 16 puan ceza

4. Cift Acmis Oyuncu (Bitiremedi)
   - Beklenen: Kalan el taslari x2
   - Ornek: Elde [3, 5] -> (3+5)*2 = 16 puan ceza

5. Elde Joker (Real Okey) Kalan Oyuncu
   - Beklenen: Normal ceza + 101 ekstra ceza
   - Ornek: Elde [3, JOKER] -> (3 + joker_degeri) + 101

6. Okey Atma Cezasi
   - Oyun sirasinda okey atan oyuncu: +101 ceza
   - okeyDiscarded flag kontrolu

7. Deste Bitmesi (Deck Empty)
   - Hicbir oyuncu eli bitirmedi
   - En dusuk cezali oyuncu kazanir
   - Esit puan: isDraw = true, winnerIndices = birden fazla

8. Co-op Mode
   - P0+P2 takim vs P1+P3 takim
   - Her takim: Iki oyuncunun skorlari toplanir
   - Dusuk toplam puana sahip takim kazanir

9. Multi-round Skor Birikimi
   - 3 roundlik oyun
   - Her round'da skorlar birikir (roundScores array)
   - Son round'da en dusuk toplam skor kazanir

10. Edge Case: Tum oyuncular ayni puana sahip
    - isDraw = true
    - winnerIndices = [0, 1, 2, 3]

11. Edge Case: Kazanan oyuncu 0 puan
    - -101 (bonus) + 101 (elde joker) = 0
```

### 7.3 WalletService Unit Testleri

```
WalletService (olusturulduktan sonra) icin unit testler yaz.

Dosya: game-server/src/game/services/wallet.service.spec.ts

Mock: UserRepository, TransactionRepository, DataSource (queryRunner)

Senaryolar:

1. debit - Basarili
   - Kullanici bakiyesi: 1000, debit: 100
   - Sonuc: bakiye 900, transaction log olusur
   - balance_before: 1000, balance_after: 900

2. debit - Yetersiz Bakiye
   - Kullanici bakiyesi: 50, debit: 100
   - Hata firlatilmali: "Yetersiz bakiye"
   - Bakiye degismemeli, transaction log OLUSTIRILMAMALI

3. debit - Tam Bakiye (Edge)
   - Kullanici bakiyesi: 100, debit: 100
   - Sonuc: bakiye 0 (negatif degil!)

4. credit - Basarili
   - Kullanici bakiyesi: 500, credit: 200
   - Sonuc: bakiye 700, transaction log olusur

5. rollback - Basarili
   - Orijinal debit transaction'i bul
   - Ters islem olustur (credit)
   - Bakiye restore edilmeli

6. rollback - Zaten Rollback Edilmis
   - Duplicate rollback hata donmeli

7. debitBulk - Tum Oyuncular Yeterli
   - 4 oyuncu, hepsi yeterli bakiye
   - Hepsi debit edilmeli (all-or-nothing)

8. debitBulk - Bir Oyuncu Yetersiz
   - 4 oyuncudan biri yetersiz bakiye
   - HICBIRI debit edilmemeli (rollback)

9. Concurrent Access (Race Condition Test)
   - Ayni anda 2 debit (Promise.all)
   - Pessimistic lock ile sadece biri basarili olmali
   - VEYA ikisi de basarili ama bakiye dogru olmali
```

### 7.4 Integration Test -- Full Game Flow

```
Tam bir oyun akisi icin integration test yaz.

Dosya: game-server/src/game/game.integration.spec.ts

Bu test GameService + GameGateway + DB'yi birlikte test eder.

Setup:
- @nestjs/testing TestingModule olustur
- In-memory SQLite veya test MySQL database
- 4 adet mock Socket client

Senaryo: 4 Oyunculu Tam Bir Round

1. Oda olustur ve 4 oyuncu katilsin
   - room_state event'i her oyuncuya gitmeli
   - Room 4 oyuncu icermeli

2. Oyunu baslat
   - game_started event'i her oyuncuya gitmeli
   - Her oyuncu kendi elini almali (21 veya 22 tas)
   - Diger oyuncularin elleri gorunmemeli

3. Ilk oyuncu tas ceksin
   - draw_success: Sadece ceken oyuncuya
   - player_drew: Herkese (tas ID'si olmadan)
   - Elde 1 tas artmali

4. Ilk oyuncu tas atsin
   - player_discarded: Herkese
   - Siradaki oyuncuya gecmeli (turnIndex + 1)

5. Birden fazla tur oyna (dongu)
   - Seri acma testi
   - Cift acma testi

6. Bir oyuncu eli bitirsin (finish_hand)
   - round_ended: Herkese
   - Skorlar dogru hesaplanmali
   - Kazanan -101, kaybedenler ceza

7. Chip degisimleri dogrula
   - Kazanan: betAmount * 3 kazanmali (veya pot hesabi)
   - Kaybedenler: betAmount kaybetmeli
   - Toplam chip degisimi = 0 (kapalı ekonomi)

DIKKAT:
- Her adimda state'in tutarli oldugunu dogrula
- Concurrent islemleri test et (2 oyuncu ayni anda islem yapmasin)
- Timeout senaryosunu da test et (bot devralma)
```

---

## 8. YENI OYUN EKLEME

```
Alvexa platformuna yeni bir oyun ekle: [OYUN_ADI]

Platform Kurallari:
- Her oyunun ayri NestJS module'u olmali
- Ortak WalletService kullanilmali (bahis/odul)
- Ortak authentication sistemi
- Ayri Phaser scene

Oyun Kurallari:
[KURALLARI ACIKLA]

Backend Yapi:
game-server/src/[oyun-adi]/
├── [oyun-adi].module.ts
├── [oyun-adi].gateway.ts
├── [oyun-adi].service.ts
├── [oyun-adi].logic.ts
├── [oyun-adi].constants.ts
├── [oyun-adi].types.ts
└── entity/
    └── [oyun-adi]-history.entity.ts

Frontend Yapi:
games-frontend/[oyun-adi]-client/
└── src/game/
    ├── scenes/[OyunAdi]Scene.ts
    ├── NetworkManager.ts
    ├── [oyun-adi]Logic.ts
    └── managers/
        ├── BoardRenderer.ts
        └── ...

Implement Sirasi:
1. Oyun kurallarini logic dosyasina yaz (saf fonksiyonlar)
2. Unit testler yaz
3. Service (state management) yaz
4. Gateway (WebSocket events) yaz
5. Frontend scene olustur
6. Entegrasyon testi
```

---

## 9. PROVIDER PLATFORM

### 9.1 Seamless Wallet API

```
Operator entegrasyonu icin Seamless Wallet API endpoint'lerini implement et.

Operatorun cagirdigi endpoint'ler (biz host ediyoruz):

1. GET /wallet/balance
   Query: { playerId, operatorId, currency }
   Response: { balance, currency }

2. POST /wallet/debit
   Body: { playerId, operatorId, amount, currency, txnId, gameId, roundId }
   Response: { success, balance, txnId }
   Headers: X-Operator-Key (required)

3. POST /wallet/credit
   Body: { playerId, operatorId, amount, currency, txnId, gameId, roundId, winAmount }
   Response: { success, balance, txnId }
   Headers: X-Operator-Key (required)

4. POST /wallet/rollback
   Body: { originalTxnId, operatorId }
   Response: { success, balance }
   Headers: X-Operator-Key (required)

Yeni Dosyalar:
- game-server/src/wallet-api/wallet-api.module.ts
- game-server/src/wallet-api/wallet-api.controller.ts
- game-server/src/wallet-api/wallet-api.service.ts
- game-server/src/wallet-api/dto/*.dto.ts
- game-server/src/wallet-api/guards/operator-key.guard.ts

Guvenlik:
- Her request'te X-Operator-Key header'i dogrula
- operators tablosundan api_key_hash ile eslestir (bcrypt)
- Idempotency: txnId unique constraint (duplicate request -> orijinal response don)
- Timeout: 5 saniye icinde cevap vermeli
- Rate limit: Operator basina 100 req/s
- Tum islemler DB transaction icinde

Operator tablosu (yeni migration):
  id INT PK AUTO
  name VARCHAR(191)
  api_key_hash VARCHAR(255)  -- bcrypt hash
  wallet_endpoint VARCHAR(500)
  callback_url VARCHAR(500)
  status ENUM('active', 'suspended', 'inactive')
  rate_limit INT DEFAULT 100
  createdAt TIMESTAMP
  updatedAt TIMESTAMP
```

### 9.2 Launch URL Sistemi

```
Operatorun oyuncuyu oyuna yonlendirecegi Launch URL sistemini implement et.

Flow:
1. Operator backend -> POST /session/create (API key ile)
2. Biz -> session token olustur, launchUrl don
3. Operator -> oyuncuyu launchUrl'e yonlendir
4. Biz -> token dogrula, oyuncuyu authenticate et, oyunu baslat

Yeni Dosyalar:
- game-server/src/session/session.module.ts
- game-server/src/session/session.controller.ts
- game-server/src/session/session.service.ts
- game-server/src/session/entity/session-token.entity.ts

Endpoint 1: POST /session/create
  Auth: X-Operator-Key header
  Body: { playerId, operatorId, currency, balance?, playerName?, lobbyUrl?, gameId? }
  Response: { launchToken, launchUrl, expiresAt }

  launchUrl formati: https://games.alvexa.com/launch?token=XXX&game=okey101

Endpoint 2: GET /launch
  Query: token, game
  Islem:
  - Token'i dogrula (expired mi? kullanilmis mi?)
  - Oyuncuyu olustur/bul (operatorId + playerId kombinasyonu)
  - HTML response: Phaser game client'i yukle, token/session bilgisini embed et
  - Token'i "kullanildi" olarak isaretle (tek kullanim)

Session Token Entity:
  token VARCHAR(191) PK (UUID v4)
  playerId VARCHAR(191)
  operatorId INT FK
  currency VARCHAR(10)
  playerName VARCHAR(191)
  lobbyUrl VARCHAR(500)   -- Oyuncu oyundan cikarsa nereye donecek
  gameId VARCHAR(50)
  usedAt DATETIME NULL
  expiresAt DATETIME
  createdAt TIMESTAMP

  Gecerlilik: 5 dakika, tek kullanim
```

---

## 10. ADMIN PANEL

### 10.1 Oyuncu Yonetimi

```
Admin panel'e gercek oyuncu yonetimi ekle.

Gereksinimler:
1. Oyuncu listesi: Arama, filtreleme (durum, bakiye araligi), pagination
2. Oyuncu detay: Bilgiler, bakiye, istatistikler, son oyunlar
3. Chip islemleri: Ekle/cikar (admin log'u ile)
4. Ban/unban: Sebep girisi ile
5. Not ekleme: Admin notlari oyuncuya

Backend Endpoint'ler:
GET  /admin/players?search=&page=&limit=&status=
GET  /admin/players/:id
GET  /admin/players/:id/games?page=&limit=
POST /admin/players/:id/chips  { amount, reason }
POST /admin/players/:id/ban    { reason }
POST /admin/players/:id/unban
POST /admin/players/:id/notes  { note }

Auth: Admin JWT token gerekli (role: admin)

Yeni Dosyalar:
- game-server/src/admin/admin.module.ts
- game-server/src/admin/admin.controller.ts
- game-server/src/admin/admin.service.ts
- game-server/src/admin/guards/admin.guard.ts
- game-server/src/admin/dto/*.dto.ts

Admin islem loglari (admin_actions tablosu):
  id UUID PK
  adminId INT FK -> users.id
  action ENUM('ADD_CHIPS', 'REMOVE_CHIPS', 'BAN', 'UNBAN', 'ADD_NOTE')
  targetUserId INT FK -> users.id
  amount INT (chip islemleri icin)
  reason TEXT
  metadata JSON (ekstra bilgi)
  createdAt TIMESTAMP

Frontend (alvexa-company):
- Gercek API entegrasyonu (mock data -> gercek API)
- AdminPanel.jsx'te fetch/axios cagrilari
- Tablo: react-table veya benzeri (pagination, sort, filter)
```

### 10.2 Oda Yonetimi

```
Admin panel'e aktif oda yonetimi ekle.

Ozellikler:
1. Aktif oda listesi: ID, oyuncu sayisi, bahis miktari, round, durum
2. Oda detay: Oyuncular, skor tablosu, mevcut tur
3. Odayi kapat: Tum oyunculara bildirim gonder, chip'leri iade et
4. Canli izleme: Gercel zamanli oda durumu (WebSocket)

Endpoint'ler:
GET  /admin/rooms?status=active&page=&limit=
GET  /admin/rooms/:id
POST /admin/rooms/:id/close  { reason }

WebSocket (admin icin):
- admin_subscribe_room { roomId } -> Gercek zamanli oda guncelemeleri
- admin_room_update { roomId, state } -> Her state degisikliginde

DIKKAT:
- Admin odayi kapattıginda oyuncularin chip'leri iade edilmeli
- Kapatma sebebi loglanmali
- Aktif oyuncular "Oda admin tarafindan kapatildi" mesaji gormeli
```

---

## 11. HIZLI REFERANS -- ONEMLI DOSYALAR

```
Backend:
game-server/src/game/game.service.ts     # Ana oyun servisi (1679 satir, REFACTOR GEREKLI)
game-server/src/game/game.gateway.ts     # WebSocket event handler (581 satir)
game-server/src/game/game.logic.ts       # Saf oyun kurallari (472 satir)
game-server/src/app.module.ts            # DB config (hardcoded credentials!)
game-server/src/game/entity/user.entity.ts
game-server/src/game/entity/room.entity.ts
game-server/src/game/entity/transaction.entity.ts
game-server/src/game/entity/game-history.entity.ts

Frontend:
games-frontend/okey-client/src/game/scenes/Okey101Scene.ts  # 4853 satir! REFACTOR SART
games-frontend/okey-client/src/game/NetworkManager.ts       # Socket.IO client (duplicate bug)
games-frontend/okey-client/src/game/okeyLogic.ts            # Client-side yardimcilar
games-frontend/okey-client/src/game/scenes/LobbyScene.ts
games-frontend/okey-client/src/game/ui/GameResultOverlay.ts
games-frontend/okey-client/src/game/ui/ExitConfirmationModal.ts
games-frontend/okey-client/src/game/ui/LobbyUI.ts

Admin:
alvexa-company/src/components/AdminPanel.jsx  # Mock, gercek API yok

Dokumanlar:
CLAUDE.md   # Bu projenin teknik referans belgesi
PROMPTS.md  # Bu dosya (prompt sablonlari)
```

---

## 12. DEBUGGING SABLONU

```
[ORTAM] ortaminda bir sorun yasiyorum.

Ortam: [development/staging/production]
Isletim Sistemi: [Win11/Ubuntu/macOS]
Node.js Surumu: [node -v]
Hata Mesaji:
[HATA METNINI AYNEN YAPISTIR]

Stack Trace:
[STACK TRACE VARSA]

Durum:
- Bu hata ne zamandan beri var: [ZAMAN/COMMIT]
- Hangi adimda olusuyor: [ADIMLAR]
- Ne denedim: [DENEMELER]

Cevrede calisan servisler: game-server (port 3000), MySQL (3306), okey-client (5173)
```

### 12.1 WebSocket Baglanti Sorunu

```
Socket.IO baglantisi kurulamiyor veya kopuyor.

Belirtiler:
- [BELIRTILERI ACIKLA]

Kontrol Listesi:
1. game-server calisiyor mu? (npm run start:dev)
2. Port 3000 acik mi? (netstat -an | grep 3000)
3. CORS ayarlari dogru mu? (game.gateway.ts origin)
4. Browser console'da ne gorunuyor?
5. Server console'da "Client connected" gorunuyor mu?
6. Firewall/proxy engeli var mi?

Server loglarindan ilgili kismi yapistir:
[LOG]

Client console'dan ilgili kismi yapistir:
[LOG]
```

### 12.2 Oyun State Tutarsizligi

```
Oyun state'inde tutarsizlik var.

Durum:
- Beklenen state: [NE OLMALI]
- Gercek state: [NE OLUYOR]
- Hangi event sonrasi olustu: [EVENT]
- Kac oyuncu var: [SAYI]
- Bot var mi: [EVET/HAYIR]

Server'daki room state'ini debug etmek icin:
1. game.service.ts'te ilgili metodun basina console.log ekle
2. room.players, room.turnIndex, room.deck.length, room.isGameStarted logla
3. Event oncesi ve sonrasi state'i karsilastir

DIKKAT: fullStateDebug KULLANMA -- guvenlik acigi.
Sadece server-side console.log ile debug et.
```

---

## 13. BOT AI IYILESTIRME

```
Bot AI'yi iyilestir (mevcut: basit greedy).

Mevcut Durum:
- findBestSets(): Greedy seri arama
- findBestPairs(): Greedy cift arama
- Atilacak tas: En dusuk degerli, sete dahil olmayan tas

Iyilestirme Hedefleri:

1. Seviye 1 -- Temel Heuristic (ONCELIKLI):
   - Rakibin attigi taslara bakarak neye ihtiyaci olabilecegini tahmin et
   - Rakibin ihtiyaci olabilecek taslari atma (block)
   - Joker'i elinde tutmayi tercih et (acma icin degerli)
   - Pick discard'i kullanmayi ogret (soldakinin attigini alip acma)

2. Seviye 2 -- Orta Heuristic:
   - El degerlemesi: Elde kac set/pair potansiyeli var? (scoring heuristic)
   - Risk degerlendirmesi: Ne kadar uzaktayim acmaya?
   - Defansif oyun: Eli bitmek uzere olan oyuncuya karsi hizli atma

3. Seviye 3 -- Monte Carlo (ileri faz):
   - Rastgele simülasyonlar ile en iyi hamleyi bul
   - N simulasyon yap, en cok kazandiran hamleyi sec
   - Performans sorunu: Simulasyon sayisi sinirli olmali (< 100ms)

Implementasyon (Seviye 1):
Dosya: game-server/src/game/services/BotEngine.ts

selectDiscardTile(player, room):
  1. Sete dahil olan taslari eleme (atma)
  2. Kalan taslardan:
     a. Rakiplerin discard pile'ina bak -- onlarin attigi deger/renk'e yakin taslari tut (onlar aramiyordur)
     b. Izole taslar (ne run'a ne group'a yakin) -> oncelikli at
     c. Esit derecede izole ise en dusuk degerli olani at
  3. Joker'i EN SON at (en degerli tas)

DIKKAT:
- Bot suresi TURN_DURATION icinde kalmali (timeout'a neden olmasin)
- Karmasik hesaplamalar async olmamali (blocking OK, cunku kisa)
- Bot davranisinin "insan gibi" olmasi onemli -- cok hizli oynamamali (delay ekle)
```
