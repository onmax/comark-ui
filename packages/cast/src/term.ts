import type { ElementNode } from "comark";

/**
 * A color: "" for the default, `0` to `15` for the terminal colors, `#rrggbb` for any other, or `inverse` for the other
 * default when a cell is inverted.
 */
type Color = string;

interface Pen {
  fg: Color;
  bg: Color;
  bold: boolean;
  dim: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  inverse: boolean;
}

/** A line's cells, as one array of characters and one of the pens that drew them, so a cell needs no object. */
interface Line {
  chars: string[];
  pens: Pen[];
}

const blankLine = (): Line => ({ chars: [], pens: [] });

const blankPen: Pen = {
  fg: "",
  bg: "",
  bold: false,
  dim: false,
  italic: false,
  underline: false,
  strike: false,
  inverse: false,
};

// East Asian wide and fullwidth characters, and emoji drawn as emoji, take two cells.
const WIDE = /[ᄀ-ᅟ⺀-〾ぁ-㏿㐀-䶿一-鿿ꀀ-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]|\p{Emoji_Presentation}/u;
const COMBINING = /^\p{M}$/u;
const graphemes = new Intl.Segmenter();

// A grapheme never spans a control character or two ASCII characters in a row, so only the text around a character past
// ASCII needs the segmenter. `\r\n` is the one exception.
const isControl = (code: number) => code < 0x20 || code === 0x7f;

/** Whether a character ends a CSI: one from `@` to `~`. */
const isFinal = (code: number) => code >= 0x40 && code <= 0x7e;

/** Where the text from `start` that has to be segmented together ends. */
function clusterEnd(text: string, start: number) {
  let end = start + 1;
  for (; end < text.length; end++) {
    const code = text.charCodeAt(end);
    if (isControl(code) || (code < 0x80 && text.charCodeAt(end - 1) < 0x80)) break;
  }
  return end;
}

/** The grapheme that starts at `index`, or "" at the end of the text. */
function graphemeAt(text: string, index: number) {
  if (text.startsWith("\r\n", index)) return "\r\n";
  if (!(text.charCodeAt(index) >= 0x80 || text.charCodeAt(index + 1) >= 0x80))
    return text.charAt(index);
  const [first] = graphemes.segment(text.slice(index, clusterEnd(text, index)));
  return first!.segment;
}

const hex = (value: number) => value.toString(16).padStart(2, "0");
const rgb = (r: number, g: number, b: number) => `#${hex(r)}${hex(g)}${hex(b)}`;

// The xterm 256-color palette past the 16 named colors: a 6x6x6 cube, then 24 grays.
function color256(index: number): Color {
  if (index < 16) return String(index);
  if (index < 232) {
    const steps = [0, 95, 135, 175, 215, 255];
    const n = index - 16;
    return rgb(steps[Math.floor(n / 36)]!, steps[Math.floor(n / 6) % 6]!, steps[n % 6]!);
  }
  const gray = 8 + (index - 232) * 10;
  return rgb(gray, gray, gray);
}

const byte = (value: number | undefined) =>
  value !== undefined && Number.isInteger(value) && value >= 0 && value <= 255;

/**
 * A small terminal: enough of xterm to replay what command-line tools print, such as colors, progress bars redrawn with
 * `\r` or cursor moves, and cleared screens. Scrolled-off lines are kept, so a log can show everything.
 */
export class Terminal {
  private cols: number;
  private rows: number;
  private lines: Line[] = [];
  private history: Line[] = [];
  private saved: { lines: Line[]; x: number; y: number } | undefined;
  private x = 0;
  private y = 0;
  private wrap = false;
  private pen: Pen = { ...blankPen };
  private stored = { x: 0, y: 0 };
  /** The start of an escape sequence the last write left unfinished. */
  private pending = "";
  /** Whether the last write ended inside an OSC, DCS, or the like, whose text is dropped as it arrives. */
  private skipping = false;

  constructor(cols: number, rows: number) {
    this.cols = cols;
    this.rows = rows;
    this.lines = this.blank(rows);
  }

  private blank(count: number) {
    return Array.from({ length: count }, blankLine);
  }

  resize(cols: number, rows: number) {
    this.cols = cols;
    while (this.lines.length > rows) this.history.push(this.lines.shift()!);
    while (this.lines.length < rows) this.lines.push(blankLine());
    this.rows = rows;
    this.x = Math.min(this.x, cols - 1);
    this.y = Math.min(this.y, rows - 1);
  }

  private lineFeed() {
    if (this.y < this.rows - 1) this.y++;
    else {
      const top = this.lines.shift()!;
      // A full-screen app's alternate screen leaves nothing behind in the log.
      if (!this.saved) this.history.push(top);
      this.lines.push(blankLine());
    }
  }

