import { runwayTextToSpeech, runwaySpeechEnabled } from '../server/dist/runway/speech.js';

if (!runwaySpeechEnabled()) {
  console.error('Set RUNWAYML_API_SECRET in .env');
  process.exit(1);
}

const { bytes } = await runwayTextToSpeech({
  text: 'Runway speech check.',
  presetId: 'Maya',
  speed: 1,
  format: 'mp3',
});
if (bytes.length < 500) throw new Error(`unexpected audio size ${bytes.length}`);
console.log(`runway speech ok bytes=${bytes.length}`);