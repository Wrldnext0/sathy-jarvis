export enum ConnectionState {
  DISCONNECTED = 'DISCONNECTED',
  CONNECTING = 'CONNECTING',
  CONNECTED = 'CONNECTED',
  ERROR = 'ERROR'
}

export interface LogEntry {
  id: string;
  timestamp: string;
  sender: 'JARVIS' | 'USER' | 'SYSTEM';
  message: string;
  type?: 'vision' | 'search' | 'execution' | 'error';
}

export interface HudState {
  analyzing: boolean;
  engineeringMode: boolean;
  temperature: string;
  location: string;
}

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, any>;
}