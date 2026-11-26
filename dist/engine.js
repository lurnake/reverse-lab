const clips = {
  idle: new URL('./audio/engine-idle.wav', import.meta.url),
  load: new URL('./audio/engine-load.wav', import.meta.url),
};

async function loadRecording(context, url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url.pathname} (${response.status}).`);
  return context.decodeAudioData(await response.arrayBuffer());
}

function createVoice(context, buffer, output) {
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const volume = context.createGain();
  volume.gain.value = 0;
  source.connect(volume).connect(output);
  return { source, volume };
}

export function createEngineSound() {
  let context;
  let filter;
  let master;
  let voices;
  let loading = false;
  let enabled = true;
  let lastUpdate = -Infinity;

  function unlock() {
    const Audio = window.AudioContext ?? window.webkitAudioContext;
    if (!Audio || !enabled) return;
    if (!context) {
      context = new Audio();
      filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 920;
      filter.Q.value = .7;
      master = context.createGain();
      master.gain.value = 0;
      filter.connect(master).connect(context.destination);
    }
    if (context.state === 'suspended') context.resume().catch(() => {});
    if (voices || loading) return;

    loading = true;
    Promise.all([loadRecording(context, clips.idle), loadRecording(context, clips.load)])
      .then(([idleRecording, drivingRecording]) => {
        const idle = createVoice(context, idleRecording, filter);
        const load = createVoice(context, drivingRecording, filter);
        const start = context.currentTime;
        idle.source.start(start);
        load.source.start(start);
        voices = { idle, load };
      })
      .catch(error => console.warn('Could not start the engine recordings.', error))
      .finally(() => { loading = false; });
  }

  return {
    unlock,
    setEnabled(value) {
      enabled = value;
      if (enabled) unlock();
      else if (context) master.gain.setTargetAtTime(0, context.currentTime, .045);
    },
    update(drive, input, force = false) {
      if (!voices || context.state !== 'running') return;
      const time = context.currentTime;
      if (!force && time - lastUpdate < .025) return;
      lastUpdate = time;

      const rolling = Math.min(Math.abs(drive.speed) / 3.55, 1);
      const demand = Number(input.forward) - Number(input.reverse);
      const underLoad = !drive.complete && !input.brake && demand !== 0
        && demand !== drive.blockedDirection && demand * drive.speed >= 0;
      const loadMix = underLoad ? Math.min(.30 + rolling * 1.05, 1) : rolling * .45;
      const blend = loadMix * Math.PI / 2;
      const transition = underLoad ? .13 : .2;
      voices.idle.volume.gain.setTargetAtTime(Math.cos(blend), time, transition);
      voices.load.volume.gain.setTargetAtTime(Math.sin(blend), time, transition);
      voices.idle.source.playbackRate.setTargetAtTime(1 + rolling * .14, time, transition);
      voices.load.source.playbackRate.setTargetAtTime(.76 + rolling * .36 + (underLoad ? .08 : 0), time, transition);
      filter.frequency.setTargetAtTime(890 + loadMix * 700, time, .17);
      const level = enabled && !document.hidden ? .22 + loadMix * .10 : 0;
      master.gain.setTargetAtTime(level, time, .08);
    },
  };
}
