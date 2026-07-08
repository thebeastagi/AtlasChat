export type Role = "system" | "user" | "assistant";

export interface Message {
  id: string;
  role: Role;
  content: string;
  reasoning?: string; // OLMo-3-Think <think> trace
  created_at: number;
}

export interface Conversation {
  id: string;
  title: string;
  model: string;
  created_at: number;
  updated_at: number;
  messages: Message[];
}

export interface ModelCard {
  id: string;
  label: string;
  openWeights: string;
  engine: string;
  live: boolean;
}

export function uuid(): string {
  return crypto.randomUUID();
}
