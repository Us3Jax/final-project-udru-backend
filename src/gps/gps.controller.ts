// src/gps/gps.controller.ts

import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common'; // ✅ เพิ่ม Delete
import { GpsService } from './gps.service';

@Controller('gps')
export class GpsController {
  constructor(private readonly gpsService: GpsService) {}

  @Post()
  create(@Body() body: any) {
    return this.gpsService.create({
      routeId: Number(body.routeId),
      busId: Number(body.busId || body.vehicleId),
      latitude: Number(body.latitude),
      longitude: Number(body.longitude),
      speed: body.speed ? Number(body.speed) : undefined,
    });
  }

  @Get('active')
  getActiveBuses() {
    return this.gpsService.getActiveBuses();
  }

  @Get('route/:routeId/latest')
  getLatest(@Param('routeId') routeId: string) {
    return this.gpsService.getLatestBusLocation(+routeId);
  }

  @Get('route/:routeId')
  getAllLogs(@Param('routeId') routeId: string) {
    return this.gpsService.getRouteLogs(+routeId);
  }

  // ✅ เพิ่ม: Endpoint สำหรับลบข้อมูล GPS เมื่อจบงาน
  // (ต้องแน่ใจว่าใน GpsService มีเมธอด remove หรือ delete ที่รับ busId นะครับ)
  @Delete(':busId')
  remove(@Param('busId') busId: string) {
    // ถ้าใน Service ไม่มีฟังก์ชัน remove ให้ไปเพิ่มใน gps.service.ts ด้วย
    // หรือถ้าใช้ Prisma ก็จะเป็น: this.prisma.gpsLatest.delete({ where: { busId: ... } })
    return this.gpsService.remove(+busId);
  }
}
