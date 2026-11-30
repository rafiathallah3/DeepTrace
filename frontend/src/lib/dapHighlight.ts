import { RangeSetBuilder } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";

const STRUCT_KEYWORDS = new Set([
  "program",
  "endprogram",
  "dictionary",
  "kamus",
  "algorithm",
  "algoritma",
  "function",
  "endfunction",
  "procedure",
  "endprocedure",
]);

const CONTROL_KEYWORDS = new Set([
  "for",
  "to",
  "downto",
  "do",
  "endfor",
  "while",
  "endwhile",
  "if",
  "then",
  "else",
  "endif",
  "return",
  "repeat",
  "until",
]);

const BUILTIN_KEYWORDS = new Set(["print", "output", "input", "read", "allocate", "free"]);

const TYPE_KEYWORDS = new Set([
  "integer",
  "real",
  "string",
  "boolean",
  "char",
  "pointer",
  "array",
  "of",
]);

const WORD_OPS = new Set(["div", "mod", "and", "or", "not"]);

const CONSTANTS = new Set(["NIL", "true", "false", "TRUE", "FALSE"]);

const marks = {
  comment: Decoration.mark({ class: "cm-dap-comment" }),
  string: Decoration.mark({ class: "cm-dap-string" }),
  struct: Decoration.mark({ class: "cm-dap-struct" }),
  control: Decoration.mark({ class: "cm-dap-control" }),
  builtin: Decoration.mark({ class: "cm-dap-builtin" }),
  type: Decoration.mark({ class: "cm-dap-type" }),
  constant: Decoration.mark({ class: "cm-dap-constant" }),
  number: Decoration.mark({ class: "cm-dap-number" }),
  operator: Decoration.mark({ class: "cm-dap-operator" }),
  field: Decoration.mark({ class: "cm-dap-field" }),
};

function buildDapDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();

  for (const { from, to } of view.visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = view.state.doc.lineAt(pos);
      const text = line.text;
      let i = 0;

      while (i < text.length) {
        // {{ ... }} comment
        if (text[i] === "{" && text[i + 1] === "{") {
          const end = text.indexOf("}}", i + 2);
          const stop = end === -1 ? text.length : end + 2;
          builder.add(line.from + i, line.from + stop, marks.comment);
          i = stop;
          continue;
        }

        // String literal "..."
        if (text[i] === '"') {
          let j = i + 1;
          while (j < text.length && text[j] !== '"') {
            if (text[j] === "\\") j++;
            j++;
          }
          const stop = j < text.length ? j + 1 : text.length;
          builder.add(line.from + i, line.from + stop, marks.string);
          i = stop;
          continue;
        }

        // Pointer dereference ->field (identifier immediately following ->)
        if (
          text[i] === "-" &&
          text[i + 1] === ">" &&
          /[A-Za-z_]/.test(text[i + 2] ?? "")
        ) {
          builder.add(line.from + i, line.from + i + 2, marks.operator);
          i += 2;
          let j = i;
          while (j < text.length && /[A-Za-z0-9_]/.test(text[j])) j++;
          if (j > i) {
            builder.add(line.from + i, line.from + j, marks.field);
            i = j;
          }
          continue;
        }

        // Multi-char operators: <-, ->, !=, ==, <=, >=
        const two = text.slice(i, i + 2);
        if (
          two === "<-" ||
          two === "->" ||
          two === "!=" ||
          two === "==" ||
          two === "<=" ||
          two === ">="
        ) {
          builder.add(line.from + i, line.from + i + 2, marks.operator);
          i += 2;
          continue;
        }

        // Numbers
        if (/[0-9]/.test(text[i]) && (i === 0 || !/[A-Za-z0-9_]/.test(text[i - 1]))) {
          let j = i;
          while (j < text.length && /[0-9.]/.test(text[j])) j++;
          builder.add(line.from + i, line.from + j, marks.number);
          i = j;
          continue;
        }

        // Identifiers / Keywords
        if (/[A-Za-z_]/.test(text[i])) {
          let j = i;
          while (j < text.length && /[A-Za-z0-9_]/.test(text[j])) j++;
          const word = text.slice(i, j);
          if (STRUCT_KEYWORDS.has(word)) {
            builder.add(line.from + i, line.from + j, marks.struct);
          } else if (CONTROL_KEYWORDS.has(word)) {
            builder.add(line.from + i, line.from + j, marks.control);
          } else if (BUILTIN_KEYWORDS.has(word)) {
            builder.add(line.from + i, line.from + j, marks.builtin);
          } else if (TYPE_KEYWORDS.has(word)) {
            builder.add(line.from + i, line.from + j, marks.type);
          } else if (CONSTANTS.has(word)) {
            builder.add(line.from + i, line.from + j, marks.constant);
          } else if (WORD_OPS.has(word)) {
            builder.add(line.from + i, line.from + j, marks.operator);
          }
          i = j;
          continue;
        }

        i++;
      }

      pos = line.to + 1;
    }
  }

  return builder.finish();
}

const dapHighlightPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildDapDecorations(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildDapDecorations(update.view);
      }
    }
  },
  {
    decorations: (v) => v.decorations,
  }
);

const dapHighlightTheme = EditorView.baseTheme({
  ".cm-dap-comment": { color: "#94a3b8", fontStyle: "italic" },
  ".cm-dap-string": { color: "#059669" },
  ".cm-dap-struct": { color: "#4338ca", fontWeight: "700" },
  ".cm-dap-control": { color: "#7c3aed", fontWeight: "700" },
  ".cm-dap-builtin": { color: "#0284c7", fontWeight: "600" },
  ".cm-dap-type": { color: "#0d9488", fontWeight: "600" },
  ".cm-dap-constant": { color: "#e11d48", fontWeight: "700" },
  ".cm-dap-number": { color: "#b45309", fontWeight: "600" },
  ".cm-dap-operator": { color: "#d97706", fontWeight: "700" },
  ".cm-dap-field": { color: "#0f766e", fontWeight: "600" },
});

export const dapSyntaxExtension = [dapHighlightPlugin, dapHighlightTheme];
