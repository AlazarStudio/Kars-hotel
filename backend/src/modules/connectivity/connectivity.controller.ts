import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ConnectExtranetDto } from './dto/connect-extranet.dto';
import { ConnectOwnerInviteDto } from './dto/connect-owner-invite.dto';
import { ApiHeader, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { ConnectivityService } from './connectivity.service';
import { PartnerApiKeyGuard } from './guards/partner-api-key.guard';
import { PARTNER_SCOPES, RequireScopes } from './decorators/partner-scopes.decorator';
import { ConnectAvailabilityDto } from './dto/connect-availability.dto';
import { ConnectRoomAvailabilityDto } from './dto/connect-room-availability.dto';
import { ConnectCreateReservationDto } from './dto/connect-create-reservation.dto';
import { ConnectUpdateReservationDto } from './dto/connect-update-reservation.dto';
import { ConnectReservationMealsDto } from './dto/connect-reservation-meals.dto';
import { ConnectCancelDto } from './dto/connect-cancel.dto';
import { ConnectStayFactDto } from './dto/connect-stay-fact.dto';
import { ReviewCorporateTariffDto } from './dto/review-corporate-tariff.dto';
import {
  ConnectContractPricesDto,
  ConnectContractPricesSyncDto,
} from './dto/connect-contract-prices.dto';
import { ConnectRegisterHotelDto } from './dto/connect-register-hotel.dto';
import { ConnectReportsKeyDto } from './dto/connect-reports-key.dto';
import { ConnectPartnerDirectoryDto } from './dto/connect-partner-directory.dto';
import { PartnerDirectoryService } from '../partners/partner-directory.service';
import { PartnerRequest } from './guards/partner-api-key.guard';

/**
 * Partner connectivity API — the cross-tenant integration surface consumed by
 * external systems (e.g. the Kars Avia dispatcher platform), analogous to a
 * TravelLine connectivity channel.
 *
 * Auth: `X-Api-Key: <partner key>` (or `Authorization: Bearer <key>`), enforced
 * by {@link PartnerApiKeyGuard}. Routes are `@Public()` so the global JWT guard
 * steps aside — partner traffic carries no user JWT, only the partner key.
 *
 * Versioned base path: `/api/connect/v1`.
 */
@ApiTags('Connectivity (Partner API)')
@ApiSecurity('partner-api-key')
@Public()
@UseGuards(PartnerApiKeyGuard)
@Controller('connect/v1')
export class ConnectivityController {
  constructor(
    private readonly connectivity: ConnectivityService,
    private readonly directory: PartnerDirectoryService,
  ) {}

  /* Справочник партнёра (29.09.2026): его юрлица и заказчики. Партнёр — тот,
     чей ключ; заявить в теле «я другой партнёр» нельзя. Набор — полная
     картина: чего нет, то выключается. */
  @Put('partner/directory')
  @HttpCode(HttpStatus.OK)
  @RequireScopes(PARTNER_SCOPES.DirectoryWrite)
  @ApiOperation({ summary: 'Replace the partner directory: legal entities and customers' })
  syncDirectory(@Req() req: PartnerRequest, @Body() dto: ConnectPartnerDirectoryDto) {
    return this.directory.sync(req.partner!.partnerId, dto);
  }

  @Get('partner/directory')
  @RequireScopes(PARTNER_SCOPES.HotelsRead)
  @ApiOperation({ summary: 'The partner directory as stored in the PMS' })
  getDirectory(@Req() req: PartnerRequest) {
    return this.directory.get(req.partner!.partnerId);
  }

  /* Отключение диспетчера вслед за Авиа (152-ФЗ, Р-34; план 13.3): учётка
     выключается, открытые входы гаснут. Тем же отдельным ключом, что вход. */
  @Post('dispatchers/deactivate')
  @HttpCode(HttpStatus.OK)
  @RequireScopes(PARTNER_SCOPES.SsoCreate)
  @ApiOperation({ summary: 'Deactivate a dispatcher account and revoke its sessions' })
  deactivateDispatcher(@Body() body: { email?: string }) {
    const email = body?.email?.trim();
    if (!email) throw new BadRequestException('email is required');
    return this.connectivity.deactivateDispatcher(email);
  }

  @Post('sso')
  @HttpCode(HttpStatus.OK)
  @RequireScopes(PARTNER_SCOPES.SsoCreate)
  @ApiOperation({
    summary:
      'Mint a one-time SSO entry code (dispatcher "open in PMS"); optional hotelSlug targets a specific hotel',
  })
  createSso(
    @Body()
    body: {
      hotelSlug?: string;
      dispatcher?: { email?: string; fullName?: string };
    },
  ) {
    const email = body?.dispatcher?.email?.trim();
    if (!email) {
      throw new BadRequestException('dispatcher.email is required');
    }
    return this.connectivity.createSso(
      { email, fullName: body.dispatcher?.fullName?.trim() || email },
      body?.hotelSlug,
    );
  }

  @Get('hotels')
  @RequireScopes(PARTNER_SCOPES.HotelsRead)
  @ApiOperation({
    summary: 'List all connected hotels',
    description:
      'includeProvisional=1 — вместе с разовыми, заведёнными партнёром под ' +
      'конкретный случай. По умолчанию их нет: договора с ними не заключено. ' +
      'includeHidden=1 — со скрытыми из каталога (partnerVisible=false), ' +
      'includeInactive=1 — с выключенными (isActive=false); кому их показать, ' +
      'решает партнёр.',
  })
  listHotels(
    @Query('includeProvisional') includeProvisional?: string,
    @Query('includeHidden') includeHidden?: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    const on = (v?: string) => v === '1' || v === 'true';
    return this.connectivity.listHotels({
      includeProvisional: on(includeProvisional),
      includeHidden: on(includeHidden),
      includeInactive: on(includeInactive),
    });
  }

  @Post('onboarding/:id')
  @RequireScopes(PARTNER_SCOPES.HotelsWrite)
  registerOnboarding(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ConnectRegisterHotelDto, @Req() req: PartnerRequest) {
    return this.connectivity.registerOnboarding(id, dto, req.partner!.partnerId);
  }

  @Get('onboarding/:id')
  @RequireScopes(PARTNER_SCOPES.HotelsRead)
  onboardingForApplication(@Param('id', ParseUUIDPipe) id: string, @Req() req: PartnerRequest) {
    return this.connectivity.onboardingStatus(req.partner!.partnerId, id);
  }

  @Get('onboarding')
  @RequireScopes(PARTNER_SCOPES.HotelsRead)
  onboardingStatus(@Req() req: PartnerRequest) {
    return this.connectivity.onboardingStatus(req.partner!.partnerId);
  }

  @Post('onboarding/:id/state')
  @RequireScopes(PARTNER_SCOPES.HotelsWrite)
  setOnboardingState(@Param('id', ParseUUIDPipe) id: string, @Body() body: { hotelId: string; state: string; terms?: unknown }, @Req() req: PartnerRequest) {
    return this.connectivity.setOnboardingState(id, req.partner!.partnerId, body.hotelId, body.state, body.terms);
  }

  @Post('extranet/travelline')
  @RequireScopes(PARTNER_SCOPES.HotelsWrite)
  @ApiOperation({ summary: 'Register an isolated TravelLine extranet card without granting access' })
  registerExtranet(@Body() dto: ConnectExtranetDto, @Req() req: PartnerRequest) {
    return this.connectivity.registerExtranet(dto, req.partner!.partnerId);
  }

  @Post('hotels')
  @RequireScopes(PARTNER_SCOPES.HotelsWrite)
  @ApiOperation({
    summary: 'Register a hotel',
    description:
      'Заводит запись гостиницы без кабинета и номерного фонда: диспетчер ' +
      'сбойной заявки знает название, город и адрес, и селить людей надо ' +
      'сейчас. По умолчанию — разовая, в каталоге не показывается.',
  })
  registerHotel(@Body() dto: ConnectRegisterHotelDto) {
    return this.connectivity.registerHotel(dto);
  }

  @Post('hotels/:slug/activate')
  @RequireScopes(PARTNER_SCOPES.HotelsWrite)
  @ApiOperation({
    summary: 'Activate a provisional hotel',
    description:
      'Снимает признак «разовая»: с гостиницей заключён договор, и её место ' +
      'теперь в общем каталоге. Идемпотентно — на обычной гостинице просто ' +
      'возвращает её как есть.',
  })
  activateHotel(@Param('slug') slug: string) {
    return this.connectivity.activateHotel(slug);
  }

  @Get('hotels/:slug')
  @RequireScopes(PARTNER_SCOPES.HotelsRead)
  @ApiOperation({ summary: 'Hotel detail + room categories' })
  getHotel(@Param('slug') slug: string) {
    return this.connectivity.getHotel(slug);
  }

  /* Номерной фонд: перечень номеров гостиницы. Право то же, что у карточки
     гостиницы, — это её справочные данные, а не доступность на даты. */
  @Get('hotels/:slug/rooms')
  @RequireScopes(PARTNER_SCOPES.HotelsRead)
  @ApiOperation({
    summary: 'Room fund: numbers, floors, categories',
    description:
      'Статический перечень активных номеров. Партнёру он нужен, чтобы ' +
      'диспетчер выбирал номер из списка, а не печатал его руками: иначе ' +
      'номера в отчёте и в счёте гостиницы расходятся.',
  })
  listRooms(@Param('slug') slug: string) {
    return this.connectivity.listRooms(slug);
  }

  @Post('hotels/:slug/rooms/availability')
  @HttpCode(HttpStatus.OK)
  @RequireScopes(PARTNER_SCOPES.AvailabilityRead)
  @ApiOperation({ summary: 'Free places per room for the entire stay' })
  roomAvailability(
    @Param('slug') slug: string,
    @Body() dto: ConnectRoomAvailabilityDto,
    @Req() req: PartnerRequest,
  ) {
    return this.connectivity.roomAvailability(slug, dto, req.partner!.partnerId);
  }

  @Get('hotels/:slug/availability')
  @RequireScopes(PARTNER_SCOPES.AvailabilityRead)
  @ApiOperation({ summary: 'Availability + nightly rates for a stay period' })
  availability(@Param('slug') slug: string, @Query() dto: ConnectAvailabilityDto, @Req() req: PartnerRequest,) {
    return this.connectivity.availabilityFor(slug, dto, req.partner!.partnerId);
  }

  @Post('hotels/:slug/reservations')
  @HttpCode(HttpStatus.CREATED)
  @RequireScopes(PARTNER_SCOPES.ReservationsWrite)
  @ApiOperation({ summary: 'Create a reservation by room category' })
  @ApiHeader({
    name: 'X-Idempotency-Key',
    required: false,
    description:
      'Stable per hotel and partner. Reuse with the same original body to replay; another body returns 409.',
    schema: { type: 'string', maxLength: 200, pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$' },
  })
  createReservation(
    @Param('slug') slug: string,
    @Body() dto: ConnectCreateReservationDto,
    @Req() req: PartnerRequest,
  ) {
    return this.connectivity.createReservation(
      slug, dto, req.partner!.partnerId, req.headers['x-idempotency-key'],
    );
  }

  @Get('hotels/:slug/reservations/:id')
  @RequireScopes(PARTNER_SCOPES.ReservationsRead)
  @ApiOperation({ summary: 'Fetch a reservation' })
  getReservation(@Param('slug') slug: string, @Param('id') id: string, @Req() req: PartnerRequest) {
    return this.connectivity.getReservation(slug, id, req.partner!.partnerId);
  }

  /* Правка брони партнёра. PATCH, а не PUT: партнёр присылает только то, что
     изменилось в заявке, — сдвинулись даты, сменился член экипажа, переселили
     в другой номер. Полная замена заставила бы его знать и присылать поля, до
     которых ему нет дела. */
  @Patch('hotels/:slug/reservations/:id')
  @RequireScopes(PARTNER_SCOPES.ReservationsWrite)
  @ApiOperation({
    summary: 'Update a partner reservation in place',
    description:
      'Даты, номер, гость, число гостей и комментарий. Статус здесь не ' +
      'меняется: заезд, выезд и отмена — отдельные события. Правится только ' +
      'бронь, созданная партнёром.',
  })
  updateReservation(
    @Param('slug') slug: string,
    @Param('id') id: string,
    @Body() dto: ConnectUpdateReservationDto,
    @Req() req: PartnerRequest,
  ) {
    return this.connectivity.updateReservation(slug, id, dto, req.partner!.partnerId);
  }

  /* Раскладка питания по дням. PUT — присланный набор заменяет прежний
     целиком: у брони одна раскладка, и оператор пересчитывает её каждый раз,
     когда меняются даты, число людей или набор приёмов. */
  @Put('hotels/:slug/reservations/:id/meals')
  @HttpCode(HttpStatus.OK)
  @RequireScopes(PARTNER_SCOPES.ReservationsWrite)
  @ApiOperation({
    summary: 'Set the meal plan of a reservation, day by day',
    description:
      'Порции завтраков, обедов и ужинов на каждый день заезда. Дни вне ' +
      'периода проживания отклоняются: это ошибка счёта на стороне партнёра.',
  })
  setReservationMeals(
    @Param('slug') slug: string,
    @Param('id') id: string,
    @Body() dto: ConnectReservationMealsDto,
    @Req() req: PartnerRequest,
  ) {
    return this.connectivity.setReservationMeals(slug, id, dto, req.partner!.partnerId);
  }

  @Get('hotels/:slug/reservations/:id/meals')
  @RequireScopes(PARTNER_SCOPES.ReservationsRead)
  @ApiOperation({ summary: 'Read the meal plan of a reservation' })
  getReservationMeals(@Param('slug') slug: string, @Param('id') id: string, @Req() req: PartnerRequest) {
    return this.connectivity.getReservationMeals(slug, id, req.partner!.partnerId);
  }

  @Get('hotels/:slug/reservations/:id/facts')
  @RequireScopes(PARTNER_SCOPES.ReservationsRead)
  @ApiOperation({ summary: 'Stay facts for reconciliation' })
  getFacts(@Param('slug') slug: string, @Param('id') id: string, @Req() req: PartnerRequest) {
    return this.connectivity.getFacts(slug, id, req.partner!.partnerId);
  }

  /* Заезд и выезд от партнёра — действия, а не поля PATCH: те же правила, что
     у кнопок «Заселить» и «Выселить» в шахматке. Повтор безопасен. */
  @Post('hotels/:slug/reservations/:id/check-in')
  @HttpCode(HttpStatus.OK)
  @RequireScopes(PARTNER_SCOPES.ReservationsWrite)
  @ApiOperation({ summary: 'Check in the guests of a partner reservation at the given moment' })
  checkIn(
    @Param('slug') slug: string,
    @Param('id') id: string,
    @Body() dto: ConnectStayFactDto,
    @Req() req: PartnerRequest,
  ) {
    return this.connectivity.recordStayFact(slug, id, req.partner!.partnerId, 'CHECKED_IN', dto.at);
  }

  @Post('hotels/:slug/reservations/:id/check-out')
  @HttpCode(HttpStatus.OK)
  @RequireScopes(PARTNER_SCOPES.ReservationsWrite)
  @ApiOperation({ summary: 'Check out the guests of a partner reservation at the given moment' })
  checkOut(
    @Param('slug') slug: string,
    @Param('id') id: string,
    @Body() dto: ConnectStayFactDto,
    @Req() req: PartnerRequest,
  ) {
    return this.connectivity.recordStayFact(slug, id, req.partner!.partnerId, 'CHECKED_OUT', dto.at);
  }

  /* Э6 · Зеркало закупочных цен договора. PUT, а не POST: приложение одно на
     пару «договор + ДС» и услугу, и присланный набор заменяет предыдущий
     целиком — повторный вызов теми же данными ничего не меняет. */
  @Put('hotels/:slug/contract-prices')
  @HttpCode(HttpStatus.OK)
  @RequireScopes(PARTNER_SCOPES.ContractPricesWrite)
  @ApiOperation({
    summary: 'Mirror the operator contract price list for a hotel',
    description:
      'Цена вводится один раз — в реестре договоров оператора; сюда приезжает ' +
      'снимок, чтобы гостиница видела, по какой цене её посчитают, и не вела ' +
      'вторую копию. Полная замена по документу.',
  })
  putContractPrices(
    @Param('slug') slug: string,
    @Body() dto: ConnectContractPricesDto,
    @Req() req: PartnerRequest,
  ) {
    return this.connectivity.putContractPrices(slug, dto, req.partner!.partnerId);
  }

  /* Э6 · Синхронизация зеркала целиком. Объявлена ДО одиночного PUT не по
     необходимости, а по смыслу: это основной путь, одиночная отправка
     осталась совместимостью. */
  @Put('hotels/:slug/contract-prices/sync')
  @HttpCode(HttpStatus.OK)
  @RequireScopes(PARTNER_SCOPES.ContractPricesWrite)
  @ApiOperation({
    summary: 'Replace the whole set of mirrored contract price lists',
    description:
      'Присланный набор — полная картина действующих документов оператора. ' +
      'Чего в нём нет, то удаляется: у оператора документ перестал ' +
      'действовать, и показывать его гостинице значит обещать цену, которой ' +
      'больше нет. Пустой набор законен.',
  })
  syncContractPrices(
    @Param('slug') slug: string,
    @Body() dto: ConnectContractPricesSyncDto,
    @Req() req: PartnerRequest,
  ) {
    return this.connectivity.syncContractPrices(slug, dto.documents, req.partner!.partnerId);
  }

  @Get('hotels/:slug/contract-prices')
  @RequireScopes(PARTNER_SCOPES.HotelsRead)
  @ApiOperation({ summary: 'Contract price snapshots mirrored for a hotel' })
  getContractPrices(@Param('slug') slug: string, @Req() req: PartnerRequest) {
    return this.connectivity.listContractPrices(slug, req.partner!.partnerId);
  }

  /* Э3 · Корпоративный тариф гостиницы для оператора.
     Читает оператор ту же картину, что видит гостиница у себя: один расчёт
     статуса на обе стороны, иначе спор «у меня подтверждён» неразрешим. */
  /* Все корпоративные тарифы партнёра у гостиницы (29.09.2026): условия,
     НДС, цены по числу гостей, статус — партнёр сверяет каждый со своим
     договором. Партнёр — тот, чей ключ. */
  /* Э10 · кабинет гостиницы: ведёт ли она его сама (свой сотрудник
     входил), ждёт ли приглашение, или её ведёт партнёр. */
  @Get('hotels/:slug/cabinet')
  @RequireScopes(PARTNER_SCOPES.HotelsRead)
  @ApiOperation({ summary: 'Whether the hotel runs its own cabinet' })
  getCabinet(@Param('slug') slug: string) {
    return this.connectivity.cabinet(slug);
  }

  /* Э10 · пригласить владельца в кабинет. Ответ — одноразовый токен ссылки
     (партнёр строит ссылку сам) и новое состояние кабинета. */
  @Post('hotels/:slug/cabinet/invite')
  @RequireScopes(PARTNER_SCOPES.HotelsWrite)
  @ApiOperation({ summary: 'Invite the hotel owner to run the cabinet' })
  inviteOwner(
    @Param('slug') slug: string,
    @Body() dto: ConnectOwnerInviteDto,
    @Req() req: PartnerRequest,
  ) {
    return this.connectivity.inviteOwner(slug, dto, req.partner!.partnerId);
  }

  /* Ключ гостиницы к «Отчётам Kars Avia» (152-ФЗ, план 11.3): с ним её
     кабинет забирает отчёты, выпущенные для неё, и только их. */
  @Put('hotels/:slug/reservations/:id/upgrade-wish')
  @RequireScopes(PARTNER_SCOPES.ReservationsWrite)
  @HttpCode(204)
  @ApiOperation({ summary: 'Passenger asks for a better room' })
  async setUpgradeWish(@Param('slug') slug: string, @Param('id') id: string, @Body() dto: { want?: boolean }, @Req() req: PartnerRequest) {
    await this.connectivity.setUpgradeWish(slug, id, dto.want === true, req.partner!.partnerId);
  }

  @Put('hotels/:slug/reports-key')
  @RequireScopes(PARTNER_SCOPES.HotelsWrite)
  @HttpCode(204)
  @ApiOperation({ summary: 'Set the key the hotel uses to fetch its partner reports' })
  async setReportsKey(
    @Param('slug') slug: string,
    @Body() dto: ConnectReportsKeyDto,
    @Req() req: PartnerRequest,
  ) {
    await this.connectivity.setReportsKey(slug, dto.key, req.partner!.partnerId);
  }

  @Get('hotels/:slug/corporate-tariffs')
  @RequireScopes(PARTNER_SCOPES.HotelsRead)
  @ApiOperation({ summary: 'All corporate tariffs of the calling partner at a hotel' })
  getCorporateTariffs(@Param('slug') slug: string, @Req() req: PartnerRequest) {
    return this.connectivity.partnerTariffs(slug, req.partner!.partnerId);
  }

  @Get('hotels/:slug/corporate-tariff')
  @RequireScopes(PARTNER_SCOPES.HotelsRead)
  @ApiOperation({ summary: 'Corporate rate plan for the operator, with review status' })
  getCorporateTariff(@Param('slug') slug: string) {
    return this.connectivity.getCorporateTariff(slug);
  }

  @Post('hotels/:slug/corporate-tariff/review')
  @HttpCode(HttpStatus.OK)
  @RequireScopes(PARTNER_SCOPES.CorporateTariffReview)
  @ApiOperation({
    summary: 'Confirm or reject the corporate rate plan',
    description:
      'Подтверждение — шлюз: неподтверждённый тариф к заявкам оператора не ' +
      'применяется. Отпечаток сверяется с текущим, чтобы решение относилось ' +
      'к тем цифрам, которые человек видел.',
  })
  reviewCorporateTariff(
    @Param('slug') slug: string,
    @Body() dto: ReviewCorporateTariffDto,
    @Req() req: PartnerRequest,
  ) {
    return this.connectivity.reviewCorporateTariff(slug, dto, req.partner!.partnerId);
  }

  // В7 · история изменений гостиницы: оператор видит, что и когда поменял
  // отель, не заходя в PMS.
  @Get('hotels/:slug/history')
  @RequireScopes(PARTNER_SCOPES.HotelsRead)
  @ApiOperation({ summary: 'Recent audit trail for a hotel (partner view)' })
  getHistory(@Param('slug') slug: string, @Query('take') take?: string) {
    return this.connectivity.getHotelHistory(slug, Number(take) || 50);
  }

  @Delete('hotels/:slug/reservations/:id')
  @HttpCode(HttpStatus.OK)
  @RequireScopes(PARTNER_SCOPES.ReservationsWrite)
  @ApiOperation({ summary: 'Cancel a reservation' })
  cancelReservation(
    @Param('slug') slug: string,
    @Param('id') id: string,
    @Body() dto: ConnectCancelDto,
    @Req() req: PartnerRequest,
  ) {
    return this.connectivity.cancelReservation(slug, id, req.partner!.partnerId, dto.reason);
  }
}
