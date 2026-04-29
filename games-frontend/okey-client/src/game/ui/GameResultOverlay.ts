import "../../styles/game-result.css";

export interface ScoreData {
    name: string;
    score: number;
    roundScores: number[];
}

export interface ResultData {
    scoresTable: (ScoreData | null)[];
    winnerIndex: number; // -1 if draw
    winnerIndices?: number[]; // indices of all winners
    isDraw?: boolean;
    reason: string;
    gameOver: boolean;
    currentRound: number;
    totalRounds: number;
    userBalance: number;    // Passed from Scene
    minBet: number;         // Passed from Scene
    isCoop?: boolean;       // New: Co-op mode flag
    myPlayerIndex?: number; // New: To identify "Biz" vs "Rakipler"
    entryFee?: number;      // Entry fee paid at start
    prizeWon?: number;      // Prize won (if any)
}

export class GameResultOverlay {
    private container: HTMLDivElement;
    private isVisible = false;
    private countdownInterval: any;
    private onContinue: () => void;
    private onLeave: () => void;

    constructor(onContinue: () => void, onLeave: () => void) {
        this.onContinue = onContinue;
        this.onLeave = onLeave;
        this.container = document.createElement("div");
        this.container.id = "game-result-overlay";
        document.body.appendChild(this.container);
    }

