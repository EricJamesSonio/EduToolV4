import fs from "fs";
import path from "path";

export interface FlowState {
  adminEmail?: string;
  adminPassword?: string;
  orgName?: string;
  extension?: string;
}

const file = path.join(__dirname, ".data", "state.json");

export function readState(): FlowState {
  if (!fs.existsSync(file)) return {};
  return JSON.parse(fs.readFileSync(file, "utf8")) as FlowState;
}

export function saveState(patch: FlowState): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ ...readState(), ...patch }, null, 2));
}

export function resetState(): void {
  fs.rmSync(file, { force: true });
}

export function need(key: keyof FlowState, stepId: string): string {
  const value = readState()[key];
  if (!value) throw new Error(`Missing ${key}. Run step ${stepId} first.`);
  return value;
}