import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';

// Managed Postgres plans have a small connection ceiling, and every running
// instance (rolling deploy, local dev against the same DB) opens its own pool.
// Keep each pool small and let idle connections go.
const DEFAULT_POOL_MAX = 5;
const POOL_IDLE_TIMEOUT_MS = 10_000;
const POOL_CONNECT_TIMEOUT_MS = 10_000;

function resolvePoolMax(): number {
  const parsed = Number.parseInt(process.env.DB_POOL_MAX ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_POOL_MAX;
}

@Injectable()
export class DatabaseService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly pool: Pool;

  constructor() {
    const connectionString = process.env.DATABASE_URL;

    // DATABASE_URL is required for the database connection.
    // process.env values are typed as string | undefined, so validate it
    // before using string methods on it.
    if (!connectionString) {
      throw new Error('DATABASE_URL environment variable is required');
    }

    // Keep pg's default TLS verification. For providers with a private CA,
    // trust that CA via NODE_EXTRA_CA_CERTS instead of disabling verification.
    const pool = new Pool({
      connectionString,
      max: resolvePoolMax(),
      idleTimeoutMillis: POOL_IDLE_TIMEOUT_MS,
      connectionTimeoutMillis: POOL_CONNECT_TIMEOUT_MS,
    });

    const adapter = new PrismaPg(pool);

    // Perf Phase 0: env-gated query logging. Off in prod by default so
    // request logs stay quiet; enable in dev/staging with PRISMA_QUERY_LOG=true
    // to measure per-request query counts/durations before/after N+1 fixes.
    const queryLogEnabled = process.env.PRISMA_QUERY_LOG === 'true';

    super({
      adapter,
      log: queryLogEnabled ? ['query', 'warn', 'error'] : ['warn', 'error'],
    });

    this.pool = pool;
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();

    // The driver adapter does not own the pool, so release its connections
    // explicitly. Otherwise a replaced instance keeps its slots until the
    // process dies.
    try {
      await this.pool.end();
    } catch {
      /* pool already closed */
    }
  }
}