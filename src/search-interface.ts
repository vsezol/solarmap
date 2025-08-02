import { Canvas } from "./canvas.js";
import { Keyboard } from "./keyboard.js";

export interface SearchOptions {
  query: string;
  type: "search" | "trending" | "channel";
}

export class SearchInterface {
  #canvas: Canvas;
  #keyboard: Keyboard;
  #inputBuffer: string = "";
  #isActive: boolean = false;
  #onSearch?: (options: SearchOptions) => void;
  #onCancel?: () => void;

  constructor(canvas: Canvas, keyboard: Keyboard) {
    this.#canvas = canvas;
    this.#keyboard = keyboard;
  }

  show(onSearch: (options: SearchOptions) => void, onCancel: () => void): void {
    this.#isActive = true;
    this.#inputBuffer = "";
    this.#onSearch = onSearch;
    this.#onCancel = onCancel;

    this.render();
  }

  hide(): void {
    this.#isActive = false;
    this.#onSearch = undefined;
    this.#onCancel = undefined;
  }

  handleKey(key: string): boolean {
    if (!this.#isActive) return false;

    switch (key) {
      case "return":
        if (this.#inputBuffer.trim()) {
          this.#onSearch?.({
            query: this.#inputBuffer.trim(),
            type: "search",
          });
          this.hide();
        }
        return true;

      case "escape":
        this.#onCancel?.();
        this.hide();
        return true;

      case "backspace":
        this.#inputBuffer = this.#inputBuffer.slice(0, -1);
        this.render();
        return true;

      case "t":
        // Get trending videos
        this.#onSearch?.({
          query: "trending",
          type: "trending",
        });
        this.hide();
        return true;

      default:
        // Add character to input buffer
        if (key && key.length === 1 && key.match(/[a-zA-Z0-9\s]/)) {
          this.#inputBuffer += key;
          this.render();
        }
        return true;
    }
  }

  render(): void {
    if (!this.#isActive) return;

    this.#canvas.clear();

    // Title
    this.#canvas.text(
      this.#canvas.center.x - 10,
      this.#canvas.center.y - 8,
      "🔍 YouTube Search",
      "cyan"
    );

    // Instructions
    const instructions = [
      "Enter search query and press Enter",
      "Press 't' for trending videos",
      "Press Escape to cancel",
    ];

    instructions.forEach((instruction, index) => {
      this.#canvas.text(
        this.#canvas.center.x - Math.floor(instruction.length / 2),
        this.#canvas.center.y - 4 + index,
        instruction,
        "yellow"
      );
    });

    // Input box
    const inputBoxWidth = 60;
    const inputBoxX = this.#canvas.center.x - Math.floor(inputBoxWidth / 2);
    const inputBoxY = this.#canvas.center.y + 2;

    // Input box border
    this.#canvas.rect(
      inputBoxX - 2,
      inputBoxY - 1,
      inputBoxX + inputBoxWidth + 1,
      inputBoxY + 1,
      "white"
    );

    // Input text
    const displayText = this.#inputBuffer + "_"; // Add cursor
    this.#canvas.text(inputBoxX, inputBoxY, displayText, "white");
  }

  get isActive(): boolean {
    return this.#isActive;
  }
}
