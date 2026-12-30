import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

const SWAGGER_SRS_DESCRIPTION = `
## StaySphere — SRS & ERD Architectural Rules

**Product:** Multi-Tenant PG, Hostel & Rental Management SaaS (PostgreSQL 16 + NestJS)

### 1. Core ERD Decisions
- **Booking = Bed-wise:** Every bed is independently booked and allocated. \`bed_allocations\` enforces exclusion constraint (\`23P01\`) so a bed can never have two overlapping \`ACTIVE\` allocations.
- **Separate Entities:** **Booking** (reservation) ≠ **Stay / Allocation** (actual occupancy) ≠ **Billing / Invoice** (financial obligation).
- **Billing = Dual Scope:** Both **RESIDENT-wise** and **ROOM-wise** billing supported via \`billing_scope\`.
- **Root Owner = Global Access + Audit:** Single logical Root Platform Owner (\`platform_users.is_root = true\`) has global access across all organizations via \`staysphere_platform\` (\`BYPASSRLS\`).

### 2. Multi-Tenant Isolation & PostgreSQL RLS
- All tenant-scoped endpoints require the \`x-tenant-id\` header (Organization UUID).
- Every tenant query runs inside a transaction with \`SET LOCAL ROLE staysphere_app\` and \`app.tenant_id = '<tenant_uuid>'\`.
- \`staysphere_app\` can never read \`users.password_hash\`.
`.trim();

export function configureApp(app: INestApplication): ConfigService {
  const configService = app.get(ConfigService);

  // Security headers & hide framework signature
  const httpAdapter = app.getHttpAdapter();
  const instance = httpAdapter.getInstance?.();
  if (instance?.disable) {
    instance.disable('x-powered-by');
  }
  app.use((_req: any, res: any, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-XSS-Protection', '0');
    next();
  });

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

  // Minimal public root response (no internal paths or version details exposed)
  httpAdapter.get('/', (_req: any, res: any) => {
    res.status(200).json({
      success: true,
      statusCode: 200,
      message: 'StaySphere API is running',
      data: { status: 'ok' },
      errors: null,
    });
  });

  const isVercelProd = process.env.VERCEL_ENV === 'production';
  const isProd =
    configService.get<string>('NODE_ENV') === 'production' &&
    (!process.env.VERCEL || isVercelProd);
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

  return configService;
}
