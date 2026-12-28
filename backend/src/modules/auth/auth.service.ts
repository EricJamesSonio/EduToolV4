// @/modules/auth/auth.service.ts
import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { AccountStatus, OtpPurpose } from '@prisma/client';

import { AuthRepository } from './auth.repository';
import { LoginDto } from './dto/auth.dto';
import { RegisterDto, VerifyOtpDto, ResendOtpDto } from './dto/register.dto';
import {
  SendAdminRequestOtpDto,
  VerifyAdminRequestOtpDto,
  SubmitAdminRequestDto,
} from './dto/admin-request.dto';
import { AuthTokens, TokenPayload } from './entity/auth.entity';
import {
  AdminRequestSessionClaims,
  RegistrationRequestView,
} from './entity/admin-request-session.entity';
import { comparePassword, hashPassword } from '@/commons/utils/hash.util';
import { generateOtpCode } from '@/commons/utils/random-code.util';
import { MailService } from '@/modules/mail/mail.service';
import { PersonalEmailRegistryService } from '@/commons/services/personal-email-registry.service';

const SESSION_TTL = '2h';
const PERSONAL_EMAIL_IN_USE_MESSAGE =
  'This Gmail is already linked to an account in EduTool.';

// After the user leaves the site, a refresh is only honoured within this
// window (covers page reloads). Later refreshes end the session.
const SESSION_CLOSE_GRACE_MS = 15_000;

// A close signal that arrives right after a refresh is almost certainly the
// old page's unload racing the reloaded page's bootstrap, so it is ignored.
const SESSION_CLOSE_IGNORE_AFTER_REFRESH_MS = 5_000;

@Injectable()
export class AuthService {
  constructor(
    private readonly authRepository: AuthRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly mailService: MailService,
    private readonly personalEmailRegistry: PersonalEmailRegistryService,
  ) {}

  async login(dto: LoginDto): Promise<AuthTokens> {
    const account = await this.authRepository.findAccountByEmail(dto.email);

    if (!account) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordMatch = await comparePassword(dto.password, account.password);
    if (!passwordMatch) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const blockedStatuses: AccountStatus[] = [
      AccountStatus.suspended,
      AccountStatus.dropped,
      AccountStatus.transferred,
      AccountStatus.graduated,
      AccountStatus.pending,
    ];

    if (blockedStatuses.includes(account.status)) {
      throw new ForbiddenException(
        `Account is ${account.status}. Contact your administrator.`,
      );
    }

    return this.generateTokens(
      account.id,
      account.org_id,
      account.role,
      account.email,
    );
  }

  async register(dto: RegisterDto): Promise<{ message: string }> {
    const existing = await this.authRepository.findAccountByEmail(dto.email);
    if (existing) {
      throw new BadRequestException('Email already registered');
    }

    const code = generateOtpCode();

    await this.authRepository.createOtp({
      email: dto.email,
      full_name: dto.fullName,
      code,
      plan: dto.plan ?? null,
      institution_name: dto.institutionName ?? null,
      role: dto.role ?? null,
      student_count: dto.studentCount ?? null,
      programs_departments: dto.programsDepartments ?? null,
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    });

    await this.mailService.sendOtpEmail(dto.email, code);

    return { message: 'Verification code sent to your email' };
  }

  async verifyOtp(dto: VerifyOtpDto): Promise<{ message: string }> {
    const otp = await this.authRepository.findValidOtp(dto.email, dto.code);

    if (!otp) {
      throw new BadRequestException('Invalid or expired verification code');
    }

    if (otp.used_at) {
      throw new BadRequestException('Verification code already used');
    }

    if (new Date() > otp.expires_at) {
      throw new BadRequestException('Verification code has expired');
    }

    await this.authRepository.markOtpUsed(otp.id);

    await this.authRepository.createRegistrationRequest({
      email: dto.email,
      full_name: otp.full_name ?? dto.email,
      plan: otp.plan ?? null,
      institution_name: otp.institution_name ?? null,
      role: otp.role ?? null,
      student_count: otp.student_count ?? null,
      programs_departments: otp.programs_departments ?? null,
    });

    return { message: 'Registration request submitted for review' };
  }

  async resendOtp(dto: ResendOtpDto): Promise<{ message: string }> {
    const code = generateOtpCode();

    await this.authRepository.createOtp({
      email: dto.email,
      code,
      plan: null,
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    });

    await this.mailService.sendOtpEmail(dto.email, code);

    return { message: 'New verification code sent to your email' };
  }

  // --- Enrollment Portal OTP (public applicants) --------------------------
  // Same OTP write + send path as org registration, distinguished by
  // `purpose` + `org_id` so an applicant OTP can never satisfy an
  // org-registration verification (and vice versa).

  async sendEnrollmentOtp(
    email: string,
    orgId: string,
  ): Promise<{ message: string }> {
    const code = generateOtpCode();

    await this.authRepository.createOtp({
      email,
      code,
      plan: null,
      purpose: OtpPurpose.enrollment_verification,
      org_id: orgId,
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    });

    await this.mailService.sendOtpEmail(email, code);

    return { message: 'Verification code sent to your email' };
  }

