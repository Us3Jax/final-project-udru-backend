import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class GpsService {
  constructor(private prisma: PrismaService) {}

  // รับข้อมูล GPS จากคนขับ
  async create(data: {
    routeId: number;
    busId: number; // ✅ เปลี่ยนจาก vehicleId เป็น busId
    latitude: number;
    longitude: number;
    speed?: number;
  }) {
    return this.prisma.gpsLog.create({
      data: {
        routeId: data.routeId,
        busId: data.busId, // ✅ map ให้ตรงกับ Schema ใหม่
        latitude: data.latitude,
        longitude: data.longitude,
        speed: data.speed,
      },
    });
  }

  // ดึงตำแหน่งล่าสุดของรถในสายนั้นๆ
  async getLatestBusLocation(routeId: number) {
    return this.prisma.gpsLog.findFirst({
      where: { routeId },
      orderBy: { createdAt: 'desc' },
      include: {
        bus: true, // ✅ เปลี่ยนจาก vehicle เป็น bus
      },
    });
  }

  // ดึงประวัติการวิ่งทั้งหมด (Log)
  async getRouteLogs(routeId: number) {
    return this.prisma.gpsLog.findMany({
      where: { routeId },
      orderBy: { createdAt: 'desc' },
      take: 100, // ดึงแค่ 100 จุดล่าสุดพอ กันหนักเครื่อง
    });
  }

  // [เพิ่มใหม่] ดึงรถทุกคันที่ Active (ส่งสัญญาณมาภายใน 5 นาทีล่าสุด)
  async getActiveBuses() {
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

    // 1. หา ID ของ Log ล่าสุดของรถแต่ละคัน (Group By busId)
    const latestLogsGroup = await this.prisma.gpsLog.groupBy({
      by: ['busId'],
      _max: {
        id: true,
      },
      where: {
        createdAt: {
          gte: fiveMinutesAgo, // เอาเฉพาะที่เพิ่งอัปเดต
        },
      },
    });

    // 2. เอา ID ที่ได้ ไปดึงรายละเอียดเต็มๆ
    const logIds = latestLogsGroup
      .map((item) => item._max.id)
      .filter((id): id is number => id !== null);

    if (logIds.length === 0) return [];

    return this.prisma.gpsLog.findMany({
      where: {
        id: { in: logIds },
      },
      include: {
        bus: true, // เอาเลขทะเบียนรถ
        route: true, // เอาชื่อสายรถ
      },
    });
  }

  // ✅ [เพิ่มส่วนนี้] ฟังก์ชันสำหรับลบข้อมูล GPS เมื่อจบงาน
  // เพื่อให้ getActiveBuses ไม่เจอรถคันนี้อีกต่อไป
  async remove(busId: number) {
    // ลบ Log ทั้งหมดของรถคันนี้ (หรือจะเลือกแค่ Log ช่วงล่าสุดก็ได้)
    // การใช้ deleteMany จะช่วยให้ไม่ Error แม้ไม่มีข้อมูล
    return this.prisma.gpsLog.deleteMany({
      where: {
        busId: busId,
      },
    });
  }
}
