export interface HeapNode {
  id: string;
  label: string;
  data: Record<string, string>;
  next?: string;
}

export interface TraceStep {
  step: number;
  line: number;
  frame: string;
  locals: Record<string, string>;
  heap: HeapNode[];
  stdout?: string;
}

export interface TraceResult {
  steps: TraceStep[];
  error?: string;
  fuelExhausted: boolean;
}
