import { spawn } from "child_process";
import fs from "fs";
import path from "path";

export interface YouTubeVideoInfo {
  title: string;
  duration: string;
  quality: string;
}

export class YouTubeDownloader {
  #tempDir: string;

  constructor(tempDir: string) {
    this.#tempDir = tempDir;

    // Create temp directory if it doesn't exist
    if (!fs.existsSync(this.#tempDir)) {
      fs.mkdirSync(this.#tempDir, { recursive: true });
    }
  }

  static isYouTubeUrl(url: string): boolean {
    const youtubeRegex =
      /^(https?:\/\/)?(www\.)?(youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/v\/)/;
    return youtubeRegex.test(url);
  }

  async getVideoInfo(url: string): Promise<YouTubeVideoInfo> {
    return new Promise((resolve, reject) => {
      const ytDlp = spawn("yt-dlp", ["--dump-json", "--no-download", url]);

      let jsonOutput = "";
      let errorOutput = "";

      ytDlp.stdout?.on("data", (data) => {
        jsonOutput += data.toString();
      });

      ytDlp.stderr?.on("data", (data) => {
        errorOutput += data.toString();
      });

      ytDlp.on("close", (code) => {
        if (code === 0) {
          try {
            const info = JSON.parse(jsonOutput.trim().split("\n")[0]);
            resolve({
              title: info.title || "Unknown Title",
              duration: this.#formatDuration(info.duration || 0),
              quality: "auto",
            });
          } catch (error) {
            reject(new Error(`Failed to parse video info: ${error}`));
          }
        } else {
          reject(new Error(`yt-dlp failed: ${errorOutput}`));
        }
      });

      ytDlp.on("error", (error) => {
        reject(
          new Error(
            `Failed to run yt-dlp: ${error.message}. Make sure yt-dlp is installed.`
          )
        );
      });
    });
  }

  async downloadVideo(
    url: string,
    quality: "best" | "worst" | "bestvideo+bestaudio" = "best"
  ): Promise<string> {
    try {
      console.log("🔗 Checking YouTube video accessibility...");

      // Get video info first
      const info = await this.getVideoInfo(url);
      console.log(`📹 Video: "${info.title}"`);
      console.log(`⏱️  Duration: ${info.duration}`);

      // Create safe filename
      const safeTitle = info.title
        .replace(/[^\w\s-]/g, "")
        .replace(/\s+/g, "_")
        .substring(0, 50);

      const outputTemplate = path.join(
        this.#tempDir,
        `youtube_${safeTitle}_${Date.now()}.%(ext)s`
      );

      console.log("⬇️  Downloading YouTube video...");

      return new Promise((resolve, reject) => {
        const ytDlp = spawn("yt-dlp", [
          "-f",
          quality === "bestvideo+bestaudio" ? "best[ext=mp4]" : quality,
          "--merge-output-format",
          "mp4",
          "-o",
          outputTemplate,
          "--no-playlist",
          "--progress",
          url,
        ]);

        let outputPath = "";
        let errorOutput = "";

        ytDlp.stdout?.on("data", (data) => {
          const output = data.toString();
          process.stdout.write(output);

          // Try to extract the output filename from yt-dlp output
          const match = output.match(/\[download\] Destination: (.+)/);
          if (match) {
            outputPath = match[1];
          }
        });

        ytDlp.stderr?.on("data", (data) => {
          const output = data.toString();
          errorOutput += output;

          // yt-dlp prints progress to stderr
          if (output.includes("%") || output.includes("ETA")) {
            process.stdout.write(`\r📥 ${output.trim()}`);
          }
        });

        ytDlp.on("close", (code) => {
          if (code === 0) {
            console.log("\n✅ YouTube video downloaded successfully!");

            // If we didn't capture the exact path, try to find it
            if (!outputPath) {
              try {
                const files = fs.readdirSync(this.#tempDir);
                const videoFile = files.find(
                  (file) =>
                    file.startsWith(`youtube_${safeTitle}`) &&
                    (file.endsWith(".mp4") ||
                      file.endsWith(".webm") ||
                      file.endsWith(".mkv"))
                );
                if (videoFile) {
                  outputPath = path.join(this.#tempDir, videoFile);
                }
              } catch (error) {
                reject(new Error("Downloaded video file not found"));
                return;
              }
            }

            if (outputPath && fs.existsSync(outputPath)) {
              resolve(outputPath);
            } else {
              reject(new Error("Downloaded video file not found"));
            }
          } else {
            reject(
              new Error(`yt-dlp failed with code ${code}: ${errorOutput}`)
            );
          }
        });

        ytDlp.on("error", (error) => {
          reject(
            new Error(
              `Failed to run yt-dlp: ${error.message}. Make sure yt-dlp is installed.`
            )
          );
        });
      });
    } catch (error) {
      throw new Error(
        `Failed to download YouTube video: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  #formatDuration(seconds: number): string {
    if (!seconds || seconds === 0) return "0:00";

    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = Math.floor(seconds % 60);

    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, "0")}:${remainingSeconds
        .toString()
        .padStart(2, "0")}`;
    }
    return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
  }

  cleanup(): void {
    try {
      if (fs.existsSync(this.#tempDir)) {
        const files = fs.readdirSync(this.#tempDir);
        files.forEach((file) => {
          if (file.startsWith("youtube_")) {
            try {
              const filePath = path.join(this.#tempDir, file);
              fs.unlinkSync(filePath);
            } catch (error) {
              // Ignore individual file cleanup errors
            }
          }
        });
      }
    } catch (error) {
      // Ignore cleanup errors
    }
  }
}
