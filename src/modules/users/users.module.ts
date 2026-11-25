import { Module } from '@nestjs/common';
import { UsersService } from './application/users.service.js';
import { ProfileRepository } from './domain/profile.repository.js';
import { PrismaProfileRepository } from './infrastructure/prisma-profile.repository.js';
import { ProfileController } from './presentation/profile.controller.js';

@Module({
  controllers: [ProfileController],
  providers: [
    UsersService,
    PrismaProfileRepository,
    { provide: ProfileRepository, useExisting: PrismaProfileRepository },
  ],
  exports: [UsersService],
})
export class UsersModule {}
