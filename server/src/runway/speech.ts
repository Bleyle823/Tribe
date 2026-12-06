import { env } from '../env.js';

const BASE = 'https://api.dev.runwayml.com';
const VERSION = '2024-11-06';

export const RUNWAY_TTS_PRESETS = [
  'Maya', 'Arjun', 'Serene', 'Bernard', 'Billy', 'Mark', 'Clint', 'Mabel', 'Chad', 'Leslie',
  'Eleanor', 'Elias', 'Elliot', 'Grungle', 'Brodie', 'Sandra', 'Kirk', 'Kylie', 'Lara', 'Lisa',
  'Malachi', 'Marlene', 'Martin', 'Miriam', 'Monster', 'Paula', 'Pip', 'Rusty', 'Ragnar', 'Xylar',
  'Maggie', 'Jack', 'Katie', 'Noah', 'James', 'Rina', 'Ella', 'Mariah', 'Frank', 'Claudia', 'Niki',
  'Vincent', 'Kendrick', 'Myrna', 'Tom', 'Wanda', 'Benjamin', 'Kiana', 'Rachel',
] as const;

const PRESET_SET = new Set<string>(RUNWAY_TTS_PRESETS);

/** Map xAI-style voice ids (luna, rex) to Runway preset names when possible. */
export function runwayPresetForVoice(voiceId: string): string {
  const raw = String(voiceId ?? '').trim();
  if (!raw) return env.runwayTtsPreset;
  if (PRESET_SET.has(raw)) return raw;
  const titled = raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
  if (PRESET_SET.has(titled)) return titled;
  const hit = RUNWAY_TTS_PRESETS.find((p) => p.toLowerCase() === raw.toLowerCase());
  return hit ?? env.runwayTtsPreset;
}

export function runwaySpeechEnabled(): boolean {
  return Boolean(env.runwayApiSecret);
}

function headers() {
  return {
    Authorization: `Bearer ${env.runwayApiSecret}`,
    'X-Runway-Version': VERSION,
    'Content-Type': 'application/json',
  };
}

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

type Task = { id: string; status: string; output?: string[]; failure?: string };

async function getTask(id: string): Promise<Task> {
  const r = await fetch(`${BASE}/v1/tasks/${id}`, { headers: headers(), signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`Runway task ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return (await r.json()) as Task;
}

async function waitForOutput(taskId: string, maxMs = 120_000): Promise<string> {
  const started = Date.now();
  let delay = 2000;
  while (Date.now() - started < maxMs) {
    const t = await getTask(taskId);
    if (t.status === 'SUCCEEDED' && t.output?.[0]) return t.output[0];
    if (t.status === 'FAILED' || t.status === 'CANCELLED') {
      throw new Error(t.failure ?? `Runway task ${t.status}`);
    }
    await sleep(delay);
    delay = Math.min(delay + 500, 6000);
  }
  throw new Error('Runway speech task timed out');
}

export type RunwaySpeechOpts = {
  text: string;
  presetId?: string;
  speed?: number;
  languageCode?: string;
  format?: 'mp3' | 'wav';
  sampleRate?: number;
};

/** Text-to-speech via Runway Dev API (eleven_v4 default; seed_audio when configured). */
export async function runwayTextToSpeech(opts: RunwaySpeechOpts): Promise<{ bytes: Buffer; contentType: string }> {
  if (!runwaySpeechEnabled()) throw new Error('RUNWAYML_API_SECRET is not set');
  const text = String(opts.text ?? '').trim().slice(0, 5000);
  if (!text) throw new Error('empty text');
  const presetId = runwayPresetForVoice(opts.presetId ?? '');
  const speed = Math.min(1.2, Math.max(0.7, Number(opts.speed ?? 1) || 1));
  const model = env.runwayTtsModel;

  let body: Record<string, unknown>;
  if (model === 'seed_audio') {
    body = {
      model: 'seed_audio',
      promptText: text,
      speechRate: Math.round((speed - 1) * 100),
      sampleRate: opts.sampleRate ?? 24_000,
      outputFormat: opts.format === 'wav' ? 'wav' : 'mp3',
    };
  } else if (model === 'eleven_v3') {
    body = {
      model: 'eleven_v3',
      promptText: text,
      voice: { type: 'runway-preset', presetId },
      speed,
      useSpeakerBoost: env.runwayTtsSpeakerBoost,
      ...(opts.languageCode && opts.languageCode !== 'auto' ? { languageCode: opts.languageCode.slice(0, 16) } : {}),
    };
  } else {
    body = {
      model: model === 'eleven_v4_turbo' ? 'eleven_v4_turbo' : 'eleven_v4',
      promptText: text,
      voice: { type: 'runway-preset', presetId },
      speed,
      useSpeakerBoost: env.runwayTtsSpeakerBoost,
      ...(opts.languageCode && opts.languageCode !== 'auto' ? { languageCode: opts.languageCode.slice(0, 16) } : {}),
    };
  }

  const create = await fetch(`${BASE}/v1/text_to_speech`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45_000),
  });
  if (!create.ok) throw new Error(`Runway TTS ${create.status}: ${(await create.text()).slice(0, 400)}`);
  const { id } = (await create.json()) as { id: string };
  const url = await waitForOutput(id);
  const audio = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!audio.ok) throw new Error(`Runway audio download ${audio.status}`);
  const contentType = audio.headers.get('content-type') ?? (opts.format === 'wav' ? 'audio/wav' : 'audio/mpeg');
  return { bytes: Buffer.from(await audio.arrayBuffer()), contentType };
}