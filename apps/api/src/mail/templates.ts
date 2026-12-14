export type MailLocale = 'fr' | 'en' | 'ar';

export type MailTemplate =
  | { kind: 'verify-email'; token: string }
  | { kind: 'account-exists' }
  | { kind: 'password-reset'; token: string }
  | { kind: 'password-changed' }
  | { kind: 'mfa-changed'; enabled: boolean };

interface Rendered {
  subject: string;
  text: string;
}

type Dictionary = Record<
  MailTemplate['kind'],
  (t: MailTemplate, link: (p: string) => string) => Rendered
>;

const FR: Dictionary = {
  'verify-email': (t, link) => ({
    subject: 'ItCamp — Confirmez votre adresse email',
    text: `Bienvenue sur ItCamp.\n\nConfirmez votre adresse en ouvrant ce lien (valable 24 heures) :\n${link(`/verify-email?token=${tokenOf(t)}`)}\n\nSi vous n'êtes pas à l'origine de cette inscription, ignorez ce message.`,
  }),
  'account-exists': (_t, link) => ({
    subject: 'ItCamp — Tentative d’inscription',
    text: `Une inscription a été demandée avec votre adresse, mais un compte existe déjà.\n\nMot de passe oublié ? ${link('/forgot-password')}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message.`,
  }),
  'password-reset': (t, link) => ({
    subject: 'ItCamp — Réinitialisation du mot de passe',
    text: `Pour choisir un nouveau mot de passe, ouvrez ce lien (valable 30 minutes, usage unique) :\n${link(`/reset-password?token=${tokenOf(t)}`)}\n\nSi vous n'avez rien demandé, ignorez ce message : votre mot de passe reste inchangé.`,
  }),
  'password-changed': () => ({
    subject: 'ItCamp — Mot de passe modifié',
    text: `Le mot de passe de votre compte vient d'être modifié et vos autres sessions ont été fermées.\n\nSi vous n'êtes pas à l'origine de ce changement, réinitialisez immédiatement votre mot de passe.`,
  }),
  'mfa-changed': (t) => ({
    subject: 'ItCamp — Authentification à deux facteurs',
    text: `L'authentification à deux facteurs a été ${mfaEnabled(t) ? 'activée' : 'désactivée'} sur votre compte.\n\nSi vous n'êtes pas à l'origine de ce changement, sécurisez votre compte immédiatement.`,
  }),
};

const EN: Dictionary = {
  'verify-email': (t, link) => ({
    subject: 'ItCamp — Confirm your email address',
    text: `Welcome to ItCamp.\n\nConfirm your address by opening this link (valid for 24 hours):\n${link(`/verify-email?token=${tokenOf(t)}`)}\n\nIf you did not sign up, ignore this message.`,
  }),
  'account-exists': (_t, link) => ({
    subject: 'ItCamp — Sign-up attempt',
    text: `Someone tried to sign up with your address, but an account already exists.\n\nForgot your password? ${link('/forgot-password')}\n\nIf this was not you, ignore this message.`,
  }),
  'password-reset': (t, link) => ({
    subject: 'ItCamp — Password reset',
    text: `To choose a new password, open this link (valid for 30 minutes, single use):\n${link(`/reset-password?token=${tokenOf(t)}`)}\n\nIf you did not request this, ignore this message: your password is unchanged.`,
  }),
  'password-changed': () => ({
    subject: 'ItCamp — Password changed',
    text: `Your account password was just changed and your other sessions were signed out.\n\nIf this was not you, reset your password immediately.`,
  }),
  'mfa-changed': (t) => ({
    subject: 'ItCamp — Two-factor authentication',
    text: `Two-factor authentication was ${mfaEnabled(t) ? 'enabled' : 'disabled'} on your account.\n\nIf this was not you, secure your account immediately.`,
  }),
};

const AR: Dictionary = {
  'verify-email': (t, link) => ({
    subject: 'ItCamp — تأكيد عنوان البريد الإلكتروني',
    text: `مرحبًا بك في ItCamp.\n\nأكّد عنوانك بفتح هذا الرابط (صالح لمدة 24 ساعة):\n${link(`/verify-email?token=${tokenOf(t)}`)}\n\nإذا لم تقم بالتسجيل، تجاهل هذه الرسالة.`,
  }),
  'account-exists': (_t, link) => ({
    subject: 'ItCamp — محاولة تسجيل',
    text: `طُلب تسجيل باستخدام عنوانك، لكن الحساب موجود بالفعل.\n\nنسيت كلمة المرور؟ ${link('/forgot-password')}\n\nإذا لم تكن أنت، تجاهل هذه الرسالة.`,
  }),
  'password-reset': (t, link) => ({
    subject: 'ItCamp — إعادة تعيين كلمة المرور',
    text: `لاختيار كلمة مرور جديدة، افتح هذا الرابط (صالح لمدة 30 دقيقة، لاستخدام واحد):\n${link(`/reset-password?token=${tokenOf(t)}`)}\n\nإذا لم تطلب ذلك، تجاهل هذه الرسالة.`,
  }),
  'password-changed': () => ({
    subject: 'ItCamp — تم تغيير كلمة المرور',
    text: `تم للتو تغيير كلمة مرور حسابك وتسجيل الخروج من جلساتك الأخرى.\n\nإذا لم تكن أنت، أعد تعيين كلمة المرور فورًا.`,
  }),
  'mfa-changed': (t) => ({
    subject: 'ItCamp — المصادقة الثنائية',
    text: `تم ${mfaEnabled(t) ? 'تفعيل' : 'تعطيل'} المصادقة الثنائية على حسابك.\n\nإذا لم تكن أنت، قم بتأمين حسابك فورًا.`,
  }),
};

const DICTIONARIES: Record<MailLocale, Dictionary> = { fr: FR, en: EN, ar: AR };

function tokenOf(t: MailTemplate): string {
  return 'token' in t ? encodeURIComponent(t.token) : '';
}

function mfaEnabled(t: MailTemplate): boolean {
  return t.kind === 'mfa-changed' && t.enabled;
}

export function renderMail(
  template: MailTemplate,
  locale: MailLocale,
  webBaseUrl: string,
): Rendered {
  const base = webBaseUrl.replace(/\/+$/, '');
  const link = (path: string): string => `${base}/${locale}${path}`;
  return DICTIONARIES[locale][template.kind](template, link);
}
