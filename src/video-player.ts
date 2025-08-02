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
  #realFps: number = 24; // Реальный FPS видео
  #canvas: Canvas;
  #tempDir: string;
  #intervalId: NodeJS.Timeout | undefined;

  // Audio support
  #audioPlayer = createPlayer();
  #audioProcess: ChildProcess | undefined;
  #hasAudio: boolean = false;
  #audioFile: string = "";
  #startTime: number = 0;
  #videoStartTime: number = 0; // Время начала видео для синхронизации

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
    return new Promise(async (resolve, reject) => {
      try {
        const width = targetWidth || this.#canvas.width;
        const height = targetHeight || this.#canvas.height;

        // Сначала получаем реальный FPS видео
        await this.#extractVideoInfo(videoPath);

        // Затем извлекаем аудио и кадры параллельно
        await Promise.all([
          this.#extractAudio(videoPath),
          this.#extractVideoFrames(videoPath, width, height),
        ]);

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

  async #extractVideoInfo(videoPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      // Получаем информацию о видео, включая FPS
      const ffprobeArgs = [
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_streams",
        "-select_streams",
        "v:0",
        videoPath,
      ];

      const process = spawn("ffprobe", ffprobeArgs);
      let output = "";

      process.stdout?.on("data", (data) => {
        output += data.toString();
      });

      process.on("close", (code) => {
        if (code === 0) {
          try {
            const info = JSON.parse(output);
            const videoStream = info.streams[0];

            // Извлекаем FPS из r_frame_rate
            if (videoStream.r_frame_rate) {
              const [num, den] = videoStream.r_frame_rate
                .split("/")
                .map(Number);
              this.#realFps = den > 0 ? num / den : 24;
            } else if (videoStream.avg_frame_rate) {
              const [num, den] = videoStream.avg_frame_rate
                .split("/")
                .map(Number);
              this.#realFps = den > 0 ? num / den : 24;
            }

            console.log(`Video FPS: ${this.#realFps}`);
            this.#fps = this.#realFps; // Используем реальный FPS
            resolve();
          } catch (error) {
            console.warn("Failed to parse video info, using default FPS");
            resolve();
          }
        } else {
          console.warn("Failed to get video info, using default FPS");
          resolve();
        }
      });

      process.on("error", (error) => {
        console.warn("ffprobe not available, using default FPS");
        resolve();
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

  #findClosestColor(r: number, g: number, b: number): Color {
    // First check if pixel is very dark or very bright
    const brightness = 0.299 * r + 0.587 * g + 0.114 * b;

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
    this.#videoStartTime = Date.now();

    // Отображаем первый кадр сразу
    this.#renderFrame();

    // Стартуем аудио и видео одновременно
    if (this.#hasAudio && existsSync(this.#audioFile)) {
      this.#playAudio();
    }

    this.#startTimeBasedPlayback();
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

    // Render each pixel using grayscale mapping
    for (let y = 0; y < frame.height; y++) {
      for (let x = 0; x < frame.width; x++) {
        const pixelIndex = y * frame.width + x;
        const pixelValue = frame.data[pixelIndex];

        // Only draw pixels that are bright enough (threshold for visibility)
        if (pixelValue > 20) {
          // Map grayscale to black/gray/white
          let color: Color = "black";
          if (pixelValue > 170) color = "white";
          else if (pixelValue > 85) color = "default"; // gray
          else color = "black";

          this.#canvas.set(x, y, color);
        }
      }
    }
  }

  #startTimeBasedPlayback(): void {
    if (this.#intervalId) {
      clearInterval(this.#intervalId);
    }

    // Используем более частые проверки для точной синхронизации
    this.#intervalId = setInterval(() => {
      if (!this.#running) return;

      const elapsed = Date.now() - this.#videoStartTime;
      const expectedFrame = Math.floor((elapsed / 1000) * this.#realFps);
      const targetFrame = expectedFrame % this.#frames.length;

      // Обновляем кадр только если нужно
      if (targetFrame !== this.#currentFrame) {
        this.#currentFrame = targetFrame;
        this.#renderFrame();

        // Если видео закончилось и начинается заново
        if (
          expectedFrame >= this.#frames.length &&
          Math.floor(expectedFrame / this.#frames.length) >
            Math.floor((expectedFrame - 1) / this.#frames.length)
        ) {
          // Перезапускаем аудио для нового цикла
          if (this.#hasAudio && existsSync(this.#audioFile)) {
            if (this.#audioProcess) {
              this.#audioProcess.kill();
              this.#audioProcess = undefined;
            }
            this.#videoStartTime = Date.now(); // Сбрасываем время для нового цикла
            setTimeout(() => {
              if (this.#running) {
                this.#playAudio();
              }
            }, 10);
          }
        }
      }
    }, 16); // ~60 FPS для плавной синхронизации
  }

  #restartInterval(): void {
    if (this.#running) {
      this.#startTimeBasedPlayback();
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
