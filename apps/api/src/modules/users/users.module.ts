import { Module } from '@nestjs/common';
import { AddressService } from './application/address.service.js';
import { UsersService } from './application/users.service.js';
import { AddressRepository } from './domain/address.repository.js';
import { ProfileRepository } from './domain/profile.repository.js';
import { PrismaAddressRepository } from './infrastructure/prisma-address.repository.js';
import { PrismaProfileRepository } from './infrastructure/prisma-profile.repository.js';
import { MeAddressesController } from './presentation/me-addresses.controller.js';
import { ProfileController } from './presentation/profile.controller.js';

@Module({
  controllers: [ProfileController, MeAddressesController],
  providers: [
    UsersService,
    AddressService,
    PrismaProfileRepository,
    { provide: ProfileRepository, useExisting: PrismaProfileRepository },
    PrismaAddressRepository,
    { provide: AddressRepository, useExisting: PrismaAddressRepository },
  ],
  exports: [UsersService, AddressService],
})
export class UsersModule {}

