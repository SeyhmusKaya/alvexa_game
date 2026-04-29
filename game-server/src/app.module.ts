import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { GameModule } from './game/game.module';
import { AuthModule } from './auth/auth.module';
import { AdminModule } from './admin/admin.module';
import { BonusModule } from './bonus/bonus.module';
import { OperatorModule } from './operator/operator.module';
import { WalletModule } from './wallet/wallet.module';
import { MetricsModule } from './metrics/metrics.module';
import { User } from './game/entity/user.entity';
import { Transaction } from './game/entity/transaction.entity';
import { GameHistory } from './game/entity/game-history.entity';
import { UserGameHistory } from './game/entity/user-game-history.entity';
import { Room } from './game/entity/room.entity';
import { Operator } from './game/entity/operator.entity';
import { SessionToken } from './game/entity/session-token.entity';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    // Rate limiting — HTTP endpoint'leri icin (AppController /me vb.). WebSocket event'leri icin manuel rate limit (chat 500ms zaten var).
    ThrottlerModule.forRoot([
      { name: 'short', ttl: 1000, limit: 10 },    // 1s'de 10 istek
      { name: 'medium', ttl: 60000, limit: 100 }, // 1dk'da 100 istek
      { name: 'long', ttl: 3600000, limit: 1000 },// 1sa'da 1000 istek
    ]),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'mysql',
        host: config.get<string>('DB_HOST', 'localhost'),
        port: config.get<number>('DB_PORT', 3306),
        username: config.get<string>('DB_USERNAME', 'root'),
        password: config.get<string>('DB_PASSWORD', ''),
        database: config.get<string>('DB_DATABASE', 'okey_sunucu'),
        entities: [User, Transaction, GameHistory, UserGameHistory, Room, Operator, SessionToken],
        migrations: [__dirname + '/migrations/*.{ts,js}'],
        synchronize: config.get<string>('NODE_ENV') !== 'production',
        // Production'da synchronize=false iken migration'lar otomatik calisir
        migrationsRun: config.get<string>('NODE_ENV') === 'production',
      }),
    }),
    TypeOrmModule.forFeature([User]),
    GameModule,
    AuthModule,
    AdminModule,
    BonusModule,
    OperatorModule,
    WalletModule,
    MetricsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
