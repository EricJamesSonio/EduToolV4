import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service';
import { GmailApiMailProvider } from './providers/gmail-api-mail.provider';
import { MAIL_PROVIDER } from './providers/mail-provider.interface';

@Global()
@Module({
  providers: [
    { provide: MAIL_PROVIDER, useClass: GmailApiMailProvider },
    MailService,
  ],
  exports: [MailService],
})
export class MailModule {}