  /** The line to draw the next character on, `width` cells wide, padded up to the cursor. */
  private lineFor(width: number) {
    if (this.wrap || this.x + width > this.cols) {
      this.x = 0;
      this.wrap = false;
      this.lineFeed();
    }
    const line = this.lines[this.y]!;
    while (line.chars.length < this.x) {
      line.chars.push(" ");
      line.pens.push(blankPen);
    }
    return line;
  }

  private advance(width: number) {
    this.x += width;
    if (this.x >= this.cols) {
      this.x = this.cols - 1;
      this.wrap = true;
    }
  }

  /** Draws printable ASCII, where every character is one cell. */
  private putAscii(text: string, start: number, end: number) {
    for (let i = start; i < end;) {
      const { chars, pens } = this.lineFor(1);
      const count = Math.min(end - i, this.cols - this.x);
      for (let x = this.x; x < this.x + count; x++) {
        chars[x] = text[i++]!;
        pens[x] = this.pen;
      }
      this.advance(count);
    }
  }

  private put(char: string) {
    if (COMBINING.test(char)) {
      const { chars } = this.lines[this.y]!;
      const previous = Math.max(0, this.x - 1);
      if (previous < chars.length) chars[previous] += char;
      return;
    }
    const width = WIDE.test(char) ? 2 : 1;
    const { chars, pens } = this.lineFor(width);
    chars[this.x] = char;
    pens[this.x] = this.pen;
    if (width === 2) {
      chars[this.x + 1] = "";
      pens[this.x + 1] = this.pen;
    }
    this.advance(width);
  }

  private erase(row: number, from: number, to: number) {
    const line = this.lines[row];
    // A negative count, as in `ESC[-1X`, erases nothing.
    if (!line || to <= from) return;
    const { chars, pens } = line;
    if (to >= chars.length && this.pen.bg === "") {
      chars.length = pens.length = Math.min(chars.length, from);
      return;
    }
    chars.fill(" ", from, to);
    pens.fill({ ...blankPen, bg: this.pen.bg }, from, to);
  }

  private move(x: number, y: number) {
    this.x = Math.max(0, Math.min(this.cols - 1, x));
    this.y = Math.max(0, Math.min(this.rows - 1, y));
    this.wrap = false;
  }

  private sgr(params: string) {
    // The most common sequence by far, and the one whose pen every plain cell can share.
    if (params === "" || params === "0") {
      this.pen = blankPen;
      return;
    }
    const pen = { ...this.pen };
    const codes = params.split(";").map((param) => param.split(":").map((n) => Number(n || 0)));
    for (let i = 0; i < codes.length; i++) {
      const [code = 0, ...sub] = codes[i]!;
      if (code === 0) Object.assign(pen, blankPen);
      else if (code === 1) pen.bold = true;
      else if (code === 2) pen.dim = true;
      else if (code === 3) pen.italic = true;
      else if (code === 4) pen.underline = true;
      else if (code === 7) pen.inverse = true;
      else if (code === 9) pen.strike = true;
      else if (code === 22) pen.bold = pen.dim = false;
      else if (code === 23) pen.italic = false;
      else if (code === 24) pen.underline = false;
      else if (code === 27) pen.inverse = false;
      else if (code === 29) pen.strike = false;
      else if (code >= 30 && code <= 37) pen.fg = String(code - 30);
      else if (code >= 40 && code <= 47) pen.bg = String(code - 40);
      else if (code >= 90 && code <= 97) pen.fg = String(code - 82);
      else if (code >= 100 && code <= 107) pen.bg = String(code - 92);
      else if (code === 39) pen.fg = "";
      else if (code === 49) pen.bg = "";
      else if (code === 38 || code === 48) {
        // `38;5;n` and `38;2;r;g;b`, or the same with colons, where `38:2::r:g:b` may name a color space first.
        const rest = sub.length ? sub : codes.slice(i + 1).map(([n = 0]) => n);
        let value: Color | undefined;
        let used = 0;
        if (rest[0] === 5 && byte(rest[1])) [value, used] = [color256(rest[1]!), 2];
        else if (rest[0] === 2) {
          const channels = sub.length && rest.length > 4 ? rest.slice(2, 5) : rest.slice(1, 4);
          if (channels.length === 3 && channels.every(byte))
            [value, used] = [rgb(channels[0]!, channels[1]!, channels[2]!), sub.length ? 0 : 4];
        }
        if (!sub.length) i += used;
        if (value !== undefined) pen[code === 38 ? "fg" : "bg"] = value;
      }
    }
    this.pen = pen;
  }

