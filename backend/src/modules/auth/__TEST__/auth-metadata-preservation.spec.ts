import { Test, TestingModule } from '@nestjs/testing';
import { AuthRepository } from '../auth.repository';
import { DatabaseService } from '@/core/database/database.provider';

describe('AuthRepository - metadata preservation', () => {
  let repository: AuthRepository;
  let profileStore: Record<string, Record<string, any>>;

  const issued = (refreshToken: string) => ({
    refreshToken,
    refreshIssuedAt: expect.any(Number),
    sessionClosingAt: null,
  });

  const cleared = {
    refreshToken: null,
    refreshIssuedAt: null,
    sessionClosingAt: null,
  };

  function makeDbMock() {
    profileStore = {
      'acct-1': { educatorId: 'EDU-ABC12345' },
    };

    const profile = {
      findUnique: jest.fn(async ({ where: { account_id } }: any) => {
        const metadata = profileStore[account_id];
        return metadata ? { metadata } : null;
      }),
      update: jest.fn(async ({ where: { account_id }, data }: any) => {
        profileStore[account_id] = data.metadata;
        return { account_id, metadata: data.metadata };
      }),
      upsert: jest.fn(async ({ where: { account_id }, update, create }: any) => {
        if (profileStore[account_id]) {
          profileStore[account_id] = update.metadata;
        } else {
          profileStore[account_id] = create.metadata;
        }
        return { account_id, metadata: profileStore[account_id] };
      }),
    };

    return {
      profile,
      $transaction: jest.fn(async (fn: any) => fn({ profile })),
    };
  }

  beforeEach(async () => {
    const dbMock = makeDbMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthRepository,
        { provide: DatabaseService, useValue: dbMock },
      ],
    }).compile();

    repository = module.get<AuthRepository>(AuthRepository);
  });

  it('saveRefreshToken preserves educatorId already in metadata', async () => {
    await repository.saveRefreshToken('acct-1', 'hashed-token-1');

    expect(profileStore['acct-1']).toEqual({
      educatorId: 'EDU-ABC12345',
      ...issued('hashed-token-1'),
    });
  });

  it('saveRefreshToken called twice (login then token refresh) still preserves educatorId', async () => {
    await repository.saveRefreshToken('acct-1', 'hashed-token-1');
    await repository.saveRefreshToken('acct-1', 'hashed-token-2');

    expect(profileStore['acct-1']).toEqual({
      educatorId: 'EDU-ABC12345',
      ...issued('hashed-token-2'),
    });
  });

  it('clearRefreshToken (logout) preserves educatorId and only nulls the token', async () => {
    await repository.saveRefreshToken('acct-1', 'hashed-token-1');
    await repository.clearRefreshToken('acct-1');

    expect(profileStore['acct-1']).toEqual({
      educatorId: 'EDU-ABC12345',
      ...cleared,
    });
  });

  it('preserves studentId, levelId, and sectionId the same way', async () => {
    const identity = {
      studentId: 'STU-XYZ98765',
      levelId: 'level-1',
      sectionId: 'section-1',
    };
    profileStore['acct-2'] = { ...identity };

    await repository.saveRefreshToken('acct-2', 'hashed-token');
    expect(profileStore['acct-2']).toEqual({
      ...identity,
      ...issued('hashed-token'),
    });

    await repository.clearRefreshToken('acct-2');
    expect(profileStore['acct-2']).toEqual({ ...identity, ...cleared });
  });

  it('saveRefreshToken on a brand-new account (no existing profile) still creates it correctly', async () => {
    delete profileStore['acct-3'];

    await repository.saveRefreshToken('acct-3', 'hashed-token');

    expect(profileStore['acct-3']).toEqual(issued('hashed-token'));
  });
});