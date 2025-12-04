// Decodes Base64 string to Uint8Array
function decodeBase64(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

// Encodes Uint8Array to Base64
function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

// Convert Float32 audio data (from Web Audio API) to Int16 PCM (for Gemini)
export function float32ToInt16PCM(float32Data: Float32Array): Int16Array {
  const int16 = new Int16Array(float32Data.length);
  for (let i = 0; i < float32Data.length; i++) {
    // Clamp values between -1 and 1
    const s = Math.max(-1, Math.min(1, float32Data[i]));
    // Convert to 16-bit integer
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
  }
  return int16;
}

// Create Blob for sending to Gemini
export function createAudioBlob(int16Data: Int16Array): { data: string; mimeType: string } {
  const uint8Data = new Uint8Array(int16Data.buffer);
  return {
    data: encodeBase64(uint8Data),
    mimeType: 'audio/pcm;rate=16000',
  };
}

// Decode Raw PCM data from Gemini to AudioBuffer for playback
export async function decodeAudioData(
  base64Data: string,
  audioContext: AudioContext,
  sampleRate: number = 24000
): Promise<AudioBuffer> {
  const uint8Data = decodeBase64(base64Data);
  const int16Data = new Int16Array(uint8Data.buffer);
  
  const buffer = audioContext.createBuffer(1, int16Data.length, sampleRate);
  const channelData = buffer.getChannelData(0);
  
  for (let i = 0; i < int16Data.length; i++) {
    // Convert Int16 back to Float32
    channelData[i] = int16Data[i] / 32768.0;
  }
  
  return buffer;
}

// Helper to convert blob to base64 for images
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, _) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      // Remove data url prefix (e.g. "data:image/jpeg;base64,")
      resolve(result.split(',')[1]);
    };
    reader.readAsDataURL(blob);
  });
}