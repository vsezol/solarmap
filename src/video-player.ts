import { ChildProcess, spawn } from "child_process";
import {
  readFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  unlinkSync,
} from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Canvas } from "./canvas.js";
import { Color } from "./color.js";
import createPlayer from "play-sound";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface VideoFrame {
  data: Uint8Array; // RGB data (3 bytes per pixel)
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

  // Audio support
  #audioPlayer = createPlayer();
  #audioProcess: ChildProcess | undefined;
  #hasAudio: boolean = false;
  #audioFile: string = "";
  #startTime: number = 0;
  #audioStartDelay: number = 0; // Delay for audio sync

  // Display modes
  #grayscaleMode: boolean = false;

  // RGB color palette for terminal colors (more realistic values)
  #colorPalette: Record<Color, [number, number, number]> = {
    black: [0, 0, 0],
    red: [128, 0, 0],
    green: [0, 128, 0],
    yellow: [128, 128, 0],
    blue: [0, 0, 128],
    magenta: [128, 0, 128],
    cyan: [0, 128, 128],
    white: [192, 192, 192],
    default: [128, 128, 128],
  };

  // Grayscale palette
  #grayscalePalette: Color[] = ["black", "default", "white"];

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

  get grayscaleMode(): boolean {
    return this.#grayscaleMode;
  }

  set grayscaleMode(value: boolean) {
    this.#grayscaleMode = value;
    // Re-render current frame with new mode
    if (this.#frames.length > 0) {
      this.#renderFrame();
    }
  }

  async loadVideo(
    videoPath: string,
    targetWidth?: number,
    targetHeight?: number
  ): Promise<void> {
    return new Promise(async (resolve, reject) => {
      try {
        const width = targetWidth || this.#canvas.width;
        const height = targetHeight || this.#canvas.height;

        console.log("Loading video frames...");
        const frameLoadStart = Date.now();

        // First, extract video frames
        await this.#extractVideoFrames(videoPath, width, height);

        const frameLoadTime = Date.now() - frameLoadStart;
        console.log(`Frame loading took: ${frameLoadTime}ms`);

        // Then extract audio from video
        await this.#extractAudio(videoPath);

        // Calculate audio delay based on frame loading time and processing
        // Add extra buffer to ensure video starts first
        this.#audioStartDelay = Math.max(frameLoadTime * 0.1, 200); // At least 200ms delay
        console.log(`Audio will start with ${this.#audioStartDelay}ms delay`);

        resolve();
      } catch (error) {
        reject(error);
      }
    });
  }

  async #extractAudio(videoPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.#audioFile = path.join(this.#tempDir, "video_audio.wav");

      // Extract audio using ffmpeg
      const ffmpegArgs = [
        "-i",
        videoPath,
        "-vn", // No video
        "-acodec",
        "pcm_s16le", // PCM audio codec
        "-ar",
        "44100", // Sample rate
        "-ac",
        "2", // Stereo
        "-y", // Overwrite output file
        this.#audioFile,
      ];

      const audioProcess = spawn("ffmpeg", ffmpegArgs);

      audioProcess.stderr?.on("data", (data) => {
        const output = data.toString();
        if (output.includes("Error") || output.includes("error")) {
          console.error("FFmpeg audio extraction error:", output);
        }
      });

      audioProcess.on("close", (code) => {
        if (code === 0) {
          this.#hasAudio = existsSync(this.#audioFile);
          console.log(`Audio extracted: ${this.#hasAudio ? "Yes" : "No"}`);
          resolve();
        } else {
          console.warn("No audio track found or audio extraction failed");
          this.#hasAudio = false;
          resolve(); // Continue without audio
        }
      });

      audioProcess.on("error", (error) => {
        console.warn("Audio extraction failed:", error.message);
        this.#hasAudio = false;
        resolve(); // Continue without audio
      });
    });
  }

  async #extractVideoFrames(
    videoPath: string,
    width: number,
    height: number
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      // Extract frames using ffmpeg - get RGB data for pixel rendering
      const ffmpegArgs = [
        "-i",
        videoPath,
        "-vf",
        `scale=${width}:${height}:flags=lanczos`,
        "-r", // Set frame rate
        this.#fps.toString(),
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

          // Convert RGB frame to pixel data
          const frame = this.#convertToPixels(frameBuffer, width, height);
          this.#frames.push(frame);
        }
      });

      this.#process.stderr?.on("data", (data) => {
        // Ignore ffmpeg verbose output unless it's an error
        const output = data.toString();
        if (output.includes("Error") || output.includes("error")) {
          console.error("FFmpeg video error:", output);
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
    // Store RGB data directly (3 bytes per pixel)
    const data = new Uint8Array(frameBuffer);
    return { data, width, height };
  }

  #findClosestColor(r: number, g: number, b: number): Color {
    // Calculate brightness for grayscale mode
    const brightness = 0.299 * r + 0.587 * g + 0.114 * b;

    if (this.#grayscaleMode) {
      // Grayscale mode - use defined palette
      if (brightness < 85) return this.#grayscalePalette[0]; // "black"
      if (brightness > 170) return this.#grayscalePalette[2]; // "white"
      return this.#grayscalePalette[1]; // "default" (gray)
    }

    // Color mode - original logic
    if (brightness < 32) return "black";
    if (brightness > 224) return "white";

    let closestColor: Color = "default";
    let minDistance = Infinity;

    // Check all colors except black and white (already handled above)
    const colors: Color[] = [
      "red",
      "green",
      "yellow",
      "blue",
      "magenta",
      "cyan",
    ];

    for (const color of colors) {
      const [pr, pg, pb] = this.#colorPalette[color];

      // Use weighted distance that considers human color perception
      const distance = Math.sqrt(
        2 * Math.pow(r - pr, 2) +
          4 * Math.pow(g - pg, 2) +
          3 * Math.pow(b - pb, 2)
      );

      if (distance < minDistance) {
        minDistance = distance;
        closestColor = color;
      }
    }

    // If no close match found, use intensity-based color
    if (minDistance > 80) {
      if (r > g && r > b) return "red";
      if (g > r && g > b) return "green";
      if (b > r && b > g) return "blue";
      if (r > 100 && g > 100) return "yellow";
      if (r > 100 && b > 100) return "magenta";
      if (g > 100 && b > 100) return "cyan";
    }

    return closestColor;
  }

  play(): void {
    if (this.#frames.length === 0) {
      console.error("No frames loaded. Call loadVideo() first.");
      return;
    }

    this.#running = true;
    this.#currentFrame = 0;
    this.#startTime = Date.now();

    // Start video first
    this.#startInterval();

    // Start audio with delay for synchronization
    if (this.#hasAudio && existsSync(this.#audioFile)) {
      setTimeout(() => {
        if (this.#running) {
          this.#playAudio();
        }
      }, this.#audioStartDelay);
    }
  }

  #playAudio(): void {
    try {
      this.#audioProcess = this.#audioPlayer.play(this.#audioFile, (err) => {
        if (err && this.#running) {
          console.warn("Audio playback error:", err.message);
        }
        // Audio finished - restart if video is still running
        if (this.#running) {
          setTimeout(() => {
            if (this.#running) {
              this.#playAudio();
            }
          }, 100);
        }
      });
    } catch (error) {
      console.warn("Failed to start audio:", error);
    }
  }

  pause(): void {
    this.#running = false;
    if (this.#intervalId) {
      clearInterval(this.#intervalId);
      this.#intervalId = undefined;
    }

    // Stop audio
    if (this.#audioProcess) {
      this.#audioProcess.kill();
      this.#audioProcess = undefined;
    }
  }

  stop(): void {
    this.pause();
    this.#currentFrame = 0;
    this.#process?.kill();
    this.#process = undefined;

    // Stop audio
    if (this.#audioProcess) {
      this.#audioProcess.kill();
      this.#audioProcess = undefined;
    }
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

    // Don't clear canvas - preserve original behavior
    // Only clear if explicitly needed for performance

    // Render each pixel using RGB color matching
    for (let y = 0; y < frame.height; y++) {
      for (let x = 0; x < frame.width; x++) {
        const pixelIndex = (y * frame.width + x) * 3;
        const r = frame.data[pixelIndex];
        const g = frame.data[pixelIndex + 1];
        const b = frame.data[pixelIndex + 2];

        // Calculate brightness to determine if pixel should be rendered
        const brightness = 0.299 * r + 0.587 * g + 0.114 * b;

        // Only render pixels that are bright enough
        if (brightness > 20) {
          const color = this.#findClosestColor(r, g, b);
          this.#canvas.set(x, y, color);
        }
      }
    }
  }

  #startInterval(): void {
    if (this.#intervalId) {
      clearInterval(this.#intervalId);
    }

    const frameDuration = 1000 / this.#fps;

    this.#intervalId = setInterval(() => {
      if (this.#running) {
        this.nextFrame();

        // Loop the video automatically
        if (this.#currentFrame === 0) {
          // Video completed one loop - restart audio sync
          const currentTime = Date.now();
          const videoDuration = this.#frames.length * frameDuration;
          this.#startTime = currentTime;

          if (this.#hasAudio && existsSync(this.#audioFile)) {
            if (this.#audioProcess) {
              this.#audioProcess.kill();
              this.#audioProcess = undefined;
            }
            setTimeout(() => {
              if (this.#running) {
                this.#playAudio();
              }
            }, this.#audioStartDelay);
          }
        }
      }
    }, frameDuration);
  }

  #restartInterval(): void {
    if (this.#running) {
      this.#startInterval();
    }
  }

  // Toggle display mode
  toggleDisplayMode(): void {
    this.#grayscaleMode = !this.#grayscaleMode;
    console.log(`Display mode: ${this.#grayscaleMode ? "Grayscale" : "Color"}`);

    // Re-render current frame with new mode
    if (this.#frames.length > 0) {
      this.#renderFrame();
    }
  }

  // Set display mode explicitly
  setDisplayMode(grayscale: boolean): void {
    this.#grayscaleMode = grayscale;
    console.log(`Display mode: ${this.#grayscaleMode ? "Grayscale" : "Color"}`);

    // Re-render current frame with new mode
    if (this.#frames.length > 0) {
      this.#renderFrame();
    }
  }

  // Cleanup method
  cleanup(): void {
    this.stop();

    // Clean up temp files including audio
    try {
      if (existsSync(this.#tempDir)) {
        const files = readdirSync(this.#tempDir);
        files.forEach((file) => {
          try {
            const filePath = path.join(this.#tempDir, file);
            unlinkSync(filePath);
          } catch (error) {
            // Ignore individual file cleanup errors
          }
        });
      }
    } catch (error) {
      // Ignore cleanup errors
    }
  }
}
