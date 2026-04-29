import Phaser from "phaser";
import { LobbyUI } from "../ui/LobbyUI";
import { NetworkManager } from "../NetworkManager";
import { getGameContext } from "../GameConfig";
import { ProfileModal } from "../ui/ProfileModal";
import type { ProfileData } from "../ui/ProfileModal";

// Import CSS
import "../../styles/lobby.css";

export default class LobbyScene extends Phaser.Scene {
  private lobbyUI: LobbyUI | null = null;
  private network!: NetworkManager;
  private pendingCountdownInfo: any = null;
  private profileModal: ProfileModal | null = null;

  constructor() {
    super("lobby");
  }

  create() {
    // Background placeholder (Phaser canvas behind UI)
    const { width, height } = this.scale;
    this.add.rectangle(0, 0, width, height, 0x0f172a).setOrigin(0);
    
    // Init Network
    this.network = new NetworkManager(this);
    
    // Init UI
    this.lobbyUI = new LobbyUI(this.network);
    this.lobbyUI.show();

    // Profile modal (HTML-based, positioned at viewport center)
    this.profileModal = new ProfileModal(this, this.scale.width / 2, this.scale.height / 2);
    this.events.on('show_profile', (data: ProfileData) => {
      if (this.profileModal) this.profileModal.show(data);
    });

    // Listen for events to switch scene
    // When we successfully join a room, the server emits 'room_state' or 'player_joined'
    // Let's rely on 'room_state' (NetworkManager line 61) which emits 'game_started' OR just 'room_state'
    // But wait, 'room_state' doesn't emit an event to scene unless game started? 
    // Checking NetworkManager...
    // It emits 'game_started' if isGameStarted is true.
    // It logs "Room state".
    
    // We should probably modify NetworkManager to emit 'room_joined' or similar.
    // Or we verify if 'player_joined' contains us.
    
    this.events.on('player_joined', (data: any) => {
        console.log("LobbyScene: player_joined", data);
        
        // Check if the joining player is us
        if (data.player && data.player.id === this.network.userId) {
            console.log("✅ Local player joined successfully. Transitioning to game...");
            this.transitionToGame();
        }
    });

    // Listen for room_state to detect successful join
    this.events.on('room_state', (data: any) => {
        console.log("LobbyScene: room_state received", data);
        // countdownInfo varsa sakla, Okey101Scene'e gecirilecek
        if (data.countdownInfo) {
            this.pendingCountdownInfo = data.countdownInfo;
        }
        this.transitionToGame();
    });
  }

  transitionToGame() {
      // Prevent multiple transitions
      if (!this.scene.isActive('lobby')) return;

      if (this.lobbyUI) {
          this.lobbyUI.hide();
          this.lobbyUI = null;
      }
      if (this.profileModal) {
          this.profileModal.destroy();
          this.profileModal = null;
      }
      
      // Pass the network instance to the game scene so it doesn't reconnect
      const context = getGameContext();
      const currency = context?.sessionInfo?.currency || 'TL';
      
      this.scene.start('Okey101Scene', {
        network: this.network,
        currency,
        countdownInfo: this.pendingCountdownInfo ?? null,
      });
  }
}
