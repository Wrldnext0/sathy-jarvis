import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { 
  createAudioBlob, 
  decodeAudioData, 
  float32ToInt16PCM, 
  blobToBase64
} from './audioUtils';
import { 
  MODEL_NAME, 
  SYSTEM_INSTRUCTION,
  PCM_SAMPLE_RATE_INPUT,
  PCM_SAMPLE_RATE_OUTPUT
} from '../constants';
import { LogEntry } from '../types';

interface LiveClientEvents {
  onOpen: () => void;
  onClose: () => void;
  onError: (error: Error) => void;
  onAudioData: (audioBuffer: AudioBuffer) => void;
  onLog: (log: LogEntry) => void;
}

export class JarvisLiveClient {
  private ai: GoogleGenAI;
  private sessionPromise: Promise<any> | null = null;
  private audioContext: AudioContext | null = null;
  private inputScriptProcessor: ScriptProcessorNode | null = null;
  private mediaStream: MediaStream | null = null;
  private events: LiveClientEvents;
  private chatHistory: { role: 'user' | 'model', parts: { text: string }[] }[] = [];
  
  // Transcription Buffers
  private currentInputTranscription: string = "";
  private currentOutputTranscription: string = "";

  constructor(apiKey: string, events: LiveClientEvents) {
    this.ai = new GoogleGenAI({ apiKey });
    this.events = events;
  }

  public async connect() {
    try {
      this.audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({
        sampleRate: PCM_SAMPLE_RATE_INPUT,
      });

      this.sessionPromise = this.ai.live.connect({
        model: MODEL_NAME,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Fenrir' } },
          },
          inputAudioTranscription: {}, 
          outputAudioTranscription: {},
        },
        callbacks: {
            onopen: () => {
                this.events.onOpen();
                this.startAudioInput();
            },
            onmessage: async (message: LiveServerMessage) => {
               this.handleServerMessage(message);
            },
            onclose: () => {
                this.events.onClose();
            },
            onerror: (err: any) => {
                let msg = "CONNECTION ERROR";
                if (err instanceof Error) {
                    msg = err.message;
                } else if (typeof err === 'object') {
                    msg = err.message || "WEBSOCKET ERROR";
                } else {
                    msg = String(err);
                }
                this.events.onError(new Error(msg));
            }
        }
      });

      await this.sessionPromise;
    } catch (error: any) {
      this.events.onError(error);
      throw error;
    }
  }

  private async startAudioInput() {
    if (!this.audioContext) return;

    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const source = this.audioContext.createMediaStreamSource(this.mediaStream);
      
      this.inputScriptProcessor = this.audioContext.createScriptProcessor(4096, 1, 1);
      
      this.inputScriptProcessor.onaudioprocess = (e) => {
        if (!this.sessionPromise) return;

        const inputData = e.inputBuffer.getChannelData(0);
        const int16Data = float32ToInt16PCM(inputData);
        const pcmBlob = createAudioBlob(int16Data);

        this.sessionPromise.then((session) => {
            session.sendRealtimeInput({ media: pcmBlob });
        });
      };

      source.connect(this.inputScriptProcessor);
      this.inputScriptProcessor.connect(this.audioContext.destination);
    } catch (err) {
      this.events.onError(new Error("MIC ACCESS DENIED."));
    }
  }

  public async sendVideoFrame(base64Data: string) {
    if (!this.sessionPromise) return;
    
    this.sessionPromise.then(session => {
        session.sendRealtimeInput({
            media: {
                mimeType: 'image/jpeg',
                data: base64Data
            }
        });
    });
  }

  public async sendText(text: string) {
    try {
        this.chatHistory.push({ role: 'user', parts: [{ text }] });

        const result = await this.ai.models.generateContent({
            model: 'gemini-2.5-flash',
            config: {
                 systemInstruction: SYSTEM_INSTRUCTION
            },
            contents: this.chatHistory
        });
        
        const responseText = result.text;
        
        if (responseText) {
            this.chatHistory.push({ role: 'model', parts: [{ text: responseText }] });

            this.events.onLog({
                id: Date.now().toString() + "_jarvis_response",
                timestamp: new Date().toLocaleTimeString(),
                sender: 'JARVIS',
                message: responseText
            });

            await this.speakResponse(responseText);
        }

    } catch (error: any) {
        console.error("Text processing error:", error);
        this.events.onLog({
             id: Date.now().toString() + "_error",
             timestamp: new Date().toLocaleTimeString(),
             sender: 'SYSTEM',
             message: `PROCESSING FAILED: ${error.message}`
        });
    }
  }

  private async speakResponse(text: string) {
      try {
        const response = await this.ai.models.generateContent({
            model: "gemini-2.5-flash-preview-tts",
            contents: [{ parts: [{ text }] }],
            config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                    voiceConfig: {
                        prebuiltVoiceConfig: { voiceName: 'Fenrir' },
                    },
                },
            },
        });

        const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (base64Audio && this.audioContext) {
            const audioBuffer = await decodeAudioData(base64Audio, this.audioContext, PCM_SAMPLE_RATE_OUTPUT);
            this.events.onAudioData(audioBuffer);
        }
      } catch (e) {
          console.error("TTS Error:", e);
      }
  }

  private async handleServerMessage(message: LiveServerMessage) {
    const serverContent = message.serverContent;

    if (serverContent?.modelTurn?.parts?.[0]?.inlineData?.data && this.audioContext) {
      const audioBuffer = await decodeAudioData(serverContent.modelTurn.parts[0].inlineData.data, this.audioContext, PCM_SAMPLE_RATE_OUTPUT);
      this.events.onAudioData(audioBuffer);
    }

    if (serverContent?.outputTranscription?.text) {
        this.currentOutputTranscription += serverContent.outputTranscription.text;
    }
    if (serverContent?.inputTranscription?.text) {
        this.currentInputTranscription += serverContent.inputTranscription.text;
    }

    if (serverContent?.turnComplete) {
       if (this.currentInputTranscription.trim()) {
           this.events.onLog({
             id: Date.now().toString() + "_user_voice",
             timestamp: new Date().toLocaleTimeString(),
             sender: 'USER',
             message: `[VOICE]: ${this.currentInputTranscription}`
           });
           this.currentInputTranscription = "";
       }

       if (this.currentOutputTranscription.trim()) {
           this.events.onLog({
             id: Date.now().toString() + "_jarvis_response",
             timestamp: new Date().toLocaleTimeString(),
             sender: 'JARVIS',
             message: this.currentOutputTranscription
           });
           this.currentOutputTranscription = "";
       }
    }

    if (serverContent?.interrupted) {
        this.currentOutputTranscription = "";
        this.currentInputTranscription = "";
        this.events.onLog({
             id: Date.now().toString() + "_interrupted",
             timestamp: new Date().toLocaleTimeString(),
             sender: 'SYSTEM',
             message: "INTERRUPTED."
        });
    }
  }

  public async disconnect() {
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(track => track.stop());
    }
    if (this.inputScriptProcessor && this.audioContext) {
        this.inputScriptProcessor.disconnect();
        this.inputScriptProcessor = null;
    }
    if (this.audioContext) {
      await this.audioContext.close();
      this.audioContext = null;
    }
    this.sessionPromise = null;
    this.events.onClose();
  }
}