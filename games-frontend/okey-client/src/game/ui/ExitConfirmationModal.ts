
export class ExitConfirmationModal {
    private container: HTMLDivElement;

    private onConfirm: () => void;
    private onCancel: () => void;

    constructor(onConfirm: () => void, onCancel?: () => void) {
        this.onConfirm = onConfirm;
        this.onCancel = onCancel || (() => {});
        this.container = document.createElement("div");
        this.container.id = "exit-confirm-modal";
        
        // Base styles for the overlay
        this.container.style.position = "absolute";
        this.container.style.top = "0";
        this.container.style.left = "0";
        this.container.style.width = "100%";
        this.container.style.height = "100%";
        this.container.style.backgroundColor = "rgba(0, 0, 0, 0.8)";
        this.container.style.backdropFilter = "blur(4px)";
        this.container.style.display = "flex";
        this.container.style.alignItems = "center";
        this.container.style.justifyContent = "center";
        this.container.style.zIndex = "10000"; // Very high z-index
        this.container.style.opacity = "0";
        this.container.style.transition = "opacity 0.3s ease";
        this.container.style.pointerEvents = "none"; // Pass through when hidden

        document.body.appendChild(this.container);
        this.render();
    }

    private render() {
        this.container.innerHTML = `
            <div style="
                background: linear-gradient(135deg, #1e293b, #0f172a);
                border: 2px solid rgba(255, 255, 255, 0.1);
                border-radius: 20px;
                padding: 30px;
                box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);
                width: 400px;
                text-align: center;
                transform: scale(0.9);
                transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
                font-family: 'Segoe UI', system-ui, sans-serif;
            " class="exit-modal-card">
                
                <div style="
                    background: rgba(239, 68, 68, 0.1);
                    width: 60px;
                    height: 60px;
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    margin: 0 auto 20px auto;
                ">
                    <span style="font-size: 32px; color: #ef4444;">⚠️</span>
                </div>

                <h2 style="
                    color: #f8fafc;
                    font-size: 24px;
                    font-weight: 700;
                    margin: 0 0 10px 0;
                ">Oyundan Çıkış</h2>

                <p style="
                    color: #94a3b8;
                    font-size: 16px;
                    line-height: 1.5;
                    margin: 0 0 25px 0;
                ">
                    Oyundan çıkmak istediğinize emin misiniz? <br>
                    <span style="color: #ef4444; font-weight: 600;">Masayı terk ederseniz oyunu kaybedersiniz.</span>
                </p>

                <div style="display: flex; gap: 15px; justify-content: center;">
                    <button id="btn-exit-cancel" style="
                        background: transparent;
                        border: 1px solid #475569;
                        color: #cbd5e1;
                        padding: 12px 24px;
                        border-radius: 12px;
                        font-weight: 600;
                        cursor: pointer;
                        transition: all 0.2s;
                        flex: 1;
                    ">İptal</button>
                    
                    <button id="btn-exit-confirm" style="
                        background: #ef4444;
                        border: none;
                        color: white;
                        padding: 12px 24px;
                        border-radius: 12px;
                        font-weight: 600;
                        cursor: pointer;
                        transition: all 0.2s;
                        box-shadow: 0 4px 12px rgba(239, 68, 68, 0.3);
                        flex: 1;
                    ">Çıkış Yap</button>
                </div>
            </div>
            
            <style>
                #btn-exit-cancel:hover { background: rgba(255,255,255,0.05); border-color: #94a3b8; color: #fff; }
                #btn-exit-confirm:hover { background: #dc2626; transform: translateY(-2px); box-shadow: 0 6px 15px rgba(239, 68, 68, 0.4); }
                #btn-exit-confirm:active { transform: translateY(0); }
            </style>
        `;

        this.container.querySelector("#btn-exit-cancel")?.addEventListener("click", () => this.hide());
        this.container.querySelector("#btn-exit-confirm")?.addEventListener("click", () => {
            this.hide();
            this.onConfirm();
        });
    }

    public show() {

        this.container.style.opacity = "1";
        this.container.style.pointerEvents = "all";
        const card = this.container.querySelector(".exit-modal-card") as HTMLElement;
        if (card) card.style.transform = "scale(1)";
    }

    public hide() {

        this.container.style.opacity = "0";
        this.container.style.pointerEvents = "none";
        const card = this.container.querySelector(".exit-modal-card") as HTMLElement;
        if (card) card.style.transform = "scale(0.9)";
        this.onCancel();
    }
}
