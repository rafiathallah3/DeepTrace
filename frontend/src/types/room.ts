export interface RoomSummary {
  invite_code: string;
  title: string;
  topic: string;
  host_name: string;
  module_id: string | null;
  active_step: number;
  connected_peers: number;
  created_at: string;
}

export interface RoomMember {
  id: string;
  name: string;
  isAnonymous: boolean;
  color: string;
}

export interface StepRef {
  stepIdx: number;
  line: number;
}

export interface ChatMessage {
  id: string;
  kind: "user" | "system";
  senderId?: string;
  senderName?: string;
  isAnonymous?: boolean;
  color?: string;
  text: string;
  stepRef?: StepRef | null;
  timestamp: string;
}

export interface RoomMeta {
  title: string;
  topic: string;
  hostName: string;
}
