import { spawn } from "child_process";

export interface YouTubeVideoPreview {
  id: string;
  title: string;
  duration: string;
  thumbnail: string;
  url: string;
  uploader: string;
  view_count?: number;
  upload_date?: string;
}

export interface YouTubeSearchResult {
  videos: YouTubeVideoPreview[];
  total: number;
}

export class YouTubeBrowser {
  #tempDir: string;

  constructor(tempDir: string) {
    this.#tempDir = tempDir;
  }

  /**
   * Search for YouTube videos by query
   */
  async searchVideos(
    query: string,
    maxResults: number = 10
  ): Promise<YouTubeSearchResult> {
    return new Promise((resolve, reject) => {
      const ytDlp = spawn("yt-dlp", [
        "--dump-json",
        "--no-download",
        "--flat-playlist",
        "--playlist-end",
        maxResults.toString(),
        `ytsearch${maxResults}:${query}`,
      ]);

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
            const lines = jsonOutput
              .trim()
              .split("\n")
              .filter((line) => line.trim());
            const videos: YouTubeVideoPreview[] = [];

            for (const line of lines) {
              try {
                const info = JSON.parse(line);
                if (info.id && info.title) {
                  videos.push({
                    id: info.id,
                    title: info.title || "Unknown Title",
                    duration: this.#formatDuration(info.duration || 0),
                    thumbnail:
                      info.thumbnail ||
                      `https://img.youtube.com/vi/${info.id}/mqdefault.jpg`,
                    url: `https://www.youtube.com/watch?v=${info.id}`,
                    uploader: info.uploader || "Unknown",
                    view_count: info.view_count,
                    upload_date: info.upload_date,
                  });
                }
              } catch (parseError) {
                // Skip invalid JSON lines
                continue;
              }
            }

            resolve({
              videos,
              total: videos.length,
            });
          } catch (error) {
            reject(new Error(`Failed to parse search results: ${error}`));
          }
        } else {
          reject(new Error(`YouTube search failed: ${errorOutput}`));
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

  /**
   * Get trending videos
   */
  async getTrendingVideos(
    maxResults: number = 10
  ): Promise<YouTubeSearchResult> {
    return this.searchVideos("trending", maxResults);
  }

  /**
   * Get videos from a YouTube channel
   */
  async getChannelVideos(
    channelUrl: string,
    maxResults: number = 10
  ): Promise<YouTubeSearchResult> {
    return new Promise((resolve, reject) => {
      const ytDlp = spawn("yt-dlp", [
        "--dump-json",
        "--no-download",
        "--flat-playlist",
        "--playlist-end",
        maxResults.toString(),
        channelUrl,
      ]);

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
            const lines = jsonOutput
              .trim()
              .split("\n")
              .filter((line) => line.trim());
            const videos: YouTubeVideoPreview[] = [];

            for (const line of lines) {
              try {
                const info = JSON.parse(line);
                if (info.id && info.title) {
                  videos.push({
                    id: info.id,
                    title: info.title || "Unknown Title",
                    duration: this.#formatDuration(info.duration || 0),
                    thumbnail:
                      info.thumbnail ||
                      `https://img.youtube.com/vi/${info.id}/mqdefault.jpg`,
                    url: `https://www.youtube.com/watch?v=${info.id}`,
                    uploader: info.uploader || "Unknown",
                    view_count: info.view_count,
                    upload_date: info.upload_date,
                  });
                }
              } catch (parseError) {
                continue;
              }
            }

            resolve({
              videos,
              total: videos.length,
            });
          } catch (error) {
            reject(new Error(`Failed to parse channel videos: ${error}`));
          }
        } else {
          reject(new Error(`Channel videos fetch failed: ${errorOutput}`));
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
}
