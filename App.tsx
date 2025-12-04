import React, { useState, useEffect, useRef } from 'react';
import JarvisHUD from './components/JarvisHUD';
import { JarvisLiveClient } from './services/liveClient';
import { analyzeFile } from './services/fileService';
import { ConnectionState, LogEntry } from './types';

// Safety check for API Key
const API_KEY = process.env.API_KEY;

export default function App() {
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.DISCONNECTED);
  const [isProcessingFile, setIsProcessingFile] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([
    {
      id: 'init',
      timestamp: new Date().toLocaleTimeString(),
      sender: 'SYSTEM',
      message: 'SYSTEM ONLINE. AWAITING COMMAND.',
      type: 'execution'
    }
  ]);

  const clientRef = useRef<JarvisLiveClient | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  
  const addLog = (sender: 'JARVIS' | 'USER' | 'SYSTEM', message: string) => {
    setLogs(prev => [...prev, {
      id: Date.now().toString() + Math.random(),
      timestamp: new Date().toLocaleTimeString(),
      sender,
      message
    }]);
  };
  
  const scheduleAudio = (buffer: AudioBuffer) => {
      if (!audioContextRef.current) return;
      
      const source = audioContextRef.current.createBufferSource();
      source.buffer = buffer;
      source.connect(audioContextRef.current.destination);

      const currentTime = audioContextRef.current.currentTime;
      if (nextStartTimeRef.current < currentTime) {
          nextStartTimeRef.current = currentTime;
      }

      source.start(nextStartTimeRef.current);
      nextStartTimeRef.current += buffer.duration;
  };

  const connectToJarvis = async () => {
      if (!API_KEY) {
        alert("API Key not found.");
        return;
      }

      setConnectionState(ConnectionState.CONNECTING);
      
      // Initialize Audio Context for Playback
      if (!audioContextRef.current) {
          audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({sampleRate: 24000});
      }
      nextStartTimeRef.current = audioContextRef.current.currentTime;

      clientRef.current = new JarvisLiveClient(API_KEY, {
        onOpen: () => {
          setConnectionState(ConnectionState.CONNECTED);
          addLog('SYSTEM', 'LINK ESTABLISHED.');
          addLog('JARVIS', 'ONLINE. READY.');
        },
        onClose: () => {
          setConnectionState(ConnectionState.DISCONNECTED);
          addLog('SYSTEM', 'DISCONNECTED.');
        },
        onError: (err) => {
          console.error(err);
          addLog('SYSTEM', `ERROR: ${err.message}`);
          setConnectionState(ConnectionState.ERROR);
        },
        onAudioData: (buffer) => {
          scheduleAudio(buffer);
        },
        onLog: (log) => {
          setLogs(prev => [...prev, log]);
        }
      });

      try {
          await clientRef.current.connect();
      } catch (e) {
          setConnectionState(ConnectionState.ERROR);
          addLog('SYSTEM', 'CONNECTION FAILED.');
      }
  };

  const disconnectFromJarvis = async () => {
      if (clientRef.current) {
        await clientRef.current.disconnect();
        clientRef.current = null;
      }
      setConnectionState(ConnectionState.DISCONNECTED);
  };

  const handleToggleConnect = async () => {
    if (connectionState === ConnectionState.CONNECTED || connectionState === ConnectionState.CONNECTING) {
      await disconnectFromJarvis();
    } else {
      await connectToJarvis();
    }
  };

  const handleSendVideoFrame = (base64: string) => {
    if (clientRef.current && connectionState === ConnectionState.CONNECTED) {
      clientRef.current.sendVideoFrame(base64);
    }
  };

  const handleSendMessage = async (text: string) => {
      addLog('USER', text);
      
      // Auto-connect if not connected
      if (!clientRef.current || connectionState !== ConnectionState.CONNECTED) {
          addLog('SYSTEM', 'INITIALIZING UPLINK...');
          await connectToJarvis();
      }

      // Check again if connected after attempt
      if (clientRef.current) {
          clientRef.current.sendText(text);
      } else {
          addLog('SYSTEM', 'UPLINK FAILED.');
      }
  };

  const handleFileUpload = async (file: File) => {
    if (!API_KEY) {
        alert("API Key missing.");
        return;
    }

    setIsProcessingFile(true);
    addLog('USER', `UPLOAD: ${file.name}`);
    addLog('SYSTEM', 'SCANNING FILE...');

    try {
        const analysis = await analyzeFile(API_KEY, file);
        addLog('JARVIS', analysis);
    } catch (error) {
        addLog('SYSTEM', 'SCAN FAILED.');
    } finally {
        setIsProcessingFile(false);
    }
  };

  return (
    <JarvisHUD 
      connectionState={connectionState}
      logs={logs}
      onToggleConnect={handleToggleConnect}
      onSendVideoFrame={handleSendVideoFrame}
      onFileUpload={handleFileUpload}
      onSendMessage={handleSendMessage}
      isProcessingFile={isProcessingFile}
    />
  );
}