    public show(data: ResultData) {
        if (this.isVisible) return;
        this.isVisible = true;

        const isGameOver = data.gameOver;
        let title = isGameOver ? "OYUN BİTTİ" : "EL BİTTİ";
        
        let subTitle = "";
        
        if (data.isDraw) {
            title = "BERABERE";
            subTitle = "Puanlar Eşit - İade Yapıldı";
        } else if (data.reason === 'deck_empty') {
            subTitle = "Deste Bitti - Kimse Açamadı";
        } else if (data.winnerIndex !== -1) {
            const winner = data.scoresTable[data.winnerIndex];
            subTitle = winner ? `${winner.name} Kazandı!` : "Kazanan Var";
        } else if (data.winnerIndices && data.winnerIndices.length > 0) {
             const names = data.winnerIndices.map(idx => data.scoresTable[idx]?.name).filter(n => n).join(" & ");
             subTitle = `${names} Kazandı!`;
        }

        // Generate Table HTML
        
        // Generate Table HTML
        let tableHtml = "";

        if (data.isCoop && data.myPlayerIndex !== undefined) {
             // --- CO-OP LAYOUT (2 Teams) ---
             const myIdx = data.myPlayerIndex;
             // Partners: 0&2, 1&3
             // Find my partner
             const partnerIdx = (myIdx + 2) % 4;
             
             // My Team Indices
             const myTeamIndices = [myIdx, partnerIdx];
             // Opponent Team Indices
             const opp1Idx = (myIdx + 1) % 4;
             const opp2Idx = (myIdx + 3) % 4;
             const oppTeamIndices = [opp1Idx, opp2Idx];

             // Calculate Team Scores (Take first player's score since they are synced)
             // Safety: Check if player exists
             const myP1 = data.scoresTable[myIdx];
             const myTeamScore = myP1 ? myP1.score : 0; // Partners have same score

             const oppP1 = data.scoresTable[opp1Idx];
             const oppTeamScore = oppP1 ? oppP1.score : 0;

             // Helper to list names
             const getNames = (indices: number[]) => {
                 return indices.map(i => {
                     const p = data.scoresTable[i];
                     return p ? p.name : "";
                 }).filter(n => n).join(" & ");
             };

             const myTeamNames = getNames(myTeamIndices);
             const oppTeamNames = getNames(oppTeamIndices);

             // Winner Check
             // If winnerIndex is in myTeamIndices -> My Team Won
             // If winnerIndex is in oppTeamIndices -> Opp Team Won
             const myTeamWon = myTeamIndices.includes(data.winnerIndex);
             const oppTeamWon = oppTeamIndices.includes(data.winnerIndex);

             // Classes
             const myCardClass = myTeamWon ? "team-card winner" : "team-card";
             const oppCardClass = oppTeamWon ? "team-card winner" : "team-card";

             tableHtml = `
                 <div class="coop-result-container">
                     <div class="${myCardClass} my-team">
                         <div class="team-header">BİZ</div>
                         <div class="team-names">${myTeamNames}</div>
                         <div class="team-score-label">Toplam Puan</div>
                         <div class="team-score-value">${myTeamScore}</div>
                     </div>
                     <div class="vs-divider">VS</div>
                     <div class="${oppCardClass} opp-team">
                         <div class="team-header">RAKİPLER</div>
                         <div class="team-names">${oppTeamNames}</div>
                         <div class="team-score-label">Toplam Puan</div>
                         <div class="team-score-value">${oppTeamScore}</div>
                     </div>
                 </div>
             `;

        } else {
            // --- STANDARD LAYOUT ---
            // We need columns for each round played so far + Total.
            // Assuming roundScores length indicates rounds. 
            // We find max length of roundScores across players to determine columns.
            let playedRounds = 0;
            data.scoresTable.forEach(p => {
                const scores = p ? (p.roundScores || []) : [];
                if (scores.length > playedRounds) playedRounds = scores.length;
            });

            let thead = `<tr><th>Oyuncu</th>`;
            
            // Only show numeric round columns if more than 1 round
            if (data.totalRounds > 1) {
                for (let i = 1; i <= playedRounds; i++) {
                    thead += `<th>${i}. El</th>`;
                }
            }
            thead += `<th class="total-col">Toplam</th></tr>`;

            let tbody = "";
            data.scoresTable.forEach((p, idx) => {
                if (!p) return;
                const isWinner = idx === data.winnerIndex;
                const rowClass = isWinner ? "winner-row" : "";
                
                let rowHtml = `<tr class="${rowClass}">`;
                rowHtml += `<td>${p.name}</td>`;
                
                // Round Scores
                const scores = p.roundScores || [];
                
                // Only show numeric round columns if more than 1 round
                if (data.totalRounds > 1) {
                    for (let i = 0; i < playedRounds; i++) {
                        const score = scores[i] !== undefined ? scores[i] : "-";
                        // Color formatting for score diff
                        let style = "";
                        if (typeof score === 'number' && score < 0) {
                            style = 'style="color: #4ade80"'; 
                        }
                        rowHtml += `<td ${style}>${score}</td>`;
                    }
                }

                rowHtml += `<td class="total-score">${p.score}</td></tr>`;
                tbody += rowHtml;
            });

            tableHtml = `
                <div class="score-table-container">
                    <table class="score-table">
                        <thead>${thead}</thead>
                        <tbody>${tbody}</tbody>
                    </table>
                </div>
            `;
        }

        // Calculate Profit/Loss if game is over
        let profitLossHtml = "";
        if (isGameOver && data.entryFee !== undefined) {
            const entryFee = data.entryFee || 0;
            const prizeWon = data.prizeWon || 0;
            const netResult = prizeWon - entryFee;

            const isProfit = netResult > 0;
            const isBreakEven = netResult === 0;
            const kind = isProfit ? 'profit' : (isBreakEven ? 'even' : 'loss');
            const iconGlyph = isProfit ? '▲' : (isBreakEven ? '—' : '▼');
            const label = isProfit ? 'Kazanç' : (isBreakEven ? 'Eşit' : 'Kayıp');
            const displayValue = isBreakEven ? '0' : (isProfit ? `+${netResult}` : `${netResult}`);

            profitLossHtml = `
                <div class="profit-loss-card pl-${kind}">
                    <div class="pl-head">
                        <span class="pl-icon">${iconGlyph}</span>
                        <span class="pl-label">${label}</span>
                    </div>
                    <div class="pl-amount">${displayValue} <span class="pl-currency">₺</span></div>
                    <div class="pl-breakdown">
                        <div class="pl-item">
                            <div class="pl-item-label">Giriş Ücreti</div>
                            <div class="pl-item-value pl-neg">-${entryFee} ₺</div>
                        </div>
                        <div class="pl-divider"></div>
                        <div class="pl-item">
                            <div class="pl-item-label">Ödül</div>
                            <div class="pl-item-value ${prizeWon > 0 ? 'pl-pos' : ''}">${prizeWon > 0 ? '+' : ''}${prizeWon} ₺</div>
                        </div>
                    </div>
                </div>
            `;
        }

        // Buttons Logic
        const canContinue = data.userBalance >= data.minBet;

        let footerHtml = '';
        if (isGameOver) {
            let warningHtml = '';
            if (!canContinue) {
                warningHtml = `<div class="result-warn">Bu masa için yeterli bakiyeniz kalmamıştır.</div>`;
            }
            const continueBtn = canContinue
              ? `<button id="btn-continue" class="btn-result btn-primary">Yeni Oyun</button>`
              : '';
            footerHtml = `
                ${warningHtml}
                <div class="action-buttons">
                    <button id="btn-lobby" class="btn-result btn-lobby">Lobiye Dön</button>
                    ${continueBtn}
                </div>
            `;
        } else {
            footerHtml = `<div class="result-waiting">Bir sonraki el yakında başlayacak…</div>`;
        }

        // Hero icon glyph: trophy for win, X for loss, = for draw
        let heroGlyph = '🏆';
        let heroKind = 'win';
        if (data.isDraw) {
            heroGlyph = '🤝';
            heroKind = 'draw';
        } else if (data.myPlayerIndex !== undefined && data.winnerIndex !== -1 && data.winnerIndex !== data.myPlayerIndex && !(data.winnerIndices || []).includes(data.myPlayerIndex)) {
            heroGlyph = '💔';
            heroKind = 'loss';
        }
        // Co-op check
        if (data.isCoop && data.myPlayerIndex !== undefined) {
            const partnerIdx = (data.myPlayerIndex + 2) % 4;
            const myTeamIdx = [data.myPlayerIndex, partnerIdx];
            const myTeamWon = myTeamIdx.includes(data.winnerIndex);
            heroGlyph = myTeamWon ? '🏆' : '💔';
            heroKind = myTeamWon ? 'win' : 'loss';
        }

        this.container.innerHTML = `
            <div class="result-card result-${heroKind}">
                <div class="result-hero">
                    <div class="result-hero-icon">${heroGlyph}</div>
                    <div class="result-hero-text">
                        <div class="result-title">${title}</div>
                        <div class="result-subtitle">${subTitle}</div>
                    </div>
                </div>
                <div class="result-body">
                    ${tableHtml}
                    ${profitLossHtml}
                </div>
                <div class="result-footer">
                    ${footerHtml}
                    <div class="countdown-text" id="result-countdown"></div>
                </div>
            </div>
        `;
        
        // Add Class for Animation
        requestAnimationFrame(() => {
            this.container.classList.add("visible");
        });

        // Kazanma durumunda konfeti
        if (heroKind === 'win') {
            this.spawnConfetti();
        }

        // Event Listeners
        document.getElementById("btn-lobby")?.addEventListener("click", () => this.leave());
        document.getElementById("btn-continue")?.addEventListener("click", () => {
            // User requested: "Simply close the modal and allow the player to wait for the auto-restart"
            // We just hide it. The restart logic is handled by 'restart_timer_start' event/timer.
            this.hide();
        });

        // Countdown - 10s if game over, 5s if next round
        let timeLeft = isGameOver ? 10 : 5;
        const countTxt = document.getElementById("result-countdown");
        if (this.countdownInterval) clearInterval(this.countdownInterval);
        
        let actionText = "";
        if (isGameOver) {
            actionText = "Lobiye dönmek için son";
        } else {
            actionText = canContinue ? "Yeni el başlıyor" : "Lobiye dönülüyor";
        }

        if (countTxt) countTxt.innerText = `${actionText}: ${timeLeft}`;

        this.countdownInterval = setInterval(() => {
            timeLeft--;
            if (countTxt) countTxt.innerText = `${actionText}: ${timeLeft}`;
            if (timeLeft <= 0) {
                // If game is over, always go to lobby regardless of balance
                if (isGameOver) {
                    this.leave();
                } else {
                    // Round ended, not game over
                    if (canContinue) {
                        this.continue();
                    } else {
                        this.leave();
                    }
                }
            }
        }, 1000);
    }