  private csi(params: string, final: string) {
    const isPrivate = params.startsWith("?");
    if (final === "m" && !isPrivate) return this.sgr(params);
    const numbers = params
      .replace(/^[?>=]/, "")
      .split(";")
      .map((n) => Number.parseInt(n, 10));
    const n = (index: number, fallback = 1) => {
      const value = numbers[index];
      return value === undefined || Number.isNaN(value) || value === 0 ? fallback : value;
    };
    if (isPrivate) {
      if (
        (final === "h" || final === "l") &&
        numbers.some((m) => m === 1049 || m === 47 || m === 1047)
      )
        this.alternate(final === "h");
      return;
    }
    const line = this.lines[this.y]!;
    switch (final) {
      case "A":
        return this.move(this.x, this.y - n(0));
      case "B":
        return this.move(this.x, this.y + n(0));
      case "C":
        return this.move(this.x + n(0), this.y);
      case "D":
        return this.move(this.x - n(0), this.y);
      case "E":
        return this.move(0, this.y + n(0));
      case "F":
        return this.move(0, this.y - n(0));
      case "G":
        return this.move(n(0) - 1, this.y);
      case "d":
        return this.move(this.x, n(0) - 1);
      case "H":
      case "f":
        return this.move(n(1) - 1, n(0) - 1);
      case "K": {
        const mode = n(0, 0);
        if (mode === 0) this.erase(this.y, this.x, Infinity);
        else if (mode === 1) this.erase(this.y, 0, this.x + 1);
        else this.erase(this.y, 0, Infinity);
        return;
      }
      case "J": {
        const mode = n(0, 0);
        if (mode === 0) {
          this.erase(this.y, this.x, Infinity);
          for (let row = this.y + 1; row < this.rows; row++) this.erase(row, 0, Infinity);
        } else if (mode === 1) {
          for (let row = 0; row < this.y; row++) this.erase(row, 0, Infinity);
          this.erase(this.y, 0, this.x + 1);
        } else {
          // A cleared screen is still in the log: what was on it scrolls into the history first.
          if (!this.saved) this.history.push(...this.lines.filter(({ chars }) => chars.length));
          this.lines = this.blank(this.rows);
          if (mode === 3) this.history = [];
        }
        return;
      }
      case "X":
        return this.erase(this.y, this.x, this.x + n(0));
      case "P":
        line.chars.splice(this.x, n(0));
        line.pens.splice(this.x, n(0));
        return;
      case "@": {
        const count = Math.max(0, n(0));
        line.chars.splice(this.x, 0, ...Array<string>(count).fill(" "));
        line.pens.splice(this.x, 0, ...Array<Pen>(count).fill(blankPen));
        return;
      }
      case "s":
        this.stored = { x: this.x, y: this.y };
        return;
      case "u":
        return this.move(this.stored.x, this.stored.y);
    }
  }

  private alternate(on: boolean) {
    if (on && !this.saved) {
      this.saved = { lines: this.lines, x: this.x, y: this.y };
      this.lines = this.blank(this.rows);
    } else if (!on && this.saved) {
      ({ lines: this.lines, x: this.x, y: this.y } = this.saved);
      this.saved = undefined;
    }
  }

  /** Drops an OSC, DCS, or the like up to its BEL or ST, and returns where it ends. */
  private skip(text: string, start: number) {
    this.skipping = false;
    for (let i = start; i < text.length; i++) {
      const char = text[i]!;
      if (char === "\u0007") return i + 1;
      if (char !== "\u001b") continue;
      const next = graphemeAt(text, i + 1);
      if (next === "\\") return i + 2;
      if (!next) this.pending = char;
    }
    this.skipping = true;
    return text.length;
  }

  /** Runs the escape sequence at `start`, or keeps it for the next write when it's unfinished. Returns where it ends. */
  private escape(text: string, start: number) {
    const next = graphemeAt(text, start + 1);
    const body = start + 1 + next.length;
    // OSC, DCS, and the like: titles and links have nothing to draw.
    const isString = next === "]" || next === "P" || next === "_" || next === "^";
    const isCharset = next === "(" || next === ")" || next === "#";
    if (!next || ((next === "[" || isString || isCharset) && body === text.length)) {
      this.pending = text.slice(start);
      return text.length;
    }
    if (isString) return this.skip(text, body);
    if (next === "[") {
      let index = body;
      while (index < text.length && !isFinal(text.charCodeAt(index))) index++;
      if (index === text.length) {
        this.pending = text.slice(start);
        return index;
      }
      let final = text[index]!;
      if (text.charCodeAt(index - 1) >= 0x80 || text.charCodeAt(index + 1) >= 0x80) {
        const parts = graphemes.segment(text.slice(body, clusterEnd(text, index)));
        const part = parts.containing(index - body)!;
        final = part.segment;
        index = body + part.index;
      }
      this.csi(text.slice(body, index), final);
      return index + final.length;
    }
    if (next === "7") this.stored = { x: this.x, y: this.y };
    else if (next === "8") this.move(this.stored.x, this.stored.y);
    else if (next === "M") this.y = Math.max(0, this.y - 1);
    else if (isCharset) return body + graphemeAt(text, body).length;
    return body;
  }

