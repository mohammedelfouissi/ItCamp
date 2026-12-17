import { spawn } from 'node:child_process';

/**
 * Exécute FFmpeg/FFprobe sans shell (arguments en tableau : aucune injection possible par un nom de fichier),
 * avec un délai maximal. Renvoie la sortie standard ; en cas d'échec, la fin de la sortie d'erreur.
 */
export function run(binary: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'], shell: false });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.stdout.on('data', (d: Buffer) => {
      if (stdout.length < 1_000_000) stdout += d.toString('utf8');
    });
    child.stderr.on('data', (d: Buffer) => {
      stderr = (stderr + d.toString('utf8')).slice(-2000);
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout);
      else reject(new Error(`${binary} a échoué (${signal ?? code}) : ${stderr.slice(-400)}`));
    });
  });
}

export interface ProbeResult {
  durationSeconds: number;
  width: number;
  height: number;
  hasAudio: boolean;
  videoCodec: string;
}

export async function probe(ffprobe: string, file: string): Promise<ProbeResult> {
  const out = await run(
    ffprobe,
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration:stream=codec_type,codec_name,width,height',
      '-of',
      'json',
      file,
    ],
    60_000,
  );
  const data = JSON.parse(out) as {
    format?: { duration?: string };
    streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number }[];
  };
  const video = data.streams?.find((s) => s.codec_type === 'video' && s.width && s.height);
  if (!video?.width || !video.height) throw new Error('aucun flux vidéo lisible');
  return {
    durationSeconds: Math.round(Number(data.format?.duration ?? 0)),
    width: video.width,
    height: video.height,
    hasAudio: Boolean(data.streams?.some((s) => s.codec_type === 'audio')),
    videoCodec: video.codec_name ?? 'inconnu',
  };
}
