//go:build js && wasm

package main

import (
	"encoding/json"
	"strings"
	"syscall/js"
)

type HeapNode struct {
	ID    string            `json:"id"`
	Label string            `json:"label"`
	Data  map[string]string `json:"data"`
	Next  string            `json:"next,omitempty"`
}

type TraceStep struct {
	Step   int               `json:"step"`
	Line   int               `json:"line"`
	Frame  string            `json:"frame"`
	Locals map[string]string `json:"locals"`
	Heap   []HeapNode        `json:"heap"`
	Stdout string            `json:"stdout,omitempty"`
}

type TraceResult struct {
	Steps         []TraceStep `json:"steps"`
	Error         string      `json:"error,omitempty"`
	FuelExhausted bool        `json:"fuelExhausted"`
}

// runDapTrace is the Go-to-WASM bridge called by the browser Web Worker.
// Currently emits a deterministic line-by-line skeleton trace; in Phase 2,
// swap the body to call the instrumented DAP tree-walking interpreter.
func runDapTrace(_ js.Value, args []js.Value) any {
	source := ""
	if len(args) > 0 {
		source = args[0].String()
	}
	maxSteps := 1000
	if len(args) > 1 && args[1].Type() == js.TypeNumber {
		maxSteps = args[1].Int()
	}

	lines := strings.Split(source, "\n")
	steps := make([]TraceStep, 0, len(lines))
	locals := map[string]string{}
	heap := []HeapNode{}
	fuelExhausted := false

	stepNum := 0
	for idx, raw := range lines {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" || strings.HasPrefix(trimmed, "{{") {
			continue
		}
		if stepNum >= maxSteps {
			fuelExhausted = true
			break
		}
		stepNum++

		if strings.Contains(trimmed, "<-") {
			parts := strings.SplitN(trimmed, "<-", 2)
			lhs := strings.TrimSpace(parts[0])
			rhs := strings.TrimSpace(parts[1])
			locals[lhs] = rhs
		}

		if strings.HasPrefix(trimmed, "allocate(") && strings.HasSuffix(trimmed, ")") {
			name := strings.TrimSuffix(strings.TrimPrefix(trimmed, "allocate("), ")")
			heap = append(heap, HeapNode{
				ID:    "0x" + name,
				Label: name,
				Data:  map[string]string{"info": "uninitialized"},
			})
		}

		localsCopy := make(map[string]string, len(locals))
		for k, v := range locals {
			localsCopy[k] = v
		}
		heapCopy := make([]HeapNode, len(heap))
		copy(heapCopy, heap)

		steps = append(steps, TraceStep{
			Step:   stepNum,
			Line:   idx + 1,
			Frame:  "main",
			Locals: localsCopy,
			Heap:   heapCopy,
		})
	}

	res := TraceResult{
		Steps:         steps,
		FuelExhausted: fuelExhausted,
	}
	out, _ := json.Marshal(res)
	return string(out)
}

func main() {
	js.Global().Set("runDapTrace", js.FuncOf(runDapTrace))
	select {}
}
