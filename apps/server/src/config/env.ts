import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  HOST: z.string().min(1).default('0.0.0.0'),
  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET must be at least 16 characters')
    .default('kingdom-bastion-dev-jwt-secret-change-in-production'),
  JWT_EXPIRES_IN: z.string().min(1).default('30d'),
  DB_PATH: z.string().min(1).default('./data/kingdom-bastion.sqlite'),
  CORS_ORIGIN: z.string().min(1).default('*'),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
});

export type AppEnv = z.infer<typeof envSchema>;

export function loadEnv(overrides: Partial<Record<string, string | undefined>> = {}): AppEnv {
  const merged: Record<string, string | undefined> = {
    ...process.env,
    ...overrides,
  };

  // Treat empty strings as unset so safe defaults apply
  for (const key of Object.keys(merged)) {
    if (merged[key] === '') {
      merged[key] = undefined;
    }
  }

  return envSchema.parse(merged);
}
