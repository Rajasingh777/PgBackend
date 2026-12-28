import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

const SWAGGER_SRS_DESCRIPTION = `
## StaySphere — SRS & ERD Architectural Rules

**Product:** Multi-Tenant PG, Hostel & Rental Management SaaS (PostgreSQL 16 + NestJS)

### 1. Core ERD Decisions
- **Booking = Bed-wise:** Every bed is independently booked and allocated. \`bed_allocations\` enforces exclusion constraint (\`23P01\`) so a bed can never have two overlapping \`ACTIVE\` allocations.
- **Separate Entities:** **Booking** (reservation) ≠ **Stay / Allocation** (actual occupancy) ≠ **Billing / Invoice** (financial obligation).
- **Billing = Dual Scope:** Both **RESIDENT-wise** and **ROOM-wise** billing supported via \`billing_scope\`.
- **Root Owner = Global Access + Audit:** Single logical Root Platform Owner (\`platform_users.is_root = true\`) has global access across all organizations via \`staysphere_platform\` (\`BYPASSRLS\`), with **mandatory \`platform_audit_logs\`** on reads and writes.

### 2. Multi-Tenant Isolation & PostgreSQL RLS
- All tenant-scoped endpoints require the \`x-tenant-id\` header (Organization UUID).
- Every tenant query runs inside a transaction with \`SET LOCAL ROLE staysphere_app\` and \`app.tenant_id = '<tenant_uuid>'\`.
- Cross-tenant foreign keys are blocked at the database level via composite FKs.
- \`staysphere_app\` can never read \`users.password_hash\`.

### 3. RBAC & Permission Engine
- Permission format: \`module.resource.action\` (e.g. \`property.create\`, \`room.assign\`, \`fee.collect\`).
- Authorization checks: **Authenticated User → Active Organization Membership → Custom Role Permissions → Property Scope (\`:propertyId\`)**.
- **Delegation Rule:** A non-owner cannot grant permissions they do not possess or assign roles outside their property scope.

### 4. Subscription & Capacity Rules
- Subscriptions belong to the **Organization** (\`STARTER\`, \`GROWTH\`, \`BUSINESS\`, \`ENTERPRISE\`).
- Creating properties enforces \`property_limit\`; creating beds enforces both \`bed_limit\` and room \`sharing_capacity\` (DB trigger).

### 5. Financial & Audit Integrity
- Monetary values use \`NUMERIC(12,2)\` (no floating-point arithmetic) and UTC timestamps (\`timestamptz\`).
- \`ISSUED\` invoices and \`invoice_items\` are immutable (DB trigger); corrections use \`credit_notes\`.
- \`audit_logs\`, \`platform_audit_logs\`, and \`financial_ledger\` are **append-only** (no \`UPDATE\` or \`DELETE\`).
`.trim();

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);

  const corsOrigins = configService.get<string>('CORS_ORIGINS');
  app.enableCors({
    origin: corsOrigins ? corsOrigins.split(',').map((o) => o.trim()) : true,
    credentials: true,
  });
  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const isProd = configService.get<string>('NODE_ENV') === 'production';
  if (!isProd && configService.get<string>('SWAGGER_ENABLED', 'true') === 'true') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('StaySphere API')
      .setDescription(SWAGGER_SRS_DESCRIPTION)
      .setVersion('1.0.0')
      .addBearerAuth(
        {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Enter JWT access token',
        },
        'JWT-auth',
      )
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  const port = configService.get<number>('PORT', 3000);
  await app.listen(port);
  console.log(`StaySphere API running on http://localhost:${port}/api/v1`);
  console.log(`Swagger UI available at http://localhost:${port}/api/docs`);
}

bootstrap();
