module deeptrace-wasm

go 1.22.3

// Phase 2 note:
// Once /home/rafia/Projects/dap exposes an exported pkg/tracer package
// (wrapping internal/lexer, internal/parser, and internal/interpreter),
// add:
//   require dap v0.0.0
//   replace dap => ../../dap
