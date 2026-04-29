import { Module } from '@nestjs/common';
import { RoomCacheService } from './room-cache.service';

@Module({
  providers: [RoomCacheService],
  exports: [RoomCacheService],
})
export class CacheModule {}
