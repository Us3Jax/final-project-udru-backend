import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { BusModule } from './bus/bus.module';
import { GpsModule } from './gps/gps.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PrismaModule } from './prisma/prisma.module';
import { RouteStopModule } from './route-stop/route-stop.module';
import { RouteModule } from './route/route.module';
import { ScheduleModule } from './schedule/schedule.module';
import { StopModule } from './stop/stop.module';
import { SubscriptionModule } from './subscription/subscription.module';

import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path'; // ✅ ต้องมีบรรทัดนี้ครับ

@Module({
  imports: [
    // 👈 2. เพิ่มท่อนนี้เข้าไปใน imports
    ServeStaticModule.forRoot({
      rootPath: join(__dirname, '..', 'client'), // ชี้ไปที่โฟลเดอร์ client ที่เราก๊อปมา
      exclude: ['/api/(.*)'], // บอกว่าถ้าขึ้นต้นด้วย /api ไม่ต้องไปหาไฟล์ (ให้วิ่งเข้า Controller ปกติ)
    }),
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get('JWT_SECRET'),
        signOptions: { expiresIn: '1h' },
      }),
    }),

    PrismaModule,
    AuthModule,
    BusModule,
    RouteModule,
    ScheduleModule,
    StopModule,
    RouteStopModule,
    GpsModule,
    SubscriptionModule,
    NotificationsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
