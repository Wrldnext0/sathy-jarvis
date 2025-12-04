import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ConnectionState, HudState, LogEntry } from '../types';
import { blobToBase64 } from '../services/audioUtils';

interface JarvisHUDProps {
  connectionState: ConnectionState;
  logs: LogEntry[];
  onToggleConnect: () => void;
  onSendVideoFrame: (base64: string) => void;
  onFileUpload: (file: File) => void;
  onSendMessage: (text: string) => void;
  isProcessingFile: boolean;
}

const JarvisHUD: React.FC<JarvisHUDProps> = ({
  connectionState,
  logs,
  onToggleConnect,
  onSendVideoFrame,
  onFileUpload,
  onSendMessage,
  isProcessingFile
}) => {
  const [hudState, setHudState] = useState<HudState>({
    analyzing: false,
    engineeringMode: false,
    temperature: "24°C",
    location: "KTM"
  });
  
  const [isDragging, setIsDragging] = useState(false);
  const [inputMessage, setInputMessage] = useState("");

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const logsEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Auto-scroll logs
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  // Drag & Drop Handlers
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      onFileUpload(file);
    }
  }, [onFileUpload]);

  // Handle manual file selection
  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
          onFileUpload(e.target.files[0]);
      }
  };

  const submitMessage = () => {
      if (!inputMessage.trim()) return;
      onSendMessage(inputMessage);
      setInputMessage("");
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') {
          submitMessage();
      }
  };

  // Camera Setup & Frame Loop
  useEffect(() => {
    let intervalId: number;

    const startCamera = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
            video: { 
                width: { ideal: 1280 },
                height: { ideal: 720 },
                facingMode: "environment"
            } 
        });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (e) {
        console.error("Camera failed", e);
      }
    };

    if (connectionState === ConnectionState.CONNECTED) {
      startCamera();
      
      // Send frames periodically
      intervalId = window.setInterval(() => {
        if (videoRef.current && canvasRef.current) {
          const ctx = canvasRef.current.getContext('2d');
          if (ctx) {
             canvasRef.current.width = videoRef.current.videoWidth;
             canvasRef.current.height = videoRef.current.videoHeight;
             ctx.drawImage(videoRef.current, 0, 0);
             
             canvasRef.current.toBlob(async (blob) => {
                if (blob) {
                    const base64 = await blobToBase64(blob);
                    onSendVideoFrame(base64);
                }
             }, 'image/jpeg', 0.6);
          }
        }
      }, 1000); // 1 FPS to save bandwidth/quota
    } else {
        // Stop tracks if disconnected
        if (videoRef.current && videoRef.current.srcObject) {
            const stream = videoRef.current.srcObject as MediaStream;
            stream.getTracks().forEach(t => t.stop());
        }
    }

    return () => {
      clearInterval(intervalId);
    };
  }, [connectionState, onSendVideoFrame]);

  return (
    <div 
        className="relative w-screen h-screen bg-black overflow-hidden select-none"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
    >
      
      {/* Background Video Layer */}
      <div className="absolute inset-0 z-0">
        <video 
            ref={videoRef} 
            autoPlay 
            playsInline 
            muted 
            className={`w-full h-full object-cover opacity-60 ${hudState.engineeringMode ? 'grayscale contrast-125' : ''}`} 
        />
        <canvas ref={canvasRef} className="hidden" />
        
        {/* Grid Overlay for Engineering Mode */}
        {hudState.engineeringMode && (
             <div className="absolute inset-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-20 pointer-events-none"></div>
        )}
        {hudState.engineeringMode && (
            <div className="absolute inset-0 z-10 opacity-40 pointer-events-none" 
                 style={{backgroundImage: 'linear-gradient(#00f3ff 1px, transparent 1px), linear-gradient(90deg, #00f3ff 1px, transparent 1px)', backgroundSize: '50px 50px'}}>
            </div>
        )}
      </div>

      {/* DRAG & DROP OVERLAY */}
      {isDragging && (
        <div className="absolute inset-0 z-50 bg-[#00111a]/90 backdrop-blur-sm flex items-center justify-center border-4 border-dashed border-[#00f3ff] animate-pulse">
            <div className="text-center">
                <div className="text-6xl text-[#00f3ff] mb-4">📂</div>
                <h2 className="text-4xl font-bold text-[#00f3ff] tracking-widest font-mono">INITIATE DATA UPLOAD</h2>
                <p className="text-[#00f3ff]/70 mt-2 font-mono">RELEASE TO ANALYZE FILE STRUCTURE</p>
            </div>
        </div>
      )}

      {/* PROCESSING OVERLAY */}
      {isProcessingFile && (
          <div className="absolute inset-0 z-50 bg-black/80 flex items-center justify-center pointer-events-none">
              <div className="text-center">
                  <div className="w-24 h-24 border-t-4 border-[#00f3ff] rounded-full animate-spin mb-4 mx-auto"></div>
                  <h2 className="text-2xl font-bold text-[#00f3ff] tracking-widest animate-pulse">ANALYZING FILE DATA...</h2>
                  <p className="text-xs text-[#00f3ff]/50 font-mono mt-2">EXTRACTING INSIGHTS // CLASSIFYING // SUMMARIZING</p>
              </div>
          </div>
      )}

      {/* HUD Overlay Layer */}
      <div className="absolute inset-0 z-20 flex flex-col justify-between p-4 pointer-events-none">
        
        {/* TOP BAR */}
        <div className="flex justify-between items-start pointer-events-auto">
            <div className="border border-[#00f3ff] bg-[#00111a]/80 p-2 backdrop-blur-sm">
                <h1 className="text-2xl font-bold tracking-widest text-[#00f3ff]">SATHY JARVIS</h1>
                <div className="text-xs font-mono text-[#00f3ff]/70">SYS.VERSION 6.5.0 // OMNI_INTERFACE</div>
            </div>
            
            {/* RIGHT SIDE TOP CONTROLS */}
            <div className="flex gap-4">
                 <button 
                    onClick={() => setHudState(prev => ({...prev, engineeringMode: !prev.engineeringMode}))}
                    className={`px-4 py-2 font-mono border ${hudState.engineeringMode ? 'bg-[#00f3ff] text-black' : 'border-[#00f3ff] text-[#00f3ff] bg-black/50'} uppercase text-sm transition-all hover:bg-[#00f3ff]/20`}
                >
                    {hudState.engineeringMode ? 'ENG.VIEW: ON' : 'ENG.VIEW: OFF'}
                </button>
                <div className="border border-[#00f3ff] bg-[#00111a]/80 p-2 text-right min-w-[100px]">
                    <div className="text-xl font-mono">{hudState.temperature}</div>
                    <div className="text-xs text-[#00f3ff]/70">{hudState.location}</div>
                </div>
            </div>
        </div>

        {/* LEFT UPPER UI: FILE UPLOAD BOX */}
        <div className="absolute top-24 left-4 pointer-events-auto">
            <input 
                type="file" 
                ref={fileInputRef} 
                className="hidden" 
                onChange={handleFileInputChange}
            />
            <button 
                onClick={() => fileInputRef.current?.click()}
                className="w-48 h-32 border-2 border-dashed border-[#00f3ff]/50 bg-[#00111a]/60 hover:bg-[#00f3ff]/10 backdrop-blur-sm flex flex-col items-center justify-center group transition-all"
            >
                <div className="text-3xl mb-2 group-hover:scale-110 transition-transform">📂</div>
                <div className="text-[#00f3ff] font-mono text-sm tracking-widest">UPLOAD DATA</div>
                <div className="text-[#00f3ff]/50 text-[10px] mt-1">DRAG & DROP ENABLED</div>
            </button>
        </div>

        {/* UPPER MIDDLE UI: CHAT BOX */}
        <div className="absolute top-24 left-1/2 transform -translate-x-1/2 w-1/3 pointer-events-auto">
             <div className="flex items-center gap-2">
                 <div className="flex-1 relative">
                     <input
                        type="text"
                        value={inputMessage}
                        onChange={(e) => setInputMessage(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder="ENTER COMMAND PROTOCOL..."
                        className="w-full bg-[#00111a]/80 border border-[#00f3ff] text-[#00f3ff] px-4 py-3 font-mono focus:outline-none focus:ring-1 focus:ring-[#00f3ff] placeholder-[#00f3ff]/30 uppercase tracking-widest"
                     />
                     <div className="absolute right-2 top-1/2 -translate-y-1/2 text-[#00f3ff]/50 text-xs animate-pulse">
                         _
                     </div>
                 </div>
                 <button 
                    onClick={submitMessage}
                    className="bg-[#00f3ff]/20 border border-[#00f3ff] text-[#00f3ff] px-4 py-3 font-bold hover:bg-[#00f3ff] hover:text-black transition-all"
                 >
                     SEND
                 </button>
             </div>
        </div>

        {/* CENTER ARC REACTOR / STATUS (Pushed down slightly if needed, but absolute center is fine) */}
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center pointer-events-none mt-12">
            {connectionState === ConnectionState.CONNECTING && (
                 <div className="text-[#00f3ff] animate-pulse font-mono mb-4">INITIALIZING NEURAL LINK...</div>
            )}
            
            <div className={`relative w-48 h-48 rounded-full border-2 border-[#00f3ff]/30 flex items-center justify-center transition-all duration-500 ${connectionState === ConnectionState.CONNECTED ? 'reactor-glow' : ''}`}>
                <div className={`absolute inset-0 border border-[#00f3ff] rounded-full animate-spin-slow opacity-60`}></div>
                <div className={`w-32 h-32 rounded-full border-4 border-[#00f3ff] flex items-center justify-center bg-black/40 backdrop-blur-md`}>
                     <div className={`w-12 h-12 bg-[#00f3ff] rounded-full ${connectionState === ConnectionState.CONNECTED ? 'animate-pulse-fast' : 'opacity-20'}`}></div>
                </div>
            </div>
            
            {(hudState.analyzing || isProcessingFile) && (
                <div className="mt-4 bg-black/80 border border-yellow-400 text-yellow-400 px-4 py-1 font-mono text-sm animate-pulse">
                    ANALYZING NEURAL NETWORK...
                </div>
            )}
        </div>

        {/* BOTTOM BAR */}
        <div className="flex justify-between items-end gap-4 h-1/3">
            
            {/* LOGS PANEL */}
            <div className="w-1/3 h-full border-l-2 border-[#00f3ff] bg-gradient-to-r from-[#00111a]/90 to-transparent p-4 flex flex-col pointer-events-auto">
                <div className="text-xs text-[#00f3ff]/50 mb-2 font-mono uppercase border-b border-[#00f3ff]/30 pb-1">System Logs</div>
                <div className="flex-1 overflow-y-auto font-mono text-sm space-y-2 pr-2">
                    {logs.map((log) => (
                        <div key={log.id} className={`${log.sender === 'JARVIS' ? 'text-[#00f3ff]' : 'text-white/80'} whitespace-pre-wrap`}>
                            <span className="opacity-50 text-xs">[{log.timestamp}]</span>
                            <span className="font-bold ml-2">[{log.sender}]:</span> {log.message}
                        </div>
                    ))}
                    <div ref={logsEndRef} />
                </div>
            </div>

            {/* CONTROLS */}
            <div className="flex flex-col items-end gap-2 pointer-events-auto">
                <button
                    onClick={onToggleConnect}
                    className={`
                        w-64 py-4 px-6 font-bold text-lg tracking-widest uppercase border-2 transition-all
                        ${connectionState === ConnectionState.CONNECTED 
                            ? 'border-red-500 text-red-500 hover:bg-red-500/10 shadow-[0_0_15px_rgba(239,68,68,0.5)]' 
                            : 'border-[#00f3ff] text-[#00f3ff] hover:bg-[#00f3ff]/10 shadow-[0_0_15px_rgba(0,243,255,0.5)]'
                        }
                    `}
                >
                    {connectionState === ConnectionState.CONNECTED 
                        ? 'TERMINATE PROTOCOL' 
                        : 'INITIATE JARVIS'}
                </button>
            </div>
        </div>
      </div>
    </div>
  );
};

export default JarvisHUD;