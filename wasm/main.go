//go:build js && wasm

package main

import (
	"encoding/json"
	"fmt"
	"strconv"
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
	Step       int               `json:"step"`
	Line       int               `json:"line"`
	Frame      string            `json:"frame"`
	Action     string            `json:"action,omitempty"`
	Detail     string            `json:"detail,omitempty"`
	Locals     map[string]string `json:"locals"`
	LocalTypes map[string]string `json:"localTypes"`
	Heap       []HeapNode        `json:"heap"`
	Stdout     string            `json:"stdout"`
}

type TraceResult struct {
	Steps         []TraceStep `json:"steps"`
	Error         string      `json:"error,omitempty"`
	ErrorLine     int         `json:"errorLine,omitempty"`
	ErrorType     string      `json:"errorType,omitempty"`
	FuelExhausted bool        `json:"fuelExhausted"`
}

type Val struct {
	Kind string // "uninit", "int", "str", "bool", "ptr", "arr"
	Int  int
	Str  string
	Bool bool
	Ptr  string
	Arr  []int
}

func (v Val) Format() string {
	switch v.Kind {
	case "uninit":
		return "null"
	case "int":
		return strconv.Itoa(v.Int)
	case "bool":
		if v.Bool {
			return "true"
		}
		return "false"
	case "ptr":
		if v.Ptr == "" {
			return "NIL"
		}
		return v.Ptr
	case "arr":
		parts := make([]string, len(v.Arr))
		for i, n := range v.Arr {
			parts[i] = strconv.Itoa(n)
		}
		return "[" + strings.Join(parts, ", ") + "]"
	default:
		return v.Str
	}
}

type FuncDef struct {
	Name       string
	Params     []string
	ParamTypes map[string]string
	StartLine  int
	EndLine    int
}

type VM struct {
	lines         []string
	maxSteps      int
	steps         []TraceStep
	fuelExhausted bool
	errMsg        string
	errLine       int
	errType       string
	heapOrder     []string
	heap          map[string]*HeapNode
	nextAddr      int
	stdout        strings.Builder
	funcs         map[string]*FuncDef
	hasDictionary bool
}

func newVM(source string, maxSteps int) *VM {
	return &VM{
		lines:    strings.Split(source, "\n"),
		maxSteps: maxSteps,
		heap:     map[string]*HeapNode{},
		nextAddr: 0x100,
		funcs:    map[string]*FuncDef{},
	}
}

func (vm *VM) fail(line int, errType, msg string) {
	if vm.errMsg == "" {
		vm.errMsg = msg
		vm.errLine = line + 1
		vm.errType = errType
	}
}

func (vm *VM) stopped() bool {
	return vm.fuelExhausted || vm.errMsg != ""
}

func (vm *VM) snapshot(line int, frame, action, detail string, env map[string]Val, types map[string]string) bool {
	if vm.errMsg != "" {
		return false
	}
	if len(vm.steps) >= vm.maxSteps {
		vm.fuelExhausted = true
		vm.errType = "infinite_loop"
		vm.errLine = line + 1
		vm.errMsg = fmt.Sprintf("Execution halted at %d-step fuel cap (possible infinite loop near line %d).", vm.maxSteps, line+1)
		return false
	}
	locals := make(map[string]string, len(env))
	for k, v := range env {
		locals[k] = v.Format()
	}
	localTypes := make(map[string]string, len(types))
	for k, t := range types {
		localTypes[k] = t
	}
	heapSnap := make([]HeapNode, 0, len(vm.heapOrder))
	for _, id := range vm.heapOrder {
		node := vm.heap[id]
		dataCopy := make(map[string]string, len(node.Data))
		for k, v := range node.Data {
			dataCopy[k] = v
		}
		heapSnap = append(heapSnap, HeapNode{
			ID:    node.ID,
			Label: node.Label,
			Data:  dataCopy,
			Next:  node.Next,
		})
	}
	vm.steps = append(vm.steps, TraceStep{
		Step:       len(vm.steps) + 1,
		Line:       line + 1,
		Frame:      frame,
		Action:     action,
		Detail:     detail,
		Locals:     locals,
		LocalTypes: localTypes,
		Heap:       heapSnap,
		Stdout:     vm.stdout.String(),
	})
	return true
}

