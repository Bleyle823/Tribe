import { engineFor } from '../engine.js';
import { runwayPresetForVoice, runwayTextToSpeech } from '../runway/speech.js';
import type { VoiceCallRecord } from '../types.js';

const SAMPLE_RATE = 24_000;

type Json = Record<string, unknown>;

export type VoiceTurnResult = {
  assistantText: string;
  audioBase64: string;
  audioFormat: 'audio/mpeg';
  endCall: boolean;
  handOffRequest?: string;
};

function extractOutput(body: any): { text: string; calls: { id: string; name: string; arguments: string }[] } {
  const calls: { id: string; name: string; arguments: string }[] = [];
  let text = '';
  for (const item of body?.output ?? []) {
    if (item?.type === 'message') {
      for (const c of item.content ?? []) {
        if (c?.type === 'output_text' && typeof c.text === 'string') text += c.text;
      }
    }
    if (item?.type === 'function_call') {
      calls.push({
        id: String(item.call_id ?? item.id ?? ''),
        name: String(item.name ?? ''),
        arguments: typeof item.arguments === 'string' ? item.arguments : JSON.stringify(item.arguments ?? {}),
      });
    }
  }
  if (!text && typeof body?.output_text === 'string') text = body.output_text;
  return { text: text.trim(), calls };
}

export async function hermesVoiceStep(opts: {
  botId: string;
  bot: any;
  key: string;
  url: string;
  instructions: string;
  conversation: string;
  input: Json[];
  tools: unknown[];
}): Promise<{ text: string; calls: { id: string; name: string; arguments: string }[] }> {
  const res = await fetch(`${opts.url}/v1/responses`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(opts.key ? { authorization: `Bearer ${opts.key}` } : {}) },
    body: JSON.stringify({
      model: opts.bot.model || 'hermes-agent',
      ...(opts.bot.provider ? { provider: opts.bot.provider } : {}),
      instructions: opts.instructions,
      input: opts.input,
      tools: opts.tools,
      conversation: opts.conversation,
      stream: false,
      store: true,
    }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error(`Hermes voice turn failed (${res.status}): ${(await res.text()).slice(0, 400)}`);
  return extractOutput(await res.json());
}

export async function runwayVoiceTurn(opts: {
  botId: string;
  bot: any;
  userId: string;
  callId: string;
  userText: string;
  voice: string;
  speed: number;
  language: string;
  instructions: string;
  runTool: (name: string, args: Json) => Promise<string>;
  tools: unknown[];
}): Promise<VoiceTurnResult> {
  const engine = await engineFor(opts.botId);
  const conv = `tribe-voice-${opts.callId}`;
  let input: Json[] = [];
  if (opts.userText === '__greet__') {
    input = [{ role: 'user', content: [{ type: 'input_text', text: 'The user just joined the voice call. Greet them briefly in one or two sentences, then wait for them to speak.' }] }];
  } else if (opts.userText.startsWith('[result]')) {
    input = [{ role: 'user', content: [{ type: 'input_text', text: `${opts.userText}\n\n(Automatic note from your text agent, not spoken by the user. Tell them the outcome now, briefly.)` }] }];
  } else {
    input = [{ role: 'user', content: [{ type: 'input_text', text: opts.userText }] }];
  }

  let endCall = false;
  let handOffRequest: string | undefined;
  for (let round = 0; round < 5; round++) {
    const step = await hermesVoiceStep({
      botId: opts.botId,
      bot: opts.bot,
      key: engine.key,
      url: engine.url,
      instructions: opts.instructions,
      conversation: conv,
      input,
      tools: round === 0 ? opts.tools : [],
    });
    if (step.calls.length) {
      const outputs: Json[] = [];
      for (const c of step.calls) {
        let args: Json = {};
        try { args = JSON.parse(c.arguments); } catch { /* ignore */ }
        if (c.name === 'hang_up') endCall = true;
        if (c.name === 'hand_off') handOffRequest = String(args.request ?? '').trim() || handOffRequest;
        const out = c.name === 'hang_up' ? 'Ending the call.' : await opts.runTool(c.name, args);
        outputs.push({ type: 'function_call_output', call_id: c.id, output: out });
      }
      input = outputs;
      if (endCall) break;
      continue;
    }
    const speak = step.text || (endCall ? 'Goodbye.' : 'I’m here. What can I help with?');
    const { bytes } = await runwayTextToSpeech({
      text: speak,
      presetId: runwayPresetForVoice(opts.voice),
      speed: opts.speed,
      languageCode: opts.language,
      format: 'mp3',
      sampleRate: SAMPLE_RATE,
    });
    return {
      assistantText: speak,
      audioBase64: bytes.toString('base64'),
      audioFormat: 'audio/mpeg',
      endCall,
      handOffRequest,
    };
  }
  const fallback = endCall ? 'Goodbye.' : 'One moment.';
  const { bytes } = await runwayTextToSpeech({
    text: fallback,
    presetId: runwayPresetForVoice(opts.voice),
    speed: opts.speed,
    languageCode: opts.language,
    format: 'mp3',
  });
  return { assistantText: fallback, audioBase64: bytes.toString('base64'), audioFormat: 'audio/mpeg', endCall, handOffRequest };
}

export type ActiveCallCtx = { id: string; botId: string; userId: string; startedAt: number; startSeq: number; tasks: string[] };

export function callRecordFromActive(call: ActiveCallCtx, phase: VoiceCallRecord['phase']): VoiceCallRecord {
  return { id: call.id, phase, tasks: call.tasks };
}