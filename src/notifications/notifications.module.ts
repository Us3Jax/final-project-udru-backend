import { Module } from '@nestjs/common';
import { NotificationGateway } from './notification.gateway';

@Module({
  providers: [NotificationGateway], // ✅ เหลือแค่ Gateway (Socket)
  exports: [NotificationGateway],
})
export class NotificationsModule {}
