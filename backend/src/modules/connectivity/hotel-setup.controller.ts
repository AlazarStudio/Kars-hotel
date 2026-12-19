import {
  Body, BadGatewayException, ConflictException, Controller, ForbiddenException, Get, Headers,
  HttpCode, NotFoundException, Post, ServiceUnavailableException,
} from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedRequestUser } from '../auth/strategies/jwt.strategy';
import { ConnectivityService } from './connectivity.service';

type Review = { activation: 'FILLING' | 'REVIEW'; contract?: boolean; note?: string | null; revision?: string };

@Controller('tenant/hotel-setup')
export class HotelSetupController {
  constructor(private readonly db: PrismaService, private readonly connectivity: ConnectivityService) {}

  private async context(user: AuthenticatedRequestUser) {
    if (user.roleCode !== 'OWNER' || user.impersonatedBy || user.isDispatcher || user.isSuperAdmin) {
      throw new ForbiddenException();
    }
    const tenant = await this.db.admin.tenant.findFirst({
      where: {
        id: user.tenantId, isActive: true, archivedAt: null, provisional: false, extranetKey: null,
        onboardingState: 'WAITING', onboardingKey: { not: null },
        users: { some: { id: user.userId, isActive: true, isDispatcher: false, role: { code: 'OWNER' } } },
      },
      select: { slug: true, onboardingKey: true },
    });
    if (!tenant?.onboardingKey) throw new NotFoundException();
    const [partnerId, applicationId] = JSON.parse(tenant.onboardingKey);
    const [status] = await this.connectivity.onboardingStatus(partnerId, applicationId);
    if (!status || status.hotelId !== tenant.slug || status.state !== 'WAITING') throw new NotFoundException();
    return { applicationId, slug: tenant.slug, status };
  }

  private async avia(id: string, slug: string, action: 'status' | 'submit' | 'terms' | 'offer', revision = '', body?: object): Promise<Review> {
    const url = process.env.HOTEL_SETUP_URL?.replace(/\/+$/, '');
    const key = process.env.HOTEL_SETUP_SECRET;
    if (!url || !key || key.length < 32) throw new ServiceUnavailableException('Связь с Kars Avia не настроена');
    const time = String(Date.now());
    const signature = createHmac('sha256', key)
      .update(JSON.stringify(['hotel-setup-v1', id, slug, action, time, revision, ...(action === 'offer' ? [body] : [])])).digest('hex');
    let response: Response;
    try {
      response = await fetch(`${url}/${encodeURIComponent(id)}/${encodeURIComponent(slug)}/${action}`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
        body: body && JSON.stringify(body),
        headers: { 'Content-Type': 'application/json', 'X-Setup-Time': time, 'X-Setup-Signature': signature, 'X-Setup-Revision': revision },
      });
    } catch {
      throw new BadGatewayException('Нет ответа от Kars Avia. Обновите статус кабинета.');
    }
    if (response.status === 409 || response.status === 400) {
      throw new ConflictException('Данные изменились. Обновите статус кабинета.');
    }
    if (!response.ok) throw new BadGatewayException('Не удалось получить подтверждение Kars Avia');
    const result = await response.json() as Review;
    if (action === 'terms' || action === 'offer') return result;
    if (result?.activation !== 'REVIEW' && (action !== 'status' || result?.activation !== 'FILLING' || !result.revision)) {
      throw new BadGatewayException('Проверьте статус кабинета в Kars Avia');
    }
    return result;
  }

  @Get()
  async status(@CurrentUser() user: AuthenticatedRequestUser) {
    const { applicationId, slug, status } = await this.context(user);
    const review = await this.avia(applicationId, slug, 'status').catch(() => null);
    return {
      owner: status.owner, rooms: status.rooms, tariff: status.tariff,
      contract: review?.contract ?? null, activation: review?.activation ?? null,
      note: review?.note ?? null, revision: review?.revision ?? null,
    };
  }

  @Get('terms')
  async terms(@CurrentUser() user: AuthenticatedRequestUser) {
    const { applicationId, slug } = await this.context(user);
    return this.avia(applicationId, slug, 'terms');
  }

  @Post('offer')
  @HttpCode(200)
  async offer(@CurrentUser() user: AuthenticatedRequestUser, @Body() body: object) {
    const { applicationId, slug } = await this.context(user);
    if (!body || JSON.stringify(body).length > 95000) throw new ConflictException();
    return this.avia(applicationId, slug, 'offer', '', body);
  }

  @Post('submit')
  @HttpCode(200)
  async submit(@CurrentUser() user: AuthenticatedRequestUser, @Headers('x-setup-revision') revision: string) {
    const { applicationId, slug, status } = await this.context(user);
    if (!status.owner || !status.rooms || !revision || revision.length > 40) {
      throw new ConflictException('Проверьте номерной фонд перед отправкой');
    }
    const { activation } = await this.avia(applicationId, slug, 'submit', revision);
    return { activation };
  }
}
