import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import QRCode from 'qrcode';

export interface CertificatePdfInput {
  holderName: string;
  courseTitle: string;
  issuedAt: Date;
  publicCode: string;
  verifyUrl: string;
  revoked: boolean;
}

/** Les polices standard PDF ne couvrent que WinAnsi : tout autre caractère est remplacé (titre de cours). */
function winAnsi(text: string): string {
  return [...text.normalize('NFC')]
    .map((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      if (code >= 0x20 && code <= 0x7e) return ch;
      if (code >= 0xa0 && code <= 0xff) return ch;
      if (ch === '’' || ch === '‘') return "'";
      if (ch === '“' || ch === '”') return '"';
      if (ch === '–' || ch === '—') return '-';
      if (ch === '…') return '...';
      if (ch === 'œ') return 'oe';
      if (ch === 'Œ') return 'OE';
      return '?';
    })
    .join('');
}

/**
 * Certificat PDF (FR-CERT-1) : A4 paysage, polices standard (aucun fichier externe), QR code vectoriel vers la
 * page publique de vérification. Mention explicite d'un certificat interne non accrédité (PROJECT_SPEC A8).
 */
export async function renderCertificatePdf(input: CertificatePdfInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(winAnsi(`Certificat ItCamp - ${input.courseTitle}`));
  pdf.setProducer('ItCamp');
  pdf.setCreator('ItCamp');
  const page = pdf.addPage([842, 595]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.06, 0.09, 0.16);
  const accent = rgb(0.06, 0.46, 0.43);
  const muted = rgb(0.35, 0.38, 0.45);

  page.drawRectangle({
    x: 24,
    y: 24,
    width: 794,
    height: 547,
    borderColor: accent,
    borderWidth: 3,
  });
  const centered = (text: string, y: number, size: number, font = regular, color = ink) => {
    const safe = winAnsi(text);
    const width = font.widthOfTextAtSize(safe, size);
    page.drawText(safe, { x: (842 - width) / 2, y, size, font, color });
  };
  const fit = (text: string, max: number, font: typeof regular, maxWidth: number) => {
    let size = max;
    while (size > 12 && font.widthOfTextAtSize(winAnsi(text), size) > maxWidth) size -= 1;
    return size;
  };

  centered('ItCamp', 505, 20, bold, accent);
  centered('CERTIFICAT DE RÉUSSITE', 455, 30, bold);
  centered('Ce certificat atteste que', 405, 14, regular, muted);
  centered(input.holderName, 365, fit(input.holderName, 30, bold, 700), bold);
  centered('a suivi avec succès le cours', 325, 14, regular, muted);
  centered(input.courseTitle, 285, fit(input.courseTitle, 22, bold, 700), bold);
  const date = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(
    input.issuedAt,
  );
  centered(`Délivré le ${date}`, 245, 13, regular, muted);
  if (input.revoked) centered('CERTIFICAT RÉVOQUÉ', 205, 22, bold, rgb(0.7, 0.1, 0.1));

  // QR code vectoriel (modules dessinés un par un, aucune image).
  const qr = QRCode.create(input.verifyUrl, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const box = 110;
  const cell = box / size;
  const x0 = 680;
  const y0 = 60;
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (qr.modules.get(row, col)) {
        page.drawRectangle({
          x: x0 + col * cell,
          y: y0 + (size - 1 - row) * cell,
          width: cell,
          height: cell,
          color: ink,
        });
      }
    }
  }
  page.drawText(winAnsi(`Identifiant : ${input.publicCode}`), {
    x: 60,
    y: 110,
    size: 11,
    font: bold,
    color: ink,
  });
  page.drawText(winAnsi(`Vérification : ${input.verifyUrl}`), {
    x: 60,
    y: 92,
    size: 9,
    font: regular,
    color: muted,
  });
  page.drawText(
    winAnsi(
      'Certificat interne délivré par la plateforme ItCamp. Ce document n’est pas un diplôme ni une',
    ),
    { x: 60, y: 70, size: 9, font: regular, color: muted },
  );
  page.drawText(winAnsi('certification officiellement accréditée.'), {
    x: 60,
    y: 58,
    size: 9,
    font: regular,
    color: muted,
  });
  return pdf.save();
}