func (vm *VM) parseFunctions() {
	for i := 0; i < len(vm.lines); i++ {
		t := strings.TrimSpace(vm.lines[i])
		if strings.HasPrefix(t, "function ") {
			rest := strings.TrimPrefix(t, "function ")
			openIdx := strings.Index(rest, "(")
			closeIdx := strings.Index(rest, ")")
			if openIdx == -1 || closeIdx == -1 {
				continue
			}
			name := strings.TrimSpace(rest[:openIdx])
			paramStr := strings.TrimSpace(rest[openIdx+1 : closeIdx])
			var params []string
			paramTypes := map[string]string{}
			if paramStr != "" {
				for _, p := range strings.Split(paramStr, ",") {
					parts := strings.SplitN(p, ":", 2)
					pName := strings.TrimSpace(parts[0])
					pType := "integer"
					if len(parts) == 2 {
						pType = strings.TrimSpace(parts[1])
					}
					if pName != "" {
						params = append(params, pName)
						paramTypes[pName] = pType
					}
				}
			}
			end := i + 1
			for end < len(vm.lines) && strings.TrimSpace(vm.lines[end]) != "endfunction" {
				end++
			}
			bodyStart := i + 1
			for bodyStart < end {
				bt := strings.TrimSpace(vm.lines[bodyStart])
				if bt == "algorithm" || bt == "algoritma" {
					bodyStart++
					break
				}
				bodyStart++
			}
			if bodyStart >= end {
				bodyStart = i + 1
			}
			vm.funcs[name] = &FuncDef{
				Name:       name,
				Params:     params,
				ParamTypes: paramTypes,
				StartLine:  bodyStart,
				EndLine:    end,
			}
			i = end
		}
	}
}

func (vm *VM) parseMainDictionary() (map[string]Val, map[string]string, int) {
	env := map[string]Val{}
	types := map[string]string{}
	dictLine := -1
	inFunc := false
	inDict := false

	for i, raw := range vm.lines {
		t := strings.TrimSpace(raw)
		if strings.HasPrefix(t, "function ") {
			inFunc = true
			continue
		}
		if t == "endfunction" {
			inFunc = false
			continue
		}
		if inFunc {
			continue
		}
		if t == "dictionary" || t == "kamus" {
			inDict = true
			vm.hasDictionary = true
			dictLine = i
			continue
		}
		if t == "algorithm" || t == "algoritma" {
			break
		}
		if inDict && t != "" && !strings.HasPrefix(t, "{{") {
			if strings.Contains(t, ":") {
				parts := strings.SplitN(t, ":", 2)
				namesPart := parts[0]
				typePart := strings.TrimSpace(parts[1])
				var added []string
				for _, rawName := range strings.Split(namesPart, ",") {
					vName := strings.TrimSpace(rawName)
					if vName == "" {
						continue
					}
					types[vName] = typePart
					env[vName] = Val{Kind: "uninit"}
					added = append(added, vName)
				}
				if len(added) > 0 {
					vm.snapshot(i, "main", "init", fmt.Sprintf("Declare %s : %s (null)", strings.Join(added, ", "), typePart), env, types)
				}
			}
		}
	}
	return env, types, dictLine
}

