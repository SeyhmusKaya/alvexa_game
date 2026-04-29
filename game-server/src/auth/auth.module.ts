import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { BruteForceGuard } from './brute-force.guard';
import { User } from '../game/entity/user.entity';
import { Transaction } from '../game/entity/transaction.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Transaction]),
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService): any => ({
        secret: config.get<string>('JWT_SECRET', 'change-this-dev-secret'),
        signOptions: {
          expiresIn: config.get<string>('JWT_ACCESS_EXPIRES', '15m'),
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, BruteForceGuard],
  exports: [AuthService],
})
export class AuthModule {}