    public startRestartSequence(seconds: number, onComplete: () => void) {
        if (this.countdownInterval) clearInterval(this.countdownInterval);
        
        // Disable buttons
        const btnLobby = document.getElementById("btn-lobby") as HTMLButtonElement;
        const btnContinue = document.getElementById("btn-continue") as HTMLButtonElement;
        if (btnLobby) btnLobby.disabled = true;
        if (btnContinue) {
             btnContinue.disabled = true;
             btnContinue.innerText = "Başlatılıyor...";
             btnContinue.classList.add("btn-loading");
        }

        let timeLeft = seconds;
        const countTxt = document.getElementById("result-countdown");
        const updateText = () => {
            if (countTxt) countTxt.innerText = `Yeni oyun başlıyor: ${timeLeft}`;
        };
        
        updateText();
        
        this.countdownInterval = setInterval(() => {
            timeLeft--;
            updateText();
            
            if (timeLeft <= 0) {
                clearInterval(this.countdownInterval);
                this.hide();
                onComplete();
            }
        }, 1000);
    }

    private continue() {
        // Don't hide immediately, let the callback decide (for restart sequence)
        // Check if we are in game over state? 
        // Logic: Scene callback will call startRestartSequence if needed.
        this.onContinue();
    }

    private leave() {
        this.hide();
        this.onLeave();
    }

