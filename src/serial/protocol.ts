export interface Outputs {
  led: boolean;
  pump: boolean;
}

export const BAUD_RATE = 9600;
export const HEARTBEAT_MS = 1000;
export const FAILSAFE_MS = 3000;

export function outputCommand(o: Outputs): string {
  return `LED:${o.led ? 1 : 0};PUMP:${o.pump ? 1 : 0}\n`;
}

export function parseArduinoLine(line: string): Outputs | null {
  let data: unknown;
  try {
    data = JSON.parse(line);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const { led, pump } = data as Record<string, unknown>;
  if ((led !== 0 && led !== 1) || (pump !== 0 && pump !== 1)) return null;
  return { led: led === 1, pump: pump === 1 };
}
