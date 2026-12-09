import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const require = createRequire(import.meta.url);
const ffmpegPath = require('ffmpeg-static') as string | null;

export interface TranscodedVideo {
  readonly playback: Buffer;
  readonly poster: Buffer;
  readonly width: number | null;
  readonly height: number | null;
  readonly durationMs: number | null;
}

/**
 * Normalises an uploaded video into an H.264/AAC MP4 with a JPEG poster. The
 * platform layer owns temporary files and the bundled binary so API modules
 * never reach the filesystem directly.
 */
export async function transcodeVideo(original: Buffer): Promise<TranscodedVideo> {
  if (!ffmpegPath) throw new Error('The local ffmpeg binary is unavailable');
  const directory = await mkdtemp(path.join(tmpdir(), 'swolo-media-'));
  const input = path.join(directory, 'input');
  const output = path.join(directory, 'playback.mp4');
  const poster = path.join(directory, 'poster.jpg');
  try {
    await writeFile(input, original);
    await run(
      ffmpegPath,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-i',
        input,
        '-vf',
        "scale='min(1280,iw)':-2",
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '24',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-movflags',
        '+faststart',
        output,
      ],
      { timeout: 120_000, maxBuffer: 2_000_000 },
    );
    await run(
      ffmpegPath,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-i',
        input,
        '-frames:v',
        '1',
        '-vf',
        'scale=640:-2',
        '-q:v',
        '3',
        poster,
      ],
      { timeout: 30_000, maxBuffer: 2_000_000 },
    );
    const probe = await run(ffmpegPath, ['-hide_banner', '-i', input], {
      timeout: 15_000,
      maxBuffer: 2_000_000,
    }).catch((error: unknown) => error as { stderr?: string });
    const description = 'stderr' in probe && probe.stderr ? probe.stderr : '';
    const duration = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(description);
    const size = /,\s*(\d{2,5})x(\d{2,5})/.exec(description);
    const durationMs = duration
      ? Math.round(
          (Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])) * 1000,
        )
      : null;
    return {
      playback: await readFile(output),
      poster: await readFile(poster),
      width: size ? Number(size[1]) : null,
      height: size ? Number(size[2]) : null,
      durationMs,
    };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