func isValidIdent(s string) bool {
	if s == "" {
		return false
	}
	for i, r := range s {
		if i == 0 {
			if !((r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || r == '_') {
				return false
			}
		} else {
			if !((r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_') {
				return false
			}
		}
	}
	return true
}

func (vm *VM) checkDeclared(line int, name string, env map[string]Val, frame string) bool {
	if !vm.hasDictionary || frame != "main" {
		return true
	}
	if _, ok := env[name]; !ok {
		vm.fail(line, "undeclared_variable", fmt.Sprintf("Variable '%s' is not declared in dictionary/kamus (line %d).", name, line+1))
		return false
	}
	return true
}

func (vm *VM) evalExpr(line int, expr string, env map[string]Val, types map[string]string, frame string) Val {
	if vm.stopped() {
		return Val{}
	}
	expr = strings.TrimSpace(expr)
	if expr == "" {
		return Val{Kind: "int", Int: 0}
	}
	if expr == "NIL" || expr == "nil" {
		return Val{Kind: "ptr", Ptr: "NIL"}
	}
	if expr == "true" {
		return Val{Kind: "bool", Bool: true}
	}
	if expr == "false" {
		return Val{Kind: "bool", Bool: false}
	}
	if len(expr) >= 2 && expr[0] == '"' && expr[len(expr)-1] == '"' {
		return Val{Kind: "str", Str: expr[1 : len(expr)-1]}
	}
	if n, err := strconv.Atoi(expr); err == nil {
		return Val{Kind: "int", Int: n}
	}

	if strings.HasPrefix(expr, "[") && strings.HasSuffix(expr, "]") {
		inner := strings.TrimSpace(expr[1 : len(expr)-1])
		var arr []int
		if inner != "" {
			for _, part := range strings.Split(inner, ",") {
				v := vm.evalExpr(line, part, env, types, frame)
				arr = append(arr, v.Int)
			}
		}
		return Val{Kind: "arr", Arr: arr}
	}

	for _, op := range []string{"!=", "<=", ">=", "==", "<", ">"} {
		if idx := findTopLevelOp(expr, op); idx != -1 {
			l := vm.evalExpr(line, expr[:idx], env, types, frame)
			r := vm.evalExpr(line, expr[idx+len(op):], env, types, frame)
			if l.Kind == "ptr" || r.Kind == "ptr" {
				lp, rp := l.Format(), r.Format()
				if op == "==" {
					return Val{Kind: "bool", Bool: lp == rp}
				}
				if op == "!=" {
					return Val{Kind: "bool", Bool: lp != rp}
				}
			}
			var res bool
			switch op {
			case "==":
				res = l.Int == r.Int
			case "!=":
				res = l.Int != r.Int
			case "<=":
				res = l.Int <= r.Int
			case ">=":
				res = l.Int >= r.Int
			case "<":
				res = l.Int < r.Int
			case ">":
				res = l.Int > r.Int
			}
			return Val{Kind: "bool", Bool: res}
		}
	}

	for _, op := range []string{"+", "-"} {
		if idx := findTopLevelOpRight(expr, op); idx > 0 {
			l := vm.evalExpr(line, expr[:idx], env, types, frame)
			r := vm.evalExpr(line, expr[idx+1:], env, types, frame)
			if op == "+" {
				return Val{Kind: "int", Int: l.Int + r.Int}
			}
			return Val{Kind: "int", Int: l.Int - r.Int}
		}
	}

	for _, op := range []string{"*", "/", "div", "mod"} {
		if idx := findTopLevelOpRight(expr, op); idx > 0 {
			l := vm.evalExpr(line, expr[:idx], env, types, frame)
			r := vm.evalExpr(line, expr[idx+len(op):], env, types, frame)
			switch op {
			case "*":
				return Val{Kind: "int", Int: l.Int * r.Int}
			case "/", "div":
				if r.Int == 0 {
					return Val{Kind: "int", Int: 0}
				}
				return Val{Kind: "int", Int: l.Int / r.Int}
			case "mod":
				if r.Int == 0 {
					return Val{Kind: "int", Int: 0}
				}
				return Val{Kind: "int", Int: l.Int % r.Int}
			}
		}
	}

	if strings.HasPrefix(expr, "(") && strings.HasSuffix(expr, ")") {
		return vm.evalExpr(line, expr[1:len(expr)-1], env, types, frame)
	}

	if strings.Contains(expr, "->") {
		parts := strings.SplitN(expr, "->", 2)
		ptrVar := strings.TrimSpace(parts[0])
		field := strings.TrimSpace(parts[1])
		if !vm.checkDeclared(line, ptrVar, env, frame) {
			return Val{}
		}
		if pv, ok := env[ptrVar]; ok && pv.Kind == "ptr" {
			if node, exists := vm.heap[pv.Ptr]; exists {
				if field == "next" {
					if node.Next == "" {
						return Val{Kind: "ptr", Ptr: "NIL"}
					}
					return Val{Kind: "ptr", Ptr: node.Next}
				}
				if raw, ok := node.Data[field]; ok {
					if n, err := strconv.Atoi(raw); err == nil {
						return Val{Kind: "int", Int: n}
					}
					return Val{Kind: "str", Str: raw}
				}
			}
		}
		return Val{Kind: "ptr", Ptr: "NIL"}
	}

	if open := strings.Index(expr, "["); open > 0 && strings.HasSuffix(expr, "]") {
		arrName := strings.TrimSpace(expr[:open])
		if !vm.checkDeclared(line, arrName, env, frame) {
			return Val{}
		}
		idxVal := vm.evalExpr(line, expr[open+1:len(expr)-1], env, types, frame)
		if av, ok := env[arrName]; ok && av.Kind == "arr" {
			if idxVal.Int >= 0 && idxVal.Int < len(av.Arr) {
				return Val{Kind: "int", Int: av.Arr[idxVal.Int]}
			}
		}
		return Val{Kind: "int", Int: 0}
	}

	if open := strings.Index(expr, "("); open > 0 && strings.HasSuffix(expr, ")") {
		fnName := strings.TrimSpace(expr[:open])
		if fn, ok := vm.funcs[fnName]; ok {
			argStr := strings.TrimSpace(expr[open+1 : len(expr)-1])
			childEnv := map[string]Val{}
			childTypes := map[string]string{}
			if argStr != "" {
				argParts := splitTopLevelArgs(argStr)
				for i, p := range fn.Params {
					if i < len(argParts) {
						childEnv[p] = vm.evalExpr(line, argParts[i], env, types, frame)
						childTypes[p] = fn.ParamTypes[p]
					}
				}
			}
			callLabel := fmt.Sprintf("%s(%s)", fnName, argStr)
			if len(fn.Params) > 0 {
				callLabel = fmt.Sprintf("%s(%s=%s)", fnName, fn.Params[0], childEnv[fn.Params[0]].Format())
			}
			if !vm.snapshot(line, frame, "call", "call "+callLabel, env, types) {
				return Val{}
			}
			ret, _ := vm.execBlock(fn.StartLine, fn.EndLine, callLabel, childEnv, childTypes)
			return ret
		}
	}

	if v, ok := env[expr]; ok {
		return v
	}
	if isValidIdent(expr) {
		vm.checkDeclared(line, expr, env, frame)
		return Val{}
	}
	return Val{Kind: "str", Str: expr}
}

func findTopLevelOp(s, op string) int {
	depth := 0
	for i := 0; i <= len(s)-len(op); i++ {
		switch s[i] {
		case '(', '[':
			depth++
		case ')', ']':
			depth--
		}
		if depth == 0 && s[i:i+len(op)] == op {
			if op == "<" && i+1 < len(s) && (s[i+1] == '-' || s[i+1] == '=') {
				continue
			}
			if op == ">" && ((i+1 < len(s) && s[i+1] == '=') || (i > 0 && s[i-1] == '-')) {
				continue
			}
			return i
		}
	}
	return -1
}

func findTopLevelOpRight(s, op string) int {
	depth := 0
	for i := len(s) - len(op); i >= 0; i-- {
		switch s[i] {
		case ')', ']':
			depth++
		case '(', '[':
			depth--
		}
		if depth == 0 && s[i:i+len(op)] == op {
			if op == "-" && i+1 < len(s) && s[i+1] == '>' {
				continue
			}
			if (op == "div" || op == "mod") && (i == 0 || s[i-1] != ' ' || i+len(op) >= len(s) || s[i+len(op)] != ' ') {
				continue
			}
			return i
		}
	}
	return -1
}

func splitTopLevelArgs(s string) []string {
	var res []string
	depth := 0
	start := 0
	for i := 0; i < len(s); i++ {
		switch s[i] {
		case '(', '[':
			depth++
		case ')', ']':
			depth--
		case ',':
			if depth == 0 {
				res = append(res, strings.TrimSpace(s[start:i]))
				start = i + 1
			}
		}
	}
	res = append(res, strings.TrimSpace(s[start:]))
	return res
}

func (vm *VM) findMatchingEnd(start int, openKw, closeKw string) int {
	depth := 1
	for i := start + 1; i < len(vm.lines); i++ {
		t := strings.TrimSpace(vm.lines[i])
		if strings.HasPrefix(t, openKw+" ") || t == openKw {
			depth++
		} else if t == closeKw {
			depth--
			if depth == 0 {
				return i
			}
		}
	}
	return len(vm.lines) - 1
}

func (vm *VM) execBlock(start, end int, frame string, env map[string]Val, types map[string]string) (Val, bool) {
	for i := start; i < end; i++ {
		if vm.stopped() {
			return Val{}, false
		}
		t := strings.TrimSpace(vm.lines[i])
		if t == "" || strings.HasPrefix(t, "{{") || t == "algorithm" || t == "algoritma" || t == "endprogram" || t == "endfunction" {
			continue
		}

		if strings.HasPrefix(t, "function ") {
			i = vm.findMatchingEnd(i, "function", "endfunction")
			continue
		}

		if strings.HasPrefix(t, "return ") {
			retVal := vm.evalExpr(i, strings.TrimPrefix(t, "return "), env, types, frame)
			if vm.stopped() {
				return Val{}, false
			}
			env["return"] = retVal
			types["return"] = "return"
			vm.snapshot(i, frame, "return", "return "+retVal.Format(), env, types)
			return retVal, true
		}

		if strings.HasPrefix(t, "print ") {
			arg := strings.TrimSpace(strings.TrimPrefix(t, "print "))
			val := vm.evalExpr(i, arg, env, types, frame)
			if vm.stopped() {
				return Val{}, false
			}
			vm.stdout.WriteString(val.Format() + "\n")
			vm.snapshot(i, frame, "print", "print "+val.Format(), env, types)
			continue
		}

		if strings.HasPrefix(t, "allocate(") && strings.HasSuffix(t, ")") {
			varName := strings.TrimSpace(strings.TrimSuffix(strings.TrimPrefix(t, "allocate("), ")"))
			if !vm.checkDeclared(i, varName, env, frame) {
				return Val{}, false
			}
			addr := fmt.Sprintf("0x%X", vm.nextAddr)
			vm.nextAddr += 0x10
			node := &HeapNode{
				ID:    addr,
				Label: varName,
				Data:  map[string]string{"info": "?"},
				Next:  "NIL",
			}
			vm.heap[addr] = node
			vm.heapOrder = append(vm.heapOrder, addr)
			env[varName] = Val{Kind: "ptr", Ptr: addr}
			vm.snapshot(i, frame, "allocate", fmt.Sprintf("allocate(%s) -> %s", varName, addr), env, types)
			continue
		}

		if strings.HasPrefix(t, "for ") && strings.HasSuffix(t, " do") {
			endFor := vm.findMatchingEnd(i, "for", "endfor")
			header := strings.TrimSuffix(strings.TrimPrefix(t, "for "), " do")
			eqIdx := strings.Index(header, "=")
			if eqIdx != -1 {
				loopVar := strings.TrimSpace(header[:eqIdx])
				if !vm.checkDeclared(i, loopVar, env, frame) {
					return Val{}, false
				}
				rangePart := strings.TrimSpace(header[eqIdx+1:])
				downto := false
				var bounds []string
				if strings.Contains(rangePart, " downto ") {
					downto = true
					bounds = strings.SplitN(rangePart, " downto ", 2)
				} else {
					bounds = strings.SplitN(rangePart, " to ", 2)
				}
				if len(bounds) == 2 {
					fromVal := vm.evalExpr(i, bounds[0], env, types, frame).Int
					toVal := vm.evalExpr(i, bounds[1], env, types, frame).Int
					if vm.stopped() {
						return Val{}, false
					}
					iter := 0
					if !downto {
						for cur := fromVal; cur <= toVal && !vm.stopped(); cur++ {
							iter++
							env[loopVar] = Val{Kind: "int", Int: cur}
							if !vm.snapshot(i, frame, "loop", fmt.Sprintf("Iter #%d (%s=%d)", iter, loopVar, cur), env, types) {
								break
							}
							if ret, returned := vm.execBlock(i+1, endFor, frame, env, types); returned {
								return ret, true
							}
						}
					} else {
						for cur := fromVal; cur >= toVal && !vm.stopped(); cur-- {
							iter++
							env[loopVar] = Val{Kind: "int", Int: cur}
							if !vm.snapshot(i, frame, "loop", fmt.Sprintf("Iter #%d (%s=%d)", iter, loopVar, cur), env, types) {
								break
							}
							if ret, returned := vm.execBlock(i+1, endFor, frame, env, types); returned {
								return ret, true
							}
						}
					}
				}
			}
			i = endFor
			continue
		}

		if strings.HasPrefix(t, "while ") && strings.HasSuffix(t, " do") {
			endWhile := vm.findMatchingEnd(i, "while", "endwhile")
			condExpr := strings.TrimSuffix(strings.TrimPrefix(t, "while "), " do")
			iter := 0
			for !vm.stopped() {
				cond := vm.evalExpr(i, condExpr, env, types, frame)
				if vm.stopped() {
					break
				}
				detail := "Condition FALSE (exit loop)"
				if cond.Bool {
					iter++
					detail = fmt.Sprintf("Iter #%d · TRUE", iter)
				}
				if !vm.snapshot(i, frame, "loop", detail, env, types) {
					break
				}
				if !cond.Bool {
					break
				}
				if ret, returned := vm.execBlock(i+1, endWhile, frame, env, types); returned {
					return ret, true
				}
			}
			i = endWhile
			continue
		}

		if strings.HasPrefix(t, "if ") && strings.HasSuffix(t, " then") {
			endIf := vm.findMatchingEnd(i, "if", "endif")
			elseIdx := -1
			depth := 1
			for k := i + 1; k < endIf; k++ {
				kt := strings.TrimSpace(vm.lines[k])
				if strings.HasPrefix(kt, "if ") {
					depth++
				} else if kt == "endif" {
					depth--
				} else if kt == "else" && depth == 1 {
					elseIdx = k
					break
				}
			}
			condExpr := strings.TrimSuffix(strings.TrimPrefix(t, "if "), " then")
			cond := vm.evalExpr(i, condExpr, env, types, frame)
			if vm.stopped() {
				return Val{}, false
			}
			if cond.Bool {
				vm.snapshot(i, frame, "branch_true", "TRUE", env, types)
				stop := endIf
				if elseIdx != -1 {
					stop = elseIdx
				}
				if ret, returned := vm.execBlock(i+1, stop, frame, env, types); returned {
					return ret, true
				}
			} else {
				vm.snapshot(i, frame, "branch_false", "FALSE", env, types)
				if elseIdx != -1 {
					if ret, returned := vm.execBlock(elseIdx+1, endIf, frame, env, types); returned {
						return ret, true
					}
				}
			}
			i = endIf
			continue
		}

		if strings.Contains(t, "<-") {
			parts := strings.SplitN(t, "<-", 2)
			lhs := strings.TrimSpace(parts[0])
			rhs := strings.TrimSpace(parts[1])
			val := vm.evalExpr(i, rhs, env, types, frame)
			if vm.stopped() {
				return Val{}, false
			}

			if strings.Contains(lhs, "->") {
				pParts := strings.SplitN(lhs, "->", 2)
				ptrVar := strings.TrimSpace(pParts[0])
				field := strings.TrimSpace(pParts[1])
				if !vm.checkDeclared(i, ptrVar, env, frame) {
					return Val{}, false
				}
				if pv, ok := env[ptrVar]; ok && pv.Kind == "ptr" {
					if node, exists := vm.heap[pv.Ptr]; exists {
						if field == "next" {
							node.Next = val.Format()
						} else {
							node.Data[field] = val.Format()
						}
					}
				}
			} else if open := strings.Index(lhs, "["); open > 0 && strings.HasSuffix(lhs, "]") {
				arrName := strings.TrimSpace(lhs[:open])
				if !vm.checkDeclared(i, arrName, env, frame) {
					return Val{}, false
				}
				idxVal := vm.evalExpr(i, lhs[open+1:len(lhs)-1], env, types, frame)
				av, ok := env[arrName]
				if !ok || av.Kind != "arr" {
					av = Val{Kind: "arr", Arr: make([]int, idxVal.Int+1)}
				}
				for len(av.Arr) <= idxVal.Int {
					av.Arr = append(av.Arr, 0)
				}
				av.Arr[idxVal.Int] = val.Int
				env[arrName] = av
			} else {
				if !vm.checkDeclared(i, lhs, env, frame) {
					return Val{}, false
				}
				env[lhs] = val
			}
			vm.snapshot(i, frame, "assign", fmt.Sprintf("%s <- %s", lhs, val.Format()), env, types)
			continue
		}
	}
	return Val{}, false
}

func runDapTrace(_ js.Value, args []js.Value) any {
	source := ""
	if len(args) > 0 {
		source = args[0].String()
	}
	maxSteps := 1000
	if len(args) > 1 && args[1].Type() == js.TypeNumber {
		maxSteps = args[1].Int()
	}

	vm := newVM(source, maxSteps)
	vm.parseFunctions()
	env, types, _ := vm.parseMainDictionary()

	algStart := 0
	inFunc := false
	for i, raw := range vm.lines {
		t := strings.TrimSpace(raw)
		if strings.HasPrefix(t, "function ") {
			inFunc = true
		} else if t == "endfunction" {
			inFunc = false
		} else if !inFunc && (t == "algorithm" || t == "algoritma") {
			algStart = i + 1
			break
		}
	}

	vm.execBlock(algStart, len(vm.lines), "main", env, types)

	res := TraceResult{
		Steps:         vm.steps,
		Error:         vm.errMsg,
		ErrorLine:     vm.errLine,
		ErrorType:     vm.errType,
		FuelExhausted: vm.fuelExhausted,
	}
	out, _ := json.Marshal(res)
	return string(out)
}

func main() {
	js.Global().Set("runDapTrace", js.FuncOf(runDapTrace))
	select {}
}