  write(data: string) {
    // Only a CSI is kept past its first two characters. Until its last one arrives there's nothing to read again.
    if (this.pending.length > 2 && !/[@-~]/.test(data)) {
      this.pending += data;
      return;
    }
    const text = this.pending + data;
    this.pending = "";
    let i = this.skipping ? this.skip(text, 0) : 0;
    while (i < text.length) {
      const char = text[i]!;
      if (char === "\u001b") {
        i = this.escape(text, i);
        continue;
      }
      if (!isControl(text.charCodeAt(i))) {
        let end = i;
        while (text.charCodeAt(end) < 0x80 && !isControl(text.charCodeAt(end))) end++;
        // The character before one past ASCII may be part of its grapheme.
        if (text.charCodeAt(end) >= 0x80) end--;
        if (end > i) this.putAscii(text, i, end);
        else {
          // One cell per grapheme, so an emoji built from several code points stays whole.
          end = clusterEnd(text, i);
          if (end === i + 1) this.put(char);
          else for (const { segment } of graphemes.segment(text.slice(i, end))) this.put(segment);
        }
        i = end;
        continue;
      }
      if (char === "\r") {
        this.x = 0;
        this.wrap = false;
      } else if (char === "\n") {
        // Recordings carry `\r\n`; a bare `\n` starts the line over too, as hand-written casts expect.
        this.x = 0;
        this.wrap = false;
        this.lineFeed();
      } else if (char === "\b") {
        this.x = Math.max(0, this.x - 1);
        this.wrap = false;
      } else if (char === "\t") this.move((Math.floor(this.x / 8) + 1) * 8, this.y);
      i++;
    }
  }

  /** The screen's lines, or with `log` every line printed, with the blank lines at the end left out. */
  text(log: boolean): Line[] {
    const lines = [...(log ? this.history : []), ...this.lines];
    const isBlank = ({ chars, pens }: Line) =>
      !chars.some((char) => char.trim()) && !pens.some((pen) => pen.bg !== "");
    while (lines.length && isBlank(lines.at(-1)!)) lines.pop();
    return lines;
  }
}

const classOf = (pen: Pen) => {
  let { fg, bg } = pen;
  if (pen.inverse) [fg, bg] = [bg || "inverse", fg || "inverse"];
  const classes = [
    /^\d/.test(fg) ? `cca-f${fg}` : fg === "inverse" ? "cca-fi" : "",
    /^\d/.test(bg) ? `cca-b${bg}` : bg === "inverse" ? "cca-bi" : "",
    pen.bold ? "cca-bold" : "",
    pen.dim ? "cca-dim" : "",
    pen.italic ? "cca-italic" : "",
    pen.underline ? "cca-underline" : "",
    pen.strike ? "cca-strike" : "",
  ].filter(Boolean);
  const style = [
    fg.startsWith("#") ? `color:${fg}` : "",
    bg.startsWith("#") ? `background-color:${bg}` : "",
  ].filter(Boolean);
  return { class: classes.join(" "), style: style.join(";") };
};

/** Lines of cells as text and spans, one span per run of cells that look alike. */
export function toNodes(lines: Line[]): (string | ElementNode)[] {
  const nodes: (string | ElementNode)[] = [];
  // Cells drawn in a row share their pen, so its classes are read once per run of them.
  let pen = blankPen;
  let next = classOf(pen);
  let nextKey = `${next.class}|${next.style}`;
  for (const [index, { chars, pens }] of lines.entries()) {
    // An HTML parser drops a newline right after `<pre>`, so a blank first line goes in a span, where server HTML keeps
    // it too.
    if (index) nodes.push(nodes.length ? "\n" : ["span", {}, "\n"]);
    // Blanks at the end of a line with no background are padding, not output.
    let end = chars.length;
    while (end && !chars[end - 1]!.trim() && pens[end - 1]!.bg === "" && !pens[end - 1]!.inverse)
      end--;
    let run = "";
    let key = "";
    let attrs = { class: "", style: "" };
    const flush = () => {
      if (!run) return;
      if (!attrs.class && !attrs.style) nodes.push(run);
      else
        nodes.push([
          "span",
          {
            ...(attrs.class && { class: attrs.class }),
            ...(attrs.style && { style: attrs.style }),
          },
          run,
        ]);
      run = "";
    };
    for (let x = 0; x < end; x++) {
      if (pens[x] !== pen) {
        pen = pens[x]!;
        next = classOf(pen);
        nextKey = `${next.class}|${next.style}`;
      }
      if (nextKey !== key) {
        flush();
        key = nextKey;
        attrs = next;
      }
      run += chars[x]!;
    }
    flush();
  }
  return nodes;
}
