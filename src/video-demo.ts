#!/usr/bin/env node

import { Canvas } from "./canvas.js";
import { getSettings } from "./get-settings.js";
import { Keyboard } from "./keyboard.js";
import { Terminal } from "./terminal.js";
import { VideoPlayer } from "./video-player.js";
import { YouTubeDownloader } from "./youtube-downloader.js";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const videoPathArg = process.argv[2];

if (!videoPathArg) {
  console.error("❌ Usage: npm run video-demo <video-path-or-youtube-url>");
  console.error("Examples:");
  console.error("  npm run video-demo ./media/demo.mp4");
  console.error("  npm run video-demo https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  process.exit(1);
}

const settings = getSettings();
const terminal = new Terminal();
const keyboard = new Keyboard();

let canvas = new Canvas();
let videoPlayer = new VideoPlayer(canvas);
let youtubeDownloader = new YouTubeDownloader(path.join(__dirname, "..", "temp"));

// Handle terminal resize
terminal.onResize(() => {
  canvas = new Canvas();
  videoPlayer = new VideoPlayer(canvas);
});

keyboard.on((key) => {
  switch (key) {
    case "c":
      videoPlayer.toggleDisplayMode();
      break;
  }
});

const animate = (): void => {
  canvas.clear();

  // Simply render the video player
  videoPlayer.render();

  terminal.partialWrite(canvas.frame());

  setTimeout(() => animate(), Math.round(1000 / settings.fps));
};

async function loadAndPlayVideo(): Promise<void> {
  try {
    let videoPath: string;
    
    // Check if input is YouTube URL
    if (YouTubeDownloader.isYouTubeUrl(videoPathArg)) {
      console.log("🎬 YouTube URL detected!");
      console.log("📋 URL:", videoPathArg);
      
      // Download YouTube video
      videoPath = await youtubeDownloader.downloadVideo(videoPathArg, 'best');
      console.log("🎯 Downloaded to:", videoPath);
    } else {
      // Local file path
      videoPath = path.resolve(process.cwd(), videoPathArg);
      console.log("📁 Local video file:", videoPath);
    }

    console.log("🔄 Extracting video frames and audio track...");

    // Load video with full canvas size
    await videoPlayer.loadVideo(videoPath, canvas.width, canvas.height);

    console.log(`✅ Loaded ${videoPlayer.totalFrames} frames`);
    console.log("🔊 Audio extraction completed");
    console.log("🎬 Starting auto-playback with sound...");

    // Auto-start playback
    videoPlayer.play();
    
  } catch (error) {
    console.error(
      "❌ Error loading video:",
      error instanceof Error ? error.message : String(error)
    );
    
    if (YouTubeDownloader.isYouTubeUrl(videoPathArg)) {
      console.error("💡 Tips for YouTube videos:");
      console.error("  - Make sure the video is not age-restricted");
      console.error("  - Try a different video if this one fails");
      console.error("  - Check your internet connection");
      console.error("  - Install yt-dlp: brew install yt-dlp (macOS) or apt install yt-dlp (Ubuntu)");
    } else {
      console.error(`Make sure ffmpeg is installed and video file exists at: ${videoPathArg}`);
    }
  }
}

// Initialize
terminal.hideCursor();

console.log("🎥 Enhanced Video Player with YouTube Support");
console.log("📺 Supports local files and YouTube URLs");
console.log("⌨️  Press 'c' to toggle color/grayscale mode");

// Start animation loop
animate();

// Load and start video
loadAndPlayVideo();

// Cleanup on process termination
process.on("SIGINT", () => {
  console.log("\n🛑 Stopping video player...");
  videoPlayer.cleanup();
  youtubeDownloader.cleanup();
  process.exit(0);
});

process.on("SIGTERM", () => {
  videoPlayer.cleanup();
  youtubeDownloader.cleanup();
  process.exit(0);
});
