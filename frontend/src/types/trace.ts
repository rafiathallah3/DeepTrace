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
  action?: string;
  detail?: string;
  locals: Record<string, string>;
  localTypes?: Record<string, string>;
  heap: HeapNode[];
  stdout: string;
}

export interface TraceResult {
  steps: TraceStep[];
  error?: string;
  errorLine?: number;
  errorType?: "undeclared_variable" | "infinite_loop" | "runtime_error" | string;
  fuelExhausted: boolean;
}
