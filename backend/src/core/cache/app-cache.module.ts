// src/core/cache/app-cache.module.ts
import { Module } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { Keyv } from 'keyv';
import { AppCacheService } from './app-cache.service';

class BoundedMap<K, V> extends Map<K, V> {
  constructor(private readonly maxSize: number) {
    super();
  }

  override get(key: K): V | undefined {
    const value = super.get(key);
    if (value === undefined) return value;
    super.delete(key);
    super.set(key, value);
    return value;
  }

  override set(key: K, value: V): this {
    if (super.has(key)) super.delete(key);
    super.set(key, value);
    while (this.size > this.maxSize) {
      const oldest = this.keys().next().value;
      if (oldest === undefined) break;
      super.delete(oldest);
    }
    return this;
  }
}

@Module({
  imports: [
    CacheModule.register({
      // In-memory Keyv store, bounded so a large org cannot grow the heap
      // without limit; per-entry TTLs set at call sites.
      // Redis swap (needs REDIS_URL + infra decision): replace `stores` here —
      // AppCacheService API stays unchanged. See TICK-INFRA-007 handoff.
      stores: [new Keyv({ store: new BoundedMap<string, unknown>(2000) })],
      isGlobal: true,
    }),
  ],
  providers: [AppCacheService],
  exports: [AppCacheService],
})
export class AppCacheModule {}
