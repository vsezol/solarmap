#!/usr/bin/env node

import { Canvas } from "./canvas.js";
import { getSettings } from "./get-settings.js";
import { Keyboard } from "./keyboard.js";
import { Terminal } from "./terminal.js";
import { VideoPlayer } from "./video-player.js";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const videoPathArg = process.argv[2];

const settings = getSettings();
const terminal = new Terminal();
const keyboard = new Keyboard();

let canvas = new Canvas();
let videoPlayer = new VideoPlayer(canvas);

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

async function autoStartVideo(): Promise<void> {
  try {
    // Auto-load demo video
    const videoPath = path.join(process.cwd(), videoPathArg);

    console.log("Loading video file:", videoPath);
    console.log("Extracting video frames and audio track...");

    // Load video with full canvas size
    await videoPlayer.loadVideo(videoPath, canvas.width, canvas.height);

    console.log(`✓ Loaded ${videoPlayer.totalFrames} frames`);
    console.log("✓ Audio extraction completed");
    console.log("🎬 Starting auto-playback with sound...");

    // Auto-start playback
    videoPlayer.play();
  } catch (error) {
    console.error(
      "❌ Error loading video:",
      error instanceof Error ? error.message : String(error)
    );
    console.error(
      `Make sure ffmpeg is installed and video file exists at: ${videoPathArg}`
    );
  }
}

// Initialize
terminal.hideCursor();

console.log("🎥 Auto Video Player with Sound starting...");
console.log("Video will load and play automatically with synchronized audio");

// Start animation loop
animate();

// Auto-load and play video after 1 second
setTimeout(() => {
  autoStartVideo();
}, 1000);

// Cleanup on process termination
process.on("SIGINT", () => {
  console.log("\n🛑 Stopping video player...");
  videoPlayer.cleanup();
  process.exit(0);
});

process.on("SIGTERM", () => {
  videoPlayer.cleanup();
  process.exit(0);
});
