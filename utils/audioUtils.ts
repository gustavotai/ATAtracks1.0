
/**
 * Generates a simple impulse response for convolution reverb.
 */
export const createReverbImpulse = (ctx: BaseAudioContext, duration: number = 2.0, decay: number = 2.0): AudioBuffer => {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * duration;
    const impulse = ctx.createBuffer(2, length, sampleRate);
    const impulseL = impulse.getChannelData(0);
    const impulseR = impulse.getChannelData(1);
  
    for (let i = 0; i < length; i++) {
      const n = i; // simple linear
      // Randomized noise with exponential decay
      const k = Math.pow(1 - n / length, decay);
      impulseL[i] = (Math.random() * 2 - 1) * k;
      impulseR[i] = (Math.random() * 2 - 1) * k;
    }
    return impulse;
  };
  
  /**
   * Helper to unlock audio context on iOS/Android by playing a silent buffer.
   * Must be called inside a user gesture (click/touch).
   */
  export const unlockAudioContext = (ctx: AudioContext) => {
    if (ctx.state === 'suspended') {
      // Create empty buffer
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
      
      // Resume context
      ctx.resume().then(() => {
        console.log('AudioContext resumed via unlock');
      }).catch(err => {
        console.error('Failed to unlock audio context:', err);
      });
    }
  };

  /**
   * Writes a string to a DataView.
   */
  function writeString(view: DataView, offset: number, string: string) {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  }
  
  /**
   * Converts an AudioBuffer to a WAV Blob.
   */
  export const bufferToWav = (buffer: AudioBuffer): Blob => {
    const numOfChan = buffer.numberOfChannels;
    const length = buffer.length * numOfChan * 2 + 44;
    const bufferArray = new ArrayBuffer(length);
    const view = new DataView(bufferArray);
    const channels = [];
    let i;
    let sample;
    let offset = 0;
    let pos = 0;
  
    // write WAVE header
    writeString(view, 0, 'RIFF');
    view.setUint32(4, 36 + buffer.length * numOfChan * 2, true);
    writeString(view, 8, 'WAVE');
    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numOfChan, true);
    view.setUint32(24, buffer.sampleRate, true);
    view.setUint32(28, buffer.sampleRate * 2 * numOfChan, true);
    view.setUint16(32, numOfChan * 2, true);
    view.setUint16(34, 16, true);
    writeString(view, 36, 'data');
    view.setUint32(40, buffer.length * numOfChan * 2, true);
  
    // write interleaved data
    for (i = 0; i < buffer.numberOfChannels; i++) {
      channels.push(buffer.getChannelData(i));
    }
  
    offset = 44;
    while (pos < buffer.length) {
      for (i = 0; i < numOfChan; i++) {
        // clamp
        sample = Math.max(-1, Math.min(1, channels[i][pos]));
        // scale to 16-bit signed integer
        sample = (0.5 + sample < 0 ? sample * 32768 : sample * 32767) | 0;
        view.setInt16(offset, sample, true);
        offset += 2;
      }
      pos++;
    }
  
    return new Blob([view], { type: 'audio/wav' });
  };
