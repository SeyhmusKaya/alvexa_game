# Alvexa — Proje Vizyonu / Project Vision

> Bu dosya projenin hedefini ve modüllerini özetler. Geliştirme aşamasında AI asistanı (Claude Code) için bağlam dosyası olarak kullanılır.

## Hedef
Ezugi, pragmatic play gibi bir game provider platformu: Birden fazla oyunu (Okey, ileride Pişti, Batak, Tavla…) çalıştıran,
arka tarafta tek bir cüzdan / balance sistemi olan, dış operatörlere API ile bağlanan yapı.

Ana modüller:

Game Client (bizim Phaser Okey 101, ileride diğer oyun UIs)

Game Server (oyun round’ı, botlar, RNG, skor) ve Provider Core (wallet, session, oyun listesi)

Operator API (Pragmatic’in “Seamless Wallet” mantığı)

Backoffice (operator & provider yönetimi, raporlar)

Infra & monitoring (log, metrics, scaling)

1. Single Game MVP (Sadece Okey 101)

Amaç: “Bu sistem çalışıyor” diyebileceğin ilk uçtan uca akış.

Odaya ait state: oyuncular, eldeki taşlar, deste, atılan taşlar, sıra kimde.

Oyun motoru: Normal 101 okey oyunu okey-client

2. Provider Core (Wallet & Session)

Amaç: Okey sunucusunu “standalone oyun”dan çıkarıp provider platformuna bağlamak.

2.1. User & wallet microservice

Basit REST service:

users (id, name, currency, balance)

İşlemler:

POST /wallet/debit (bet çek)

POST /wallet/credit (kazanılan para ekle)

POST /wallet/rollback (bet iade)

Transaction kayıt tablosu:

user_id, game_round_id, type(bet/win/refund), amount, balance_before, balance_after.

2.2. Game round – wallet entegrasyonu

2.3. Session & token

Client oyuna girerken:

?token=XYZ ile gelir.

Provider core token → user_id, operator_id, currency, lang çözer.

3. Operator API (Pragmatic / Ezugi tarzı entegrasyon)

Amaç: Başka siteler senin oyunlarını kendi kasalarından oynatabilsin.

3.1. Seamless Wallet API

Dış operatörler için:

POST /api/v1/wallet/debit

POST /api/v1/wallet/credit

GET /api/v1/player/balance

Provider core bu istekleri operator tarafına proxy eder:

Her operator için:

base_url, api_key, secret, callback endpoint ayarları.

Böylece:

Biz oyun state & round yönetiyoruz,

Para hareketini operator cüzdanında yürütüyoruz.

3.2. Launch URL / Session

Operator sana şu formatta istek atar:

GET /launch?token=abc&operator_id=op1&game=OKEY101

Sen:

Token’ı doğrular,

Kullanıcı language/currency’yi set eder,

Client’a bir “session token” verip oyunu açarsın.

4. Backoffice (Provider Paneli)

Amaç: Pragmatic’in backoffice’i gibi her şeyi buradan göreceksin.

4.1. Operator yönetimi

Operator listesi:

name, base_url, callback_urls, api_key, status

Oyun izinleri:

Hangi operator hangi oyunu açabilir,

Min/max bet limitleri.

4.2. Raporlar

Ana ekran:

Günlük / saatlik round sayısı, GGR, bet, win grafikleri.

Drilldown:

Game → Operator → Player → Round kırılımında liste:

Masa id, round id, bet, win, net, tarih.

4.3. Risk & fraud tools (ilerisi için)

Şimdilik sadece:

Çok kazanan kullanıcılar,

Anormal kazanç patternleri listesi.

5. Infra / DevOps

Amaç: “Provider gibi” çalışacak kadar sağlam olmak.

Servis ayrımı:

auth-service

provider-core

okey-game-server

backoffice-api

Docker + K8s (veya min: Docker Compose)

Log & monitoring:

Her round için log kaydı (JSON)

Prometheus + Grafana ile:

Aktif masa, RPS, error rate dashboard’ları.



BURADAN SONRASINI ÇOK İLERDE YAPACAĞIZ BEN SÖYLEYENE KADAR BURAYA HİÇ GİRME 

6. Yeni Oyunlar Eklemek (Platform mantığı)

Okey 101 çalışmaya başladıktan sonra:

Oyunları tek tek ekle:

game_code: OKEY101, PISTI, TAVLA…

Her oyun için:

Ayrı game server (veya aynı server içinde modül).

Ortak interface:

startRound(user, bet)

applyAction(...)

endRound(...)

Client tarafında:

Aynı UI shell + iframe / React container içinde
her oyunun kendi canvas/Phaser sahnesi.

7. Sertifikasyon & RNG (ileriki seviye)

Bu kısım gerçekten Pragmatic/Ezugi seviyesine çıkmak için.

RNG servisi:

Seed üretimi,

Provaable randomness opsiyonu (ileride).

Test labs + sertifika (GLI vs) uyumlu log formatı:

Her round için detay log.

Özet mini roadmap

Sana “adım adım” checklist gibi yazayım kanka:

Okey 101 game server (botlu, WebSocket’li, round/sıra/dağıtım full logic).

Mevcut Phaser client’ı server’a bağla (artık offline değil, gerçek masa).

Provider core: user + wallet microservice + round kayıt.

Okey game server ↔️ wallet entegrasyonu (bet/settle).

Operator API: seamless wallet, launch URL.

Backoffice: operator, oyun, rapor ekranları.

Infra: log, metrics, Docker.

oyun (ör: Pişti) → aynı platforma entegre.