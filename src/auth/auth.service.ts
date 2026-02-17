import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

  /* =========================
      REGISTER
     ========================= */
  async register(data: {
    email?: string;
    studentId?: string;
    password: string;
    firstName: string;
    lastName: string;
    facultyId: number;
  }) {
    const email = data.studentId ? `${data.studentId}@udru.ac.th` : data.email;

    if (!email) {
      throw new BadRequestException('Email is required');
    }

    if (!email.endsWith('@udru.ac.th')) {
      throw new BadRequestException('Email must end with @udru.ac.th');
    }

    const exists = await this.prisma.user.findUnique({
      where: { email },
    });

    if (exists) {
      throw new BadRequestException('Email already exists');
    }

    const hash = await bcrypt.hash(data.password, 10);

    return this.prisma.user.create({
      data: {
        email,
        studentId: data.studentId ?? null,
        passwordHash: hash,
        firstName: data.firstName,
        lastName: data.lastName,
        role: Role.STUDENT,
        faculty: {
          connect: { id: data.facultyId },
        },
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        faculty: {
          select: { id: true, name: true },
        },
      },
    });
  }

  /* =========================
      LOGIN
     ========================= */
  async login(email: string, password: string) {
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        faculty: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const payload = {
      sub: user.id,
      role: user.role,
    };

    return {
      access_token: this.jwtService.sign(payload),
      user: {
        id: user.id,
        role: user.role,
        studentId: user.studentId,
        firstName: user.firstName,
        lastName: user.lastName,
        faculty: user.faculty?.name,
      },
    };
  }

  /* =========================
      GET USER PROFILE (แก้ไขแล้ว ✅)
     ========================= */
  async getUserProfile(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        studentId: true,
        role: true,
        faculty: {
          select: { name: true },
        },
        driver: {
          include: {
            bus: {
              include: {
                // 👇 แก้จาก route เป็น routes (เติม s) ตามที่ Prisma แนะนำ
                routes: true,
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    return user;
  }

  async updateProfile(
    userId: number,
    data: { firstName: string; lastName: string },
  ) {
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        firstName: data.firstName,
        lastName: data.lastName,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        studentId: true,
        role: true,
        faculty: {
          select: { name: true },
        },
      },
    });
  }

  /* =========================
      CHANGE PASSWORD (SELF)
     ========================= */
  async changePassword(
    userId: number,
    data: { currentPassword: string; newPassword: string },
  ) {
    // 1. ดึง User มาเพื่อเช็ครหัสผ่านเดิม
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new BadRequestException('User not found');

    // 2. เช็คว่ารหัสผ่านเดิมถูกไหม
    const isMatch = await bcrypt.compare(
      data.currentPassword,
      user.passwordHash,
    );
    if (!isMatch) {
      throw new UnauthorizedException('รหัสผ่านเดิมไม่ถูกต้อง');
    }

    // 3. Hash รหัสผ่านใหม่
    const newHash = await bcrypt.hash(data.newPassword, 10);

    // 4. บันทึก
    return this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newHash },
    });
  }

  /* =========================
      ADMIN STATS
     ========================= */
  async getAdminStats() {
    const totalUsers = await this.prisma.user.count({
      where: { role: 'STUDENT' },
    });

    const totalDrivers = await this.prisma.user.count({
      where: { role: 'DRIVER' },
    });

    const totalLocations = await this.prisma.stop.count();
    const totalRoutes = await this.prisma.route.count();

    const usersByFaculty = await this.prisma.user.groupBy({
      by: ['facultyId'],
      _count: {
        facultyId: true,
      },
      orderBy: {
        _count: { facultyId: 'desc' },
      },
    });

    const facultyData = await Promise.all(
      usersByFaculty.map(async (item) => {
        if (!item.facultyId) {
          return {
            name: 'ไม่ระบุ',
            value: item._count.facultyId,
          };
        }

        const faculty = await this.prisma.faculty.findUnique({
          where: { id: item.facultyId },
        });

        return {
          name: faculty?.name || 'ไม่ระบุ',
          value: item._count.facultyId,
        };
      }),
    );

    const recentUsers = await this.prisma.user.findMany({
      take: 5,
      orderBy: { createdAt: 'desc' },
      select: {
        studentId: true,
        email: true,
        createdAt: true,
        role: true,
      },
    });

    return {
      stats: {
        totalUsers,
        totalDrivers,
        totalLocations,
        totalRoutes,
      },
      facultyData,
      recentUsers,
    };
  }

  /* =========================================
      USER MANAGEMENT (ADMIN)
     ========================================= */

  async getAllUsers() {
    return this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        studentId: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        createdAt: true,
        faculty: {
          select: { name: true, id: true },
        },
      },
    });
  }

  async updateUserRole(userId: number, role: Role) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { role },
    });
  }

  async deleteUser(userId: number) {
    await this.prisma.subscription.deleteMany({
      where: { userId: userId },
    });

    return this.prisma.user.delete({
      where: { id: userId },
    });
  }

  async adminUpdateUser(
    id: number,
    data: {
      firstName?: string;
      lastName?: string;
      studentId?: string;
      email?: string;
      role?: Role;
      facultyId?: number;
    },
  ) {
    const updateData: any = {
      firstName: data.firstName,
      lastName: data.lastName,
      studentId: data.studentId,
      email: data.email,
      role: data.role,
    };

    if (data.facultyId) {
      updateData.faculty = {
        connect: { id: data.facultyId },
      };
    }

    return this.prisma.user.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        studentId: true,
        faculty: { select: { name: true, id: true } },
      },
    });
  }

  async getFaculties() {
    return this.prisma.faculty.findMany({
      orderBy: { id: 'asc' },
    });
  }

  /* =========================================
      STOP MANAGEMENT (LOCATIONS)
     ========================================= */

  // 1. ดึงจุดจอดทั้งหมด
  async getAllStops() {
    return this.prisma.stop.findMany({
      orderBy: { id: 'asc' },
    });
  }

  // 2. เพิ่มจุดจอดใหม่
  async createStop(data: {
    name: string;
    latitude: number;
    longitude: number;
    description?: string;
    imageUrl?: string;
    operatingHours?: string;
  }) {
    return this.prisma.stop.create({
      data: {
        name: data.name,
        latitude: data.latitude,
        longitude: data.longitude,
        description: data.description,
        imageUrl: data.imageUrl,
        operatingHours: data.operatingHours,
      },
    });
  }

  // 3. แก้ไขจุดจอด
  async updateStop(
    id: number,
    data: {
      name?: string;
      latitude?: number;
      longitude?: number;
      description?: string;
      imageUrl?: string;
      operatingHours?: string;
    },
  ) {
    return this.prisma.stop.update({
      where: { id },
      data,
    });
  }

  // 4. ลบจุดจอด
  async deleteStop(id: number) {
    // ลบ RouteStop
    await this.prisma.routeStop.deleteMany({ where: { stopId: id } });
    // ลบ Subscription
    await this.prisma.subscription.deleteMany({ where: { stopId: id } });

    return this.prisma.stop.delete({ where: { id } });
  }

  /* =========================================
      ROUTE MANAGEMENT
     ========================================= */

  async getAllRoutes() {
    return this.prisma.route.findMany({
      orderBy: { id: 'asc' },
      include: {
        routeStops: {
          orderBy: { stopOrder: 'asc' },
          include: { stop: true },
        },
      },
    });
  }

  async createRoute(data: {
    name: string;
    startPoint: string;
    endPoint: string;
    duration: number;
  }) {
    // 1. หา Bus สักคันในระบบมาผูก (เพราะ Schema บังคับว่าต้องมี Bus)
    const defaultBus = await this.prisma.bus.findFirst();

    if (!defaultBus) {
      throw new BadRequestException(
        'กรุณาสร้างข้อมูลรถ (Bus) ในระบบก่อนสร้างเส้นทาง',
      );
    }

    return this.prisma.route.create({
      data: {
        name: data.name,
        startPoint: data.startPoint,
        endPoint: data.endPoint,
        duration: data.duration,
        bus: {
          connect: { id: defaultBus.id },
        },
      },
    });
  }

  async deleteRoute(id: number) {
    return this.prisma.route.delete({ where: { id } });
  }

  async updateRouteStops(routeId: number, stopIds: number[]) {
    return this.prisma.$transaction(async (tx) => {
      await tx.routeStop.deleteMany({
        where: { routeId },
      });

      for (let i = 0; i < stopIds.length; i++) {
        await tx.routeStop.create({
          data: {
            routeId,
            stopId: stopIds[i],
            stopOrder: i,
          },
        });
      }
    });
  }

  /* =========================================
      SCHEDULE MANAGEMENT
     ========================================= */

  async getAllSchedules() {
    return this.prisma.schedule.findMany({
      orderBy: { startTime: 'asc' },
      include: {
        route: { select: { name: true } },
      },
    });
  }

  async createSchedule(data: {
    routeId: number;
    startTime: string;
    endTime: string;
  }) {
    return this.prisma.schedule.create({
      data: {
        routeId: data.routeId,
        startTime: data.startTime,
        endTime: data.endTime,
        dayOfWeek: 'Everyday',
      },
      include: { route: true },
    });
  }

  async updateSchedule(
    id: number,
    data: { routeId?: number; startTime?: string; endTime?: string },
  ) {
    return this.prisma.schedule.update({
      where: { id },
      data: {
        routeId: data.routeId,
        startTime: data.startTime,
        endTime: data.endTime,
      },
    });
  }

  async deleteSchedule(id: number) {
    const exists = await this.prisma.schedule.findUnique({ where: { id } });
    if (!exists) {
      throw new BadRequestException('Schedule not found');
    }

    return this.prisma.schedule.delete({
      where: { id },
    });
  }

  /* =========================================
      DRIVER MANAGEMENT (ผูก Bus และสร้าง User)
     ========================================= */

  // 1. ดึงข้อมูลคนขับ (พร้อมข้อมูล User และ Bus)
  async getAllDrivers() {
    return this.prisma.driver.findMany({
      include: {
        user: true,
        bus: true, // ✅ ดึงข้อมูลรถมาแสดง
      },
    });
  }

  // 2. สร้างคนขับใหม่ (พร้อมสร้าง User และผูกรถ)
  async createDriver(data: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    studentId?: string;
    phone: string;
    licenseNo: string;
    busId?: number;
  }) {
    // เช็ค User ซ้ำ
    const existingUser = await this.prisma.user.findUnique({
      where: { email: data.email },
    });
    if (existingUser) throw new BadRequestException('อีเมลนี้ถูกใช้งานแล้ว');

    // เช็คว่ารถว่างไหม (ถ้ามีการระบุรถ)
    if (data.busId) {
      const busTaken = await this.prisma.driver.findUnique({
        where: { busId: data.busId },
      });
      if (busTaken)
        throw new BadRequestException('รถคันนี้มีคนขับรับผิดชอบแล้ว');
    }

    // Hash Password
    const hash = await bcrypt.hash(data.password, 10);

    // Transaction: สร้าง User -> Driver -> ผูก Bus
    return this.prisma.$transaction(async (tx) => {
      // สร้าง User
      const newUser = await tx.user.create({
        data: {
          email: data.email,
          passwordHash: hash,
          firstName: data.firstName,
          lastName: data.lastName,
          studentId: data.studentId || null,
          role: 'DRIVER', // ตั้งเป็น Driver เลย
          // กรณีไม่มี Faculty จะใส่ Default = 1 หรือปล่อย null ก็ได้
        },
      });

      // สร้าง Driver Profile
      const newDriver = await tx.driver.create({
        data: {
          userId: newUser.id,
          phone: data.phone,
          licenseNo: data.licenseNo,
          isActive: true,
          busId: data.busId ? Number(data.busId) : null,
        },
      });

      return newDriver;
    });
  }

  // 3. แก้ไขข้อมูลคนขับ (อัปเดต Bus ได้ด้วย)
  async updateDriver(
    id: number,
    data: {
      phone?: string;
      licenseNo?: string;
      isActive?: boolean;
      busId?: number;
    },
  ) {
    // ถ้ามีการเปลี่ยนรถ เช็คก่อนว่ารถว่างไหม (ยกเว้นเป็นรถคันเดิมของตัวเอง)
    if (data.busId) {
      const busOwner = await this.prisma.driver.findUnique({
        where: { busId: data.busId },
      });
      if (busOwner && busOwner.id !== id) {
        throw new BadRequestException('รถคันนี้มีคนขับรับผิดชอบแล้ว');
      }
    }

    return this.prisma.driver.update({
      where: { id },
      data: {
        phone: data.phone,
        licenseNo: data.licenseNo,
        isActive: data.isActive,
        // ถ้าส่งมาเป็น 0 หรือ null ให้ปลดรถออก
        busId: data.busId ? Number(data.busId) : null,
      },
    });
  }

  // 4. ลบคนขับ
  async deleteDriver(id: number) {
    const driver = await this.prisma.driver.findUnique({ where: { id } });
    if (!driver) return;

    // เปลี่ยน Role User กลับเป็น STUDENT
    await this.prisma.user.update({
      where: { id: driver.userId },
      data: { role: 'STUDENT' },
    });

    // ลบ Driver Profile
    return this.prisma.driver.delete({ where: { id } });
  }

  // --- Bus Management (สำหรับ Dropdown) ---
  async getAllBuses() {
    return this.prisma.bus.findMany({
      orderBy: { plateNumber: 'asc' },
      include: { driver: true }, // ดึง Driver มาด้วย เพื่อดูว่ารถคันไหนไม่ว่าง
    });
  }
}
