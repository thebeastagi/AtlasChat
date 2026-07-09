export type Role = "system" | "user" | "assistant";

export interface Message {
  id: string;
  role: Role;
  content: string;
  reasoning?: string; // OLMo-3-Think <think> trace / ASI:One plan
  target?: string; // which backend produced this ("atlas" | "agentverse")
  created_at: number;
}

export interface Conversation {
  id: string;
  title: string;
  model: string;
  target?: string; // "atlas" (default) | "agentverse"
  created_at: number;
  updated_at: number;
  messages: Message[];
}

export interface Target {
  id: string; // "atlas" | "agentverse"
  label: string;
  kind: string; // "private" | "external"
  sovereign: boolean;
  live: boolean;
  engine: string;
  note?: string;
  openWeights?: string;
}

export interface ModelCard {
  id: string;
  label: string;
  openWeights: string;
  engine: string;
  live: boolean;
  targets?: Target[];
}

export function uuid(): string {
  return crypto.randomUUID();
}
