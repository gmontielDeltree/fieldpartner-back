import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/jwt.guard';
import { ChannelGuard } from './auth/channel.guard';
import { CountryModule } from './country/country.module';
import { CropModule } from './crop/crop.module';
import { InputTypeModule } from './input-type/input-type.module';
import { CategoryModule } from './category/category.module';
import { EntityCategoryModule } from './entity-category/entity-category.module';
import { MovementTypeModule } from './movement-type/movement-type.module';
import { AccountModule } from './account/account.module';
import { ZoneModule } from './zone/zone.module';
import { DepositModule } from './deposit/deposit.module';
import { FieldModule } from './field/field.module';
import { LotLayoutModule } from './lot-layout/lot-layout.module';
import { LotModule } from './lot/lot.module';
import { CampaignModule } from './campaign/campaign.module';
import { InputModule } from './input/input.module';
import { NumeratorModule } from './numerator/numerator.module';
import { StockModule } from './stock/stock.module';
import { LaborServiceModule } from './labor-service/labor-service.module';
import { OriginDestinationModule } from './origin-destination/origin-destination.module';
import { CostExpenseModule } from './cost-expense/cost-expense.module';
import { VehicleTypeModule } from './vehicle-type/vehicle-type.module';
import { VehicleModule } from './vehicle/vehicle.module';
import { SocialEntityModule } from './social-entity/social-entity.module';
import { PurchaseOrderModule } from './purchase-order/purchase-order.module';
import { WithdrawalOrderModule } from './withdrawal-order/withdrawal-order.module';
import { ExitFieldModule } from './exit-field/exit-field.module';
import { CompanyModule } from './company/company.module';
import { CorporateContractModule } from './corporate-contract/corporate-contract.module';
import { ProductiveUnitModule } from './productive-unit/productive-unit.module';
import { ContractSaleCerealModule } from './contract-sale-cereal/contract-sale-cereal.module';
import { TransportDocumentModule } from './transport-document/transport-document.module';
import { CertificateDepositModule } from './certificate-deposit/certificate-deposit.module';
import { CampaignExpenseModule } from './campaign-expense/campaign-expense.module';
import { ActivityModule } from './activity/activity.module';
import { FieldNoteModule } from './field-note/field-note.module';
import { SoilAnalysisModule } from './soil-analysis/soil-analysis.module';
import { CooperativeCatalogModule } from './cooperative-catalog/cooperative-catalog.module';
import { LicenceAssignmentModule } from './licence-assignment/licence-assignment.module';
import { LicenceTypeModule } from './licence-type/licence-type.module';
import { SystemModule } from './system/system.module';
import { FeatureModuleModule } from './feature-module/feature-module.module';
import { MenuModuleModule } from './menu-module/menu-module.module';
import { TypeDeviceModule } from './type-device/type-device.module';
import { UsersModule } from './users/users.module';
import { HealthModule } from './health/health.module';
import { ZipCodeModule } from './zip-code/zip-code.module';
import { LicenceSeatModule } from './licence-seat/licence-seat.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: [`.env.${process.env.NODE_ENV}`, '.env.development', '.env'],
      isGlobal: true,
    }),
    // Global rate limit: 100 requests / 60s per IP. Sensitive endpoints tighten
    // this further with @Throttle() (see AuthController).
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    PrismaModule,
    AuthModule,
    CountryModule,
    CropModule,
    InputTypeModule,
    CategoryModule,
    EntityCategoryModule,
    MovementTypeModule,
    AccountModule,
    ZoneModule,
    DepositModule,
    FieldModule,
    LotLayoutModule,
    LotModule,
    CampaignModule,
    InputModule,
    NumeratorModule,
    StockModule,
    LaborServiceModule,
    OriginDestinationModule,
    CostExpenseModule,
    VehicleTypeModule,
    VehicleModule,
    SocialEntityModule,
    PurchaseOrderModule,
    WithdrawalOrderModule,
    ExitFieldModule,
    CompanyModule,
    CorporateContractModule,
    ProductiveUnitModule,
    ContractSaleCerealModule,
    TransportDocumentModule,
    CertificateDepositModule,
    CampaignExpenseModule,
    ActivityModule,
    FieldNoteModule,
    SoilAnalysisModule,
    CooperativeCatalogModule,
    LicenceAssignmentModule,
    LicenceTypeModule,
    SystemModule,
    FeatureModuleModule,
    MenuModuleModule,
    TypeDeviceModule,
    UsersModule,
    HealthModule,
    ZipCodeModule,
    LicenceSeatModule,
  ],
  providers: [
    // Rate limiting runs first, before authentication, so floods on public
    // endpoints (e.g. login) are throttled too.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Authenticated by default across every controller.
    // Public endpoints must opt out explicitly with @Public().
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    // Then @Channels(): the channel comes from the token's signed client_id, not a header.
    { provide: APP_GUARD, useClass: ChannelGuard },
  ],
})
export class AppModule {}