    /**
     * Kazanma confetti — DOM tabanli, 100 parcacik rastgele yonlerde dusuyor.
     * CSS animasyonlari ile perf uyumlu.
     */
    private spawnConfetti() {
        const colors = ['#fbbf24', '#f59e0b', '#10b981', '#60a5fa', '#c084fc', '#f87171'];
        const confettiRoot = document.createElement('div');
        confettiRoot.className = 'confetti-root';
        confettiRoot.style.cssText = `
            position: fixed; inset: 0; pointer-events: none; overflow: hidden;
            z-index: 10001;
        `;
        document.body.appendChild(confettiRoot);

        const pieceCount = 90;
        for (let i = 0; i < pieceCount; i++) {
            const piece = document.createElement('div');
            const color = colors[Math.floor(Math.random() * colors.length)];
            const left = Math.random() * 100;
            const delay = Math.random() * 600;
            const duration = 2400 + Math.random() * 1800;
            const rotate = Math.random() * 360;
            const rotateEnd = rotate + 360 + Math.random() * 720;
            const size = 6 + Math.random() * 8;
            const horizontalDrift = (Math.random() - 0.5) * 200;

            piece.style.cssText = `
                position: absolute;
                top: -20px;
                left: ${left}%;
                width: ${size}px;
                height: ${size * 1.6}px;
                background: ${color};
                border-radius: 2px;
                box-shadow: 0 0 6px ${color}88;
                opacity: 0;
                transform: rotate(${rotate}deg);
                animation: confetti-fall ${duration}ms ${delay}ms cubic-bezier(0.2, 0.6, 0.4, 1) forwards;
                --drift: ${horizontalDrift}px;
                --rotate-end: ${rotateEnd}deg;
            `;
            confettiRoot.appendChild(piece);
        }

        // Stil kurallari bir kez enjekte et
        if (!document.getElementById('confetti-style')) {
            const style = document.createElement('style');
            style.id = 'confetti-style';
            style.textContent = `
                @keyframes confetti-fall {
                    0%   { opacity: 0; transform: translateY(0) translateX(0) rotate(0); }
                    10%  { opacity: 1; }
                    100% { opacity: 0; transform: translateY(110vh) translateX(var(--drift, 0)) rotate(var(--rotate-end, 720deg)); }
                }
            `;
            document.head.appendChild(style);
        }

        // 6sn sonra temizle
        setTimeout(() => confettiRoot.remove(), 6000);
    }

    public hide() {
        if (!this.isVisible) return;
        this.isVisible = false;
        this.container.classList.remove("visible");
        if (this.countdownInterval) clearInterval(this.countdownInterval);
        
        // Wait for transition then clear
        setTimeout(() => {
            this.container.innerHTML = "";
        }, 500);
    }
}