  async verifyEnrollmentOtp(
    email: string,
    code: string,
    orgId: string,
  ): Promise<void> {
    const otp = await this.authRepository.findValidOtp(email, code, {
      purpose: OtpPurpose.enrollment_verification,
      orgId,
    });

    if (!otp) {
      throw new BadRequestException('Invalid or expired verification code');
    }

    if (otp.used_at) {
      throw new BadRequestException('Verification code already used');
    }

    if (new Date() > otp.expires_at) {
      throw new BadRequestException('Verification code has expired');
    }

    await this.authRepository.markOtpUsed(otp.id);
  }

  // --- Admin Request (public applicant side) ------------------------------
  // Lifts the existing org-registration OTP flow (same OtpPurpose.org_registration
  // mechanism) up to the Enrollment Portal's UX standard: personal-Gmail
  // lookup, a time-limited session, and per-field revision flagging.

  /**
   * Blocks re-application once the personal Gmail has already produced an
   * approved account. Detection is record-based (the RegistrationRequest row or
   * the Profile.personal_email), NOT the login email - admins can change the
   * generated login Gmail later, so we must track by the original record.
   */
  private async assertPersonalEmailNotAlreadyApproved(email: string) {
    const request =
      await this.authRepository.findRegistrationRequestByEmail(email);
    if (request?.status === 'approved') {
      throw new BadRequestException('You already have an approved account.');
    }

    const account =
      await this.authRepository.findAdminAccountByPersonalEmail(email);
    if (account) {
      throw new BadRequestException('You already have an approved account.');
    }
  }

  async sendAdminRequestOtp(
    dto: SendAdminRequestOtpDto,
  ): Promise<{ message: string }> {
    const code = generateOtpCode();

    await this.authRepository.createOtp({
      email: dto.email,
      code,
      plan: null,
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    });

    await this.mailService.sendOtpEmail(dto.email, code);

    return { message: 'Verification code sent to your email' };
  }

  async verifyAdminRequestOtp(
    dto: VerifyAdminRequestOtpDto,
  ): Promise<
    | { blocked: true; message: string }
    | {
        token: string;
        mode: 'edit' | 'create';
        request?: RegistrationRequestView;
      }
  > {
    const otp = await this.authRepository.findValidOtp(dto.email, dto.code);

    if (!otp) {
      throw new BadRequestException('Invalid or expired verification code');
    }

    if (otp.used_at) {
      throw new BadRequestException('Verification code already used');
    }

    if (new Date() > otp.expires_at) {
      throw new BadRequestException('Verification code has expired');
    }

    await this.authRepository.markOtpUsed(otp.id);

    // Global check across all accounts (not just admins) - blocks before any
    // session is issued or any existing application data is returned.
    if (await this.personalEmailRegistry.isPersonalEmailInUse(dto.email)) {
      return { blocked: true, message: PERSONAL_EMAIL_IN_USE_MESSAGE };
    }

    const existing = await this.authRepository.findRegistrationRequestByEmail(
      dto.email,
    );

    const session: AdminRequestSessionClaims = {
      type: 'admin-request',
      email: dto.email,
      requestId: existing?.id ?? null,
    };

    const token = this.jwtService.sign(session, { expiresIn: SESSION_TTL });

    return {
      token,
      mode: existing ? 'edit' : 'create',
      ...(existing ? { request: this.serializeRequest(existing) } : {}),
    };
  }

  async getAdminRequestMe(session: AdminRequestSessionClaims): Promise<{
    request: RegistrationRequestView | null;
  }> {
    if (!session.requestId) {
      return { request: null };
    }

    const request = await this.authRepository.findRegistrationRequestById(
      session.requestId,
    );

    return { request: request ? this.serializeRequest(request) : null };
  }

  async submitAdminRequest(
    session: AdminRequestSessionClaims,
    dto: SubmitAdminRequestDto,
  ): Promise<{ request: RegistrationRequestView }> {
    await this.assertPersonalEmailNotAlreadyApproved(session.email);

    const request = await this.authRepository.submitRegistrationRequest({
      email: session.email,
      full_name: dto.full_name,
      plan: dto.plan ?? null,
      institution_name: dto.institution_name ?? null,
      role: dto.role ?? null,
      student_count: dto.student_count ?? null,
      programs_departments: dto.programs_departments ?? null,
    });

    return { request: this.serializeRequest(request) };
  }

  private serializeRequest(request: any): RegistrationRequestView {
    return {
      id: request.id,
      email: request.email,
      full_name: request.full_name,
      plan: request.plan,
      institution_name: request.institution_name,
      role: request.role,
      student_count: request.student_count,
      programs_departments: request.programs_departments,
      status: request.status,
      revision_notes: (request.revision_notes ?? null) as Record<
        string,
        string
      > | null,
      reviewed_by: request.reviewed_by,
      reviewed_at: request.reviewed_at,
      created_at: request.created_at,
      updated_at: request.updated_at,
    };
  }

  async refresh(incomingRefreshToken: string): Promise<AuthTokens> {
    let accountId: string;
    try {
      // Was jwtService.decode() - decode() does NOT check the signature or
      // expiry, so a tampered or expired refresh token would still parse
      // here and only get caught later by the hash comparison. verify()
      // rejects it immediately and distinguishes "expired" from "invalid".
      const payload = this.jwtService.verify<TokenPayload>(
        incomingRefreshToken,
        {
          secret: this.configService.get<string>('jwt.secret'),
          algorithms: ['HS256'],
        },
      );
      if (!payload?.sub) throw new Error('Missing sub claim');
      accountId = payload.sub;
    } catch (err) {
      if (err?.name === 'TokenExpiredError') {
        throw new UnauthorizedException('Refresh token expired');
      }
      throw new UnauthorizedException('Invalid refresh token');
    }

    const session = await this.authRepository.getRefreshSession(accountId);
    if (!session.hash) {
      throw new UnauthorizedException('No active session');
    }

    const isValid = await comparePassword(incomingRefreshToken, session.hash);
    if (!isValid) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // The user left the site earlier. A quick refresh (reload) is fine and
    // generateTokens() below clears the marker; a late one ends the session.
    if (
      session.closingAt &&
      Date.now() - session.closingAt > SESSION_CLOSE_GRACE_MS
    ) {
      await this.authRepository.clearRefreshToken(accountId);
      throw new UnauthorizedException('Session ended');
    }

    const account = await this.authRepository.findAccountById(accountId);
    if (!account) {
      throw new UnauthorizedException('Account not found');
    }

    return this.generateTokens(
      account.id,
      account.org_id,
      account.role,
      account.email,
    );
  }

  /**
   * Called when the browser reports the page is being left. Never throws:
   * it is a best-effort signal and must not leak whether a token was valid.
   */
  async markSessionClosing(incomingRefreshToken: string): Promise<void> {
    let accountId: string;
    try {
      const payload = this.jwtService.verify<TokenPayload>(
        incomingRefreshToken,
        {
          secret: this.configService.get<string>('jwt.secret'),
          algorithms: ['HS256'],
        },
      );
      if (!payload?.sub) return;
      accountId = payload.sub;
    } catch {
      return;
    }

    const session = await this.authRepository.getRefreshSession(accountId);
    if (!session.hash) return;

    const isValid = await comparePassword(incomingRefreshToken, session.hash);
    if (!isValid) return;

    if (
      session.issuedAt &&
      Date.now() - session.issuedAt < SESSION_CLOSE_IGNORE_AFTER_REFRESH_MS
    ) {
      return;
    }

    await this.authRepository.markSessionClosing(
      accountId,
      Date.now(),
      session.hash,
    );
  }

  async logout(accountId: string): Promise<void> {
    await this.authRepository.clearRefreshToken(accountId);
  }

  async getMe(accountId: string) {
    const account = await this.authRepository.findAccountById(accountId);

    if (!account) {
      throw new UnauthorizedException('Account not found');
    }

    // studentId / educatorId are not dedicated columns - both the Student and
    // Educator repositories stash their system-generated ID inside
    // profile.metadata (see StudentRepository.create / EducatorRepository.create).
    // Pull them out here, scoped to the account's actual role, so the frontend
    // gets a clean typed field instead of having to dig through raw metadata.
    const metadata = (account.profile?.metadata ?? null) as Record<
      string,
      unknown
    > | null;

    const studentId =
      account.role === 'student' &&
      metadata &&
      typeof metadata.studentId === 'string'
        ? metadata.studentId
        : null;

    const educatorId =
      account.role === 'educator' &&
      metadata &&
      typeof metadata.educatorId === 'string'
        ? metadata.educatorId
        : null;

    return {
      id: account.id,
      orgId: account.org_id,
      role: account.role,
      email: account.email,
      status: account.status,
      fullName: account.profile?.full_name ?? null,
      metadata: account.profile?.metadata ?? null,
      createdAt: account.created_at,
      personalEmail: account.profile?.personal_email ?? null,
      profileImage: account.profile?.profile_image ?? null,
      isRegistrar: account.is_registrar ?? false,
      studentId,
      educatorId,
    };
  }

  private async generateTokens(
    accountId: string,
    org_id: string | null,
    role: any,
    email: string,
  ): Promise<AuthTokens> {
    const payload: TokenPayload = {
      sub: accountId,
      org_id,
      role,
      email,
    };

    const accessToken = this.jwtService.sign(payload, {
      expiresIn: (this.configService.get<string>('jwt.expiresIn') ??
        '1h') as JwtSignOptions['expiresIn'],
    });

    const refreshToken = this.jwtService.sign(payload, {
      secret: this.configService.get<string>('jwt.secret'),
      expiresIn: '7d',
    });

    const hashedRefreshToken = await hashPassword(refreshToken);
    await this.authRepository.saveRefreshToken(accountId, hashedRefreshToken);

    return { accessToken, refreshToken };
  }
}