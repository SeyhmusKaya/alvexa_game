import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GameGateway } from './game.gateway';
import { GameService } from './game.service';
import { RoomManager } from './services/RoomManager';
import { DisconnectHandler } from './services/DisconnectHandler';
import { TurnEngine } from './services/TurnEngine';
import { User } from './entity/user.entity';
import { Transaction } from './entity/transaction.entity';
import { GameHistory } from './entity/game-history.entity';
import { UserGameHistory } from './entity/user-game-history.entity';
import { Room } from './entity/room.entity';
import { AuthModule } from '../auth/auth.module';
import { OperatorModule } from '../operator/operator.module';
import { WalletModule } from '../wallet/wallet.module';
import { CacheModule } from '../cache/cache.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Transaction, GameHistory, UserGameHistory, Room]),
    AuthModule,
    OperatorModule,
    WalletModule,
    CacheModule,
  ],
  providers: [GameGateway, GameService, RoomManager, DisconnectHandler, TurnEngine],
  exports: [GameService, RoomManager],
})
export class GameModule {}
