import { env } from '../../env.js';
import { runwayPresetForVoice, runwaySpeechEnabled, runwayTextToSpeech } from '../../runway/speech.js';

export function runwayPluginEnabled(): boolean {
  return runwaySpeechEnabled() && process.env.TRIBE_PLUGIN_RUNWAY !== '0';
}

export async function agentGenerateSpeech(opts: {
  text: string;
  voice?: string;
  speed?: number;
  language?: string;
}): Promise<{ preset: string; model: string; bytes: number; format: string; audioBase64?: string }> {
  const { bytes, contentType } = await runwayTextToSpeech({
    text: opts.text,
    presetId: opts.voice,
    speed: opts.speed,
    languageCode: opts.language,
    format: 'mp3',
  });
  const preset = runwayPresetForVoice(opts.voice ?? '');
  const out: { preset: string; model: string; bytes: number; format: string; audioBase64?: string } = {
    preset,
    model: env.runwayTtsModel,
    bytes: bytes.length,
    format: contentType,
  };
  if (bytes.length <= 900_000) out.audioBase64 = bytes.toString('base64');
  return out;
}