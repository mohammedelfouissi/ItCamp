import net from 'node:net';
import type { Readable } from 'node:stream';

export type ScanResult = { clean: true } | { clean: false; signature: string };

const CHUNK = 64 * 1024;

/**
 * Analyse un flux avec clamd (protocole INSTREAM sur TCP). Le fichier n'est jamais écrit sur le disque de l'API.
 * Toute réponse autre que « OK » ou « FOUND » est une erreur : le média n'est jamais considéré sain par défaut.
 */
export function scanStream(
  stream: Readable,
  options: { host: string; port: number; timeoutMs: number },
): Promise<ScanResult> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(options.port, options.host);
    let reply = '';
    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      stream.destroy();
      socket.destroy();
      reject(error);
    };
    socket.setTimeout(options.timeoutMs, () => fail(new Error('clamd : délai dépassé')));
    socket.on('error', fail);
    socket.on('data', (data: Buffer) => (reply += data.toString('utf8')));
    socket.on('end', () => {
      if (settled) return;
      settled = true;
      const text = reply.replace(/\0/g, '').trim();
      if (/^stream: OK$/.test(text)) resolve({ clean: true });
      else {
        const found = /^stream: (.+) FOUND$/.exec(text);
        if (found?.[1]) resolve({ clean: false, signature: found[1].slice(0, 120) });
        else reject(new Error(`clamd : réponse inattendue (${text.slice(0, 120)})`));
      }
    });
    socket.on('connect', () => {
      socket.write('zINSTREAM\0');
      stream.on('data', (chunk: Buffer) => {
        for (let offset = 0; offset < chunk.length; offset += CHUNK) {
          const part = chunk.subarray(offset, offset + CHUNK);
          const size = Buffer.alloc(4);
          size.writeUInt32BE(part.length);
          if (!socket.write(Buffer.concat([size, part]))) {
            stream.pause();
            socket.once('drain', () => stream.resume());
          }
        }
      });
      stream.on('end', () => socket.write(Buffer.alloc(4)));
      stream.on('error', fail);
    });
  });
}
