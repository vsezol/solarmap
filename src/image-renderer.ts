import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { Canvas } from "./canvas.js";
import { Color } from "./color.js";

export interface ImageData {
  data: Uint8Array; // RGB data
  width: number;
  height: number;
}

export class ImageRenderer {
  #tempDir: string;
  #imageCache: Map<string, ImageData> = new Map();

  constructor(tempDir: string) {
    this.#tempDir = tempDir;

    // Create temp directory if it doesn't exist
    if (!fs.existsSync(this.#tempDir)) {
      fs.mkdirSync(this.#tempDir, { recursive: true });
    }
  }

  /**
   * Download and cache image from URL
   */
  async loadImage(
    url: string,
    width: number = 160,
    height: number = 120
  ): Promise<ImageData> {
    const cacheKey = `${url}_${width}x${height}`;

    // Return cached image if available
    if (this.#imageCache.has(cacheKey)) {
      return this.#imageCache.get(cacheKey)!;
    }

    try {
      console.log(`📸 Loading thumbnail: ${url.substring(0, 50)}...`);

      // Download image to temp file
      const tempImagePath = path.join(this.#tempDir, `thumb_${Date.now()}.jpg`);
      await this.#downloadImage(url, tempImagePath);
      console.log(`✅ Downloaded thumbnail to: ${tempImagePath}`);

      // Convert image to RGB data
      const imageData = await this.#convertImageToRGB(
        tempImagePath,
        width,
        height
      );
      console.log(`🎨 Converted image to ${width}x${height} RGB data`);

      // Cache the result
      this.#imageCache.set(cacheKey, imageData);

      // Clean up temp file
      try {
        fs.unlinkSync(tempImagePath);
      } catch (error) {
        // Ignore cleanup errors
      }

      return imageData;
    } catch (error) {
      console.warn(`❌ Failed to load thumbnail ${url}: ${error}`);
      // Return placeholder image on error
      return this.#createPlaceholderImage(width, height);
    }
  }

  /**
   * Render image data to canvas
   */
  renderImage(
    canvas: Canvas,
    imageData: ImageData,
    x: number,
    y: number
  ): void {
    for (let py = 0; py < imageData.height; py++) {
      for (let px = 0; px < imageData.width; px++) {
        const pixelIndex = (py * imageData.width + px) * 3;
        const r = imageData.data[pixelIndex];
        const g = imageData.data[pixelIndex + 1];
        const b = imageData.data[pixelIndex + 2];

        // Calculate brightness to determine if pixel should be rendered
        const brightness = 0.299 * r + 0.587 * g + 0.114 * b;

        // Only render pixels that are bright enough (lowered threshold)
        if (brightness > 15) {
          const color = this.#findClosestColor(r, g, b);
          canvas.set(x + px, y + py, color);
        }
      }
    }
  }

  /**
   * Download image using curl
   */
  async #downloadImage(url: string, outputPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const curl = spawn("curl", [
        "-L", // Follow redirects
        "-s", // Silent mode
        "-o",
        outputPath,
        "--user-agent",
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
        "--max-time",
        "10", // 10 second timeout
        url,
      ]);

      curl.on("close", (code) => {
        if (code === 0 && fs.existsSync(outputPath)) {
          resolve();
        } else {
          reject(new Error(`Failed to download image: curl exit code ${code}`));
        }
      });

      curl.on("error", (error) => {
        reject(new Error(`Failed to run curl: ${error.message}`));
      });
    });
  }

  /**
   * Convert image to RGB data using ffmpeg
   */
  async #convertImageToRGB(
    imagePath: string,
    width: number,
    height: number
  ): Promise<ImageData> {
    return new Promise((resolve, reject) => {
      const ffmpeg = spawn("ffmpeg", [
        "-i",
        imagePath,
        "-vf",
        `scale=${width}:${height}:flags=lanczos`,
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-",
      ]);

      let buffer = Buffer.alloc(0);
      const expectedSize = width * height * 3;

      ffmpeg.stdout?.on("data", (chunk: Buffer) => {
        buffer = Buffer.concat([buffer, chunk]);
      });

      ffmpeg.stderr?.on("data", (data) => {
        // Ignore ffmpeg verbose output unless it's an error
        const output = data.toString();
        if (output.includes("Error") || output.includes("error")) {
          console.error("FFmpeg image conversion error:", output);
        }
      });

      ffmpeg.on("close", (code) => {
        if (code === 0 && buffer.length >= expectedSize) {
          const data = new Uint8Array(buffer.subarray(0, expectedSize));
          resolve({ data, width, height });
        } else {
          reject(
            new Error(`FFmpeg image conversion failed: exit code ${code}`)
          );
        }
      });

      ffmpeg.on("error", (error) => {
        reject(new Error(`Failed to run ffmpeg: ${error.message}`));
      });
    });
  }

  /**
   * Create placeholder image when thumbnail loading fails
   */
  #createPlaceholderImage(width: number, height: number): ImageData {
    const data = new Uint8Array(width * height * 3);

    // Create a more visible pattern with border
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = (y * width + x) * 3;

        // Create border
        if (x === 0 || x === width - 1 || y === 0 || y === height - 1) {
          data[index] = 255; // R - white border
          data[index + 1] = 255; // G
          data[index + 2] = 255; // B
        } else {
          // Create gradient pattern inside
          const centerX = width / 2;
          const centerY = height / 2;
          const distance = Math.sqrt((x - centerX) ** 2 + (y - centerY) ** 2);
          const maxDistance = Math.sqrt(centerX ** 2 + centerY ** 2);
          const intensity = Math.floor((1 - distance / maxDistance) * 150 + 50);

          data[index] = intensity; // R
          data[index + 1] = intensity; // G
          data[index + 2] = Math.min(255, intensity + 50); // B - slightly blue tint
        }
      }
    }

    return { data, width, height };
  }

  /**
   * Find closest terminal color for RGB values with improved algorithm
   */
  #findClosestColor(r: number, g: number, b: number): Color {
    // Calculate brightness
    const brightness = 0.299 * r + 0.587 * g + 0.114 * b;

    // Handle extreme brightness
    if (brightness < 20) return "black";
    if (brightness > 235) return "white";

    // Find dominant color channel
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;

    // If colors are very similar, use grayscale based on brightness
    if (delta < 20) {
      if (brightness < 60) return "black";
      if (brightness > 200) return "white";
      return "default";
    }

    // Enhanced color detection with better thresholds
    const threshold = 80;

    if (r === max) {
      // Red is dominant
      if (g > threshold && b < threshold) return "yellow"; // Red + Green
      if (b > threshold && g < threshold) return "magenta"; // Red + Blue
      if (g > threshold && b > threshold) return "white"; // Red + Green + Blue
      return "red";
    } else if (g === max) {
      // Green is dominant
      if (r > threshold && b < threshold) return "yellow"; // Green + Red (already handled)
      if (b > threshold && r < threshold) return "cyan"; // Green + Blue
      if (r > threshold && b > threshold) return "white"; // Green + Red + Blue
      return "green";
    } else {
      // Blue is dominant
      if (r > threshold && g < threshold) return "magenta"; // Blue + Red (already handled)
      if (g > threshold && r < threshold) return "cyan"; // Blue + Green (already handled)
      if (r > threshold && g > threshold) return "white"; // Blue + Red + Green
      return "blue";
    }
  }

  /**
   * Clear image cache
   */
  clearCache(): void {
    this.#imageCache.clear();
  }
}
