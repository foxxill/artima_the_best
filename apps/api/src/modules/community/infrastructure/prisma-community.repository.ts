import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { CommunityRepository, type FollowRecord } from '../domain/community.repository.js';

@Injectable()
export class PrismaCommunityRepository extends CommunityRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listFavoriteProductIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.favorite.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { productId: 'asc' }],
      select: { productId: true },
    });
    return rows.map((row) => row.productId);
  }

  async addFavorite(userId: string, productId: string): Promise<void> {
    // `skipDuplicates` делает повторный `PUT` безопасным без предварительного чтения.
    await this.prisma.favorite.createMany({
      data: [{ userId, productId }],
      skipDuplicates: true,
    });
  }

  async removeFavorite(userId: string, productId: string): Promise<void> {
    await this.prisma.favorite.deleteMany({ where: { userId, productId } });
  }

  async listFollowedShopIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.brandFollow.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { shopId: 'asc' }],
      select: { shopId: true },
    });
    return rows.map((row) => row.shopId);
  }

  async listFollows(userId: string): Promise<FollowRecord[]> {
    const rows = await this.prisma.brandFollow.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { shopId: 'asc' }],
      select: { shopId: true, createdAt: true },
    });
    return rows.map((row) => ({ shopId: row.shopId, followedAt: row.createdAt }));
  }

  async addFollow(userId: string, shopId: string): Promise<void> {
    await this.prisma.brandFollow.createMany({
      data: [{ userId, shopId }],
      skipDuplicates: true,
    });
  }

  async removeFollow(userId: string, shopId: string): Promise<void> {
    await this.prisma.brandFollow.deleteMany({ where: { userId, shopId } });
  }
}
