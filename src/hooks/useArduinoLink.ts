import { useCallback, useEffect, useRef, useState } from 'react';
import { BAUD_RATE, HEARTBEAT_MS, outputCommand, parseArduinoLine, type Outputs } from '../serial/protocol';
import type { SerialState } from '../types';

const MAX_LOGS = 20;

export interface ArduinoLink {
  serial: SerialState;
  logs: string[];
  hardware: Outputs | null;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
}

export function useArduinoLink(outputs: Outputs): ArduinoLink {
  const isSupported = typeof navigator !== 'undefined' && 'serial' in navigator;
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string>();
  const [lastPacket, setLastPacket] = useState<string>();
  const [logs, setLogs] = useState<string[]>([]);
  const [hardware, setHardware] = useState<Outputs | null>(null);

  const portRef = useRef<any>(null);
  const readerRef = useRef<any>(null);
  const writerRef = useRef<any>(null);
  const readableClosedRef = useRef<Promise<void> | null>(null);
  const outputsRef = useRef(outputs);
  outputsRef.current = outputs;

  const send = useCallback(async () => {
    const writer = writerRef.current;
    if (!writer) return;
    try {
      await writer.write(new TextEncoder().encode(outputCommand(outputsRef.current)));
    } catch (err: any) {
      setError(err.message || 'Không gửi được lệnh xuống Arduino');
    }
  }, []);

  useEffect(() => {
    if (connected) send();
  }, [connected, outputs.led, outputs.pump, send]);

  useEffect(() => {
    if (!connected) return;
    const id = setInterval(send, HEARTBEAT_MS);
    return () => clearInterval(id);
  }, [connected, send]);

  const closePort = useCallback(async () => {
    const reader = readerRef.current;
    const writer = writerRef.current;
    const port = portRef.current;
    portRef.current = null;
    readerRef.current = null;
    writerRef.current = null;
    setConnected(false);
    setHardware(null);
    if (reader) {
      await reader.cancel();
      // pipeTo rejects once the reader is cancelled; that is how the port's readable gets unlocked
      await readableClosedRef.current?.catch(() => {});
    }
    if (writer) await writer.close();
    if (port) await port.close();
  }, []);

  const connect = useCallback(async () => {
    if (!isSupported) {
      setError('Trình duyệt không hỗ trợ Web Serial. Hãy mở bằng Google Chrome hoặc Microsoft Edge trên máy tính.');
      return;
    }
    let port: any;
    try {
      port = await (navigator as any).serial.requestPort();
    } catch (err: any) {
      if (err.name !== 'NotFoundError') setError(err.message || 'Không chọn được cổng Serial');
      return;
    }
    try {
      setError(undefined);
      await port.open({ baudRate: BAUD_RATE });
      portRef.current = port;
      writerRef.current = port.writable.getWriter();
      const decoder = new TextDecoderStream();
      readableClosedRef.current = port.readable.pipeTo(decoder.writable);
      const reader = decoder.readable.getReader();
      readerRef.current = reader;
      setConnected(true);

      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const raw of lines) {
          const line = raw.trim();
          if (!line) continue;
          setLastPacket(line);
          setLogs((prev) => [line, ...prev.slice(0, MAX_LOGS - 1)]);
          const status = parseArduinoLine(line);
          if (status) setHardware(status);
        }
      }
    } catch (err: any) {
      setError(err.message || 'Mất kết nối với Arduino');
      await closePort();
    }
  }, [isSupported, closePort]);

  const disconnect = useCallback(async () => {
    try {
      await closePort();
    } catch (err: any) {
      setError(err.message || 'Lỗi khi đóng cổng Serial');
    }
  }, [closePort]);

  return {
    serial: { isSupported, connected, portName: connected ? `Arduino USB (${BAUD_RATE} baud)` : undefined, error, lastPacket, baudRate: BAUD_RATE },
    logs,
    hardware,
    connect,
    disconnect,
  };
}
