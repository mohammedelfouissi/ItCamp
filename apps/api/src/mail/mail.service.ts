import { Inject, Injectable, Logger } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';
import { type MailLocale, renderMail, type MailTemplate } from './templates';

/**
 * Envoi d'emails transactionnels (Mailpit en développement). Les emails sont en texte brut :
 * aucun contenu fourni par l'utilisateur n'est interprété comme HTML.
 * Phase 4 : l'envoi passera par une file BullMQ (idempotence, reprises).
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.transporter = nodemailer.createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: config.SMTP_SECURE,
      ...(config.SMTP_USER ? { auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD } } : {}),
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
    });
  }

  async send(to: string, template: MailTemplate, locale: MailLocale): Promise<void> {
    const { subject, text } = renderMail(template, locale, this.config.WEB_BASE_URL);
    try {
      await this.transporter.sendMail({ from: this.config.MAIL_FROM, to, subject, text });
    } catch (error) {
      // L'adresse et le contenu (qui peut contenir un jeton) ne sont pas journalisés.
      this.logger.error({ err: error, template: template.kind }, 'Échec d envoi d email');
    }
  }
}
