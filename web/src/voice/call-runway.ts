/** Runway voice call: browser speech recognition + Hermes turns + Runway TTS (no xAI realtime). */
import { sortedRows, useStore } from '../store';
import type { Row } from '@shared/types';
import { voiceApi, type RunwayVoiceSession, type VoiceTurnResult } from './api';
import { createAudioContext, micErrorMessage, openMic } from './audio';
import { useVoice, type Caption } from './call';

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((ev: { results: { length: number; 0: { 0: { transcript: string } } } }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
};

function speechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

let current: RunwayVoiceCall | null = null;

export function startRunwayCall(botId: string, sess: RunwayVoiceSession) {
  if (current && !current.ended) {
    if (current.botId === botId) return;
    current.end();
  }
  current = new RunwayVoiceCall(botId, sess);
  void current.start();
}

export function endRunwayCall() { current?.end(); }

class RunwayVoiceCall {
  ended = false;
  private rec: SpeechRecognitionLike | null = null;
  private stream: MediaStream | null = null;
  private speakLock = false;
  private micCaptureFailed = false;
  private tasks: { seq: number; request: string; since: number; startedBusy: boolean; sawRunning: boolean; awaitingNoted: boolean; doneSince: number | null }[] = [];
  private unsubStore: (() => void) | null = null;
  private checkTimer: ReturnType<typeof setTimeout> | null = null;
  private onUnload = () => { if (this.sess && !this.ended) voiceApi.endBeacon(this.botId, this.sess.callId, this.transcript()); };

  constructor(readonly botId: string, readonly sess: RunwayVoiceSession) {}

  private setV = (p: Partial<ReturnType<typeof useVoice.getState>>) => useVoice.setState(p);

  async start() {
    this.setV({ status: 'connecting', botId: this.botId, callId: null, muted: false, speaking: false, listening: false, thinking: false, working: [], captions: [], error: null, startedAt: null });
    window.addEventListener('pagehide', this.onUnload);
    const SR = speechRecognitionCtor();
    if (!SR) {
      this.end('This browser does not support speech recognition for Runway voice calls. Try Chrome.');
      return;
    }
    try {
      this.stream = await openMic();
    } catch (e) {
      this.end(micErrorMessage(e));
      return;
    }
    try {
      this.setV({ callId: this.sess.callId, status: 'live', startedAt: Date.now() });
      this.watchTranscript();
      await this.runTurn('__greet__');
      this.rec = new SR();
      this.rec.continuous = false;
      this.rec.interimResults = false;
      this.rec.lang = this.sess.language === 'auto' ? 'en-US' : this.sess.language;
      this.rec.onresult = (ev) => {
        const text = ev.results[0][0].transcript?.trim();
        if (text) void this.onUserText(text);
      };
      this.rec.onerror = (ev) => {
        if (ev.error === 'no-speech') this.listenAgain();
        else if (ev.error === 'audio-capture') {
          this.micCaptureFailed = true;
          this.setV({
            listening: false,
            error: 'Could not capture the microphone for speech recognition. Check browser permissions and try again.',
          });
        } else if (ev.error !== 'aborted') console.warn('[voice] recognition', ev.error);
      };
      this.rec.onend = () => {
        if (!this.ended && !this.speakLock && !this.micCaptureFailed) this.listenAgain();
      };
      this.listenAgain();
    } catch (e) {
      this.end((e as Error).message || 'Could not start the call');
    }
  }

  private listenAgain() {
    if (this.ended || this.speakLock || useVoice.getState().muted || !this.rec) return;
    try {
      this.rec.start();
      this.setV({ listening: true });
    } catch { /* already started */ }
  }

  private caption(role: Caption['role'], text: string, final: boolean) {
    const id = `${role}-${Date.now()}`;
    const caps = useVoice.getState().captions;
    if (final) {
      const i = caps.findIndex((c) => c.role === role && !c.final);
      if (i >= 0) {
        const copy = caps.slice();
        copy[i] = { ...copy[i], text, final: true };
        this.setV({ captions: copy });
        return;
      }
    }
    this.setV({ captions: [...caps, { id, role, text, final }].slice(-200) });
  }

  private transcript() {
    return useVoice.getState().captions.filter((c) => c.text.trim()).map((c) => ({ role: c.role, text: c.text.trim() }));
  }

  private async onUserText(text: string) {
    if (this.ended || this.speakLock) return;
    this.setV({ listening: false });
    this.caption('user', text, true);
    await this.runTurn(text);
  }

  private async runTurn(text: string) {
    if (!this.sess || this.ended) return;
    this.speakLock = true;
    this.setV({ thinking: true });
    try {
      const turn: VoiceTurnResult = await voiceApi.turn(this.botId, this.sess.callId, text);
      this.caption('assistant', turn.assistantText, true);
      if (turn.handOffRequest) this.addTask(-1, turn.handOffRequest);
      this.setV({ thinking: false, speaking: true });
      await this.playMp3(turn.audioBase64);
      this.setV({ speaking: false });
      if (turn.endCall) {
        this.end();
        return;
      }
    } catch (e) {
      this.end((e as Error).message || 'Voice turn failed');
      return;
    } finally {
      this.speakLock = false;
    }
    this.listenAgain();
  }

  private async playMp3(b64: string) {
    const ctx = createAudioContext();
    const bin = atob(b64);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    const audio = await ctx.decodeAudioData(buf.buffer.slice(0));
    await new Promise<void>((resolve) => {
      const src = ctx.createBufferSource();
      src.buffer = audio;
      src.connect(ctx.destination);
      src.onended = () => { void ctx.close(); resolve(); };
      src.start();
    });
  }

  private addTask(seq: number, request: string) {
    const live = useStore.getState().live[this.botId];
    this.tasks.push({ seq, request, since: Date.now(), startedBusy: !!live?.isRunning, sawRunning: false, awaitingNoted: false, doneSince: null });
    this.setV({ working: this.tasks.map((t) => ({ seq: t.seq, request: t.request })) });
    this.scheduleCheck(800);
  }

  private watchTranscript() {
    this.unsubStore = useStore.subscribe((s, prev) => {
      if (!this.tasks.length) return;
      if (s.live[this.botId] !== prev.live[this.botId] || s.transcripts[this.botId] !== prev.transcripts[this.botId]) {
        if (s.live[this.botId]?.isRunning) for (const t of this.tasks) t.sawRunning = true;
        this.scheduleCheck(400);
      }
    });
  }

  private scheduleCheck(ms: number) {
    if (this.checkTimer) clearTimeout(this.checkTimer);
    this.checkTimer = setTimeout(() => this.checkTasks(), ms);
  }

  private checkTasks() {
    if (this.ended || !this.tasks.length) return;
    const st = useStore.getState();
    const live = st.live[this.botId];
    const rows = sortedRows(st.transcripts[this.botId]);
    const now = Date.now();
    for (const task of [...this.tasks]) {
      if (live?.isRunning) task.sawRunning = true;
      const after = rows.filter((r) => task.seq > 0 ? r.seq > task.seq : r.createdAt > task.since - 1000);
      const replies = after.filter((r) => r.body.type === 'message' && r.body.role === 'assistant' && !r.body.streaming);
      const finished = !live?.isRunning && (replies.length > 0 || task.sawRunning) && now - task.since > 2000;
      if (!finished) continue;
      this.tasks = this.tasks.filter((t) => t !== task);
      const text = replies.map((r: Row) => (r.body.type === 'message' ? r.body.text : '')).join('\n').trim();
      const note = `[result] The work you handed off just finished. Request: "${task.request}". ${text ? `Reply:\n${text}` : 'No written reply.'}`;
      void this.runTurn(note);
    }
    this.setV({ working: this.tasks.map((t) => ({ seq: t.seq, request: t.request })) });
    if (this.tasks.length) this.scheduleCheck(700);
  }

  end(error?: string) {
    if (this.ended) return;
    this.ended = true;
    window.removeEventListener('pagehide', this.onUnload);
    if (this.checkTimer) clearTimeout(this.checkTimer);
    this.unsubStore?.();
    try { this.rec?.abort(); } catch { /* ignore */ }
    this.stream?.getTracks().forEach((t) => t.stop());
    const transcript = this.transcript();
    if (this.sess) void voiceApi.end(this.botId, this.sess.callId, transcript, error).catch(() => {});
    if (current === this) current = null;
    if (error) {
      this.setV({ status: 'error', error, speaking: false, listening: false, thinking: false, working: [] });
      setTimeout(() => { if (useVoice.getState().status === 'error' && !current) useVoice.setState({ status: 'idle', botId: null, error: null }); }, 6000);
    } else {
      this.setV({ status: 'idle', botId: null, callId: null, speaking: false, listening: false, thinking: false, working: [], startedAt: null });
    }
  }
}