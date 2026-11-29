import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailService } from './mail.service';
import { MAIL_PROVIDER, MailProvider } from './providers/mail-provider.interface';
import { ResendMailProvider } from './providers/resend-mail.provider';
import { SmtpMailProvider } from './providers/smtp-mail.provider';

@Global()
@Module({
  providers: [
    {
      provide: MAIL_PROVIDER,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): MailProvider => {
        const logger = new Logger('MailModule');
        const type = (
          configService.get<string>('MAIL_PROVIDER') ?? 'resend'
        ).toLowerCase();

        if (type === 'smtp') {
          logger.log('Mail provider: smtp (Gmail / Nodemailer)');
          return new SmtpMailProvider(configService);
        }

        logger.log('Mail provider: resend');
        return new ResendMailProvider(configService);
      },
    },
    MailService,
  ],
  exports: [MailService],
})
export class MailModule {}