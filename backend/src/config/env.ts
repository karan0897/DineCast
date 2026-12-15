import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config();

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 4000),
  databaseUrl:
    process.env.DATABASE_URL ??
    `postgresql://${process.env.PGUSER ?? 'dinecast'}:${process.env.PGPASSWORD ?? 'dinecast_pass'}@${process.env.PGHOST ?? 'localhost'}:${process.env.PGPORT ?? '5432'}/${process.env.PGDATABASE ?? 'dinecast'}`,
  jwtSecret: process.env.JWT_SECRET ?? 'dinecast-dev-jwt-secret-change-in-production-32chars',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  mlServiceUrl: (process.env.ML_SERVICE_URL ?? 'http://localhost:8000').replace(/\/+$/, ''),
  mlTimeoutMs: Number(process.env.ML_TIMEOUT_MS ?? 2500),
  mlCircuitBreakerThreshold: Number(process.env.ML_CIRCUIT_BREAKER_THRESHOLD ?? 3),
  mlCircuitBreakerCooldownMs: Number(process.env.ML_CIRCUIT_BREAKER_COOLDOWN_MS ?? 30000),
  smtpHost: process.env.SMTP_HOST ?? 'smtp.gmail.com',
  smtpPort: Number(process.env.SMTP_PORT ?? 465),
  gmailUser: process.env.GMAIL_USER ?? '',
  gmailAppPassword: (process.env.GMAIL_APP_PASSWORD ?? '').replace(/\s/g, ''),
};
