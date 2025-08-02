import { ChildProcess, spawn } from "child_process";
import { readFileSync, existsSync, mkdirSync, readdirSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Canvas } from "./canvas.js";
import { Color } from "./color.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface VideoFrame {
  data: Uint8Array;
  width: number;
  height: number;
}

export class VideoPlayer {
  #process: ChildProcess | undefined;
  #running: boolean = false;
  #frames: VideoFrame[] = [];
  #currentFrame: number = 0;
  #fps: number = 24;
  #canvas: Canvas;
  #tempDir: string;
  #intervalId: NodeJS.Timeout | undefined;

  constructor(canvas: Canvas) {
    this.#canvas = canvas;
    this.#tempDir = path.join(__dirname, "..", "temp");

    // Create temp directory if it doesn't exist
    if (!existsSync(this.#tempDir)) {
      mkdirSync(this.#tempDir, { recursive: true });
    }
  }

  get running(): boolean {
    return this.#running;
  }

  get currentFrame(): number {
    return this.#currentFrame;
  }

  get totalFrames(): number {
    return this.#frames.length;
  }

  get fps(): number {
    return this.#fps;
  }

  set fps(value: number) {
    this.#fps = Math.max(1, Math.min(60, value));
    if (this.#running) {
      this.#restartInterval();
    }
  }

  async loadVideo(
    videoPath: string,
    targetWidth?: number,
    targetHeight?: number
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const width = targetWidth || this.#canvas.width;
      const height = targetHeight || this.#canvas.height;

      // Extract frames using ffmpeg - get RGB data for pixel rendering
      const ffmpegArgs = [
        "-i",
        videoPath,
        "-vf",
        `scale=${width}:${height}:flags=lanczos`,
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-",
      ];

      this.#process = spawn("ffmpeg", ffmpegArgs);

      let frameData: Buffer[] = [];
      let frameSize = width * height * 3; // RGB = 3 bytes per pixel
      let buffer = Buffer.alloc(0);

      this.#process.stdout?.on("data", (chunk: Buffer) => {
        buffer = Buffer.concat([buffer, chunk]);

        while (buffer.length >= frameSize) {
          const frameBuffer = buffer.subarray(0, frameSize);
          buffer = buffer.subarray(frameSize);

          // Convert RGB frame to grayscale for terminal display
          const frame = this.#convertToPixels(frameBuffer, width, height);
          this.#frames.push(frame);
        }
      });

      this.#process.stderr?.on("data", (data) => {
        // Ignore ffmpeg verbose output unless it's an error
        const output = data.toString();
        if (output.includes("Error") || output.includes("error")) {
          console.error("FFmpeg error:", output);
        }
      });

      this.#process.on("close", (code) => {
        if (code === 0) {
          console.log(`Loaded ${this.#frames.length} frames`);
          resolve();
        } else {
          reject(new Error(`FFmpeg process exited with code ${code}`));
        }
      });

      this.#process.on("error", (error) => {
        reject(error);
      });
    });
  }

  #convertToPixels(
    frameBuffer: Buffer,
    width: number,
    height: number
  ): VideoFrame {
    // Convert RGB to grayscale and create pixel data
    const data = new Uint8Array(width * height);

    for (let i = 0; i < width * height; i++) {
      const pixelIndex = i * 3;
      const r = frameBuffer[pixelIndex];
      const g = frameBuffer[pixelIndex + 1];
      const b = frameBuffer[pixelIndex + 2];

      // Convert to grayscale using luminance formula
      const grayscale = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      data[i] = grayscale;
    }

    return { data, width, height };
  }

  play(): void {
    if (this.#frames.length === 0) {
      console.error("No frames loaded. Call loadVideo() first.");
      return;
    }

    this.#running = true;
    this.#currentFrame = 0;
    this.#startInterval();
  }

  pause(): void {
    this.#running = false;
    if (this.#intervalId) {
      clearInterval(this.#intervalId);
      this.#intervalId = undefined;
    }
  }

  stop(): void {
    this.pause();
    this.#currentFrame = 0;
    this.#process?.kill();
    this.#process = undefined;
  }

  nextFrame(): void {
    if (this.#frames.length === 0) return;

    this.#currentFrame = (this.#currentFrame + 1) % this.#frames.length;
    this.#renderFrame();
  }

  previousFrame(): void {
    if (this.#frames.length === 0) return;

    this.#currentFrame =
      this.#currentFrame === 0
        ? this.#frames.length - 1
        : this.#currentFrame - 1;
    this.#renderFrame();
  }

  seekToFrame(frameNumber: number): void {
    if (frameNumber >= 0 && frameNumber < this.#frames.length) {
      this.#currentFrame = frameNumber;
      this.#renderFrame();
    }
  }

  render(): void {
    if (this.#frames.length > 0) {
      this.#renderFrame();
    }
  }

  #renderFrame(): void {
    const frame = this.#frames[this.#currentFrame];
    if (!frame) return;

    // Render each pixel as a point on canvas
    for (let y = 0; y < frame.height; y++) {
      for (let x = 0; x < frame.width; x++) {
        const pixelIndex = y * frame.width + x;
        const pixelValue = frame.data[pixelIndex];

        // Only draw pixels that are bright enough (threshold for visibility)
        if (pixelValue > 30) {
          // Map grayscale value to color intensity
          let color: Color = "white";
          if (pixelValue > 200) color = "white";
          else if (pixelValue > 150) color = "cyan";
          else if (pixelValue > 100) color = "blue";
          else if (pixelValue > 50) color = "magenta";
          else color = "black";

          this.#canvas.set(x, y, color);
        }
      }
    }
  }

  #startInterval(): void {
    if (this.#intervalId) {
      clearInterval(this.#intervalId);
    }

    this.#intervalId = setInterval(() => {
      if (this.#running) {
        this.nextFrame();

        // Loop the video automatically
        if (this.#currentFrame === 0) {
          // Video completed one loop - keep playing
        }
      }
    }, 1000 / this.#fps);
  }

  #restartInterval(): void {
    if (this.#running) {
      this.#startInterval();
    }
  }

  // Cleanup method
  cleanup(): void {
    this.stop();

    // Clean up temp files (optional)
    try {
      if (existsSync(this.#tempDir)) {
        const files = readdirSync(this.#tempDir);
        files.forEach((file) => {
          // Remove temp files if needed
        });
      }
    } catch (error) {
      // Ignore cleanup errors
    }
  }
}
