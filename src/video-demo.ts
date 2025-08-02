import { Canvas } from "./canvas.js";
import { getSettings } from "./get-settings.js";
import { Keyboard } from "./keyboard.js";
import { Terminal } from "./terminal.js";
import { VideoPlayer } from "./video-player.js";
import { YouTubeDownloader } from "./youtube-downloader.js";
import { YouTubeBrowser, YouTubeVideoPreview } from "./youtube-browser.js";
import { VideoGrid } from "./video-grid.js";
import { SearchInterface, SearchOptions } from "./search-interface.js";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Application states
enum AppState {
  SEARCH,
  GRID,
  PLAYING,
}

let currentState = AppState.SEARCH;
const settings = getSettings();
const terminal = new Terminal();
const keyboard = new Keyboard();

let canvas = new Canvas();
let videoPlayer = new VideoPlayer(canvas);
let youtubeDownloader = new YouTubeDownloader(
  path.join(__dirname, "..", "temp")
);
let youtubeBrowser = new YouTubeBrowser(path.join(__dirname, "..", "temp"));
let videoGrid = new VideoGrid(canvas, path.join(__dirname, "..", "temp"));
let searchInterface = new SearchInterface(canvas, keyboard);

let isLoading = false;
let loadingMessage = "";

// Handle terminal resize
terminal.onResize(() => {
  canvas = new Canvas();
  videoPlayer = new VideoPlayer(canvas);
  videoGrid = new VideoGrid(canvas, path.join(__dirname, "..", "temp"));
  searchInterface = new SearchInterface(canvas, keyboard);
});

// Keyboard handling
keyboard.on((key) => {
  // Search interface gets priority
  if (searchInterface.handleKey(key)) {
    return;
  }

  switch (currentState) {
    case AppState.SEARCH:
      handleSearchKeys(key);
      break;
    case AppState.GRID:
      handleGridKeys(key);
      break;
    case AppState.PLAYING:
      handlePlayingKeys(key);
      break;
  }
});

function handleSearchKeys(key: string): void {
  switch (key) {
    case "s":
      searchInterface.show(handleSearch, () => {
        // Search cancelled, start with trending
        handleSearch({ query: "trending", type: "trending" });
      });
      break;
    case "t":
      handleSearch({ query: "trending", type: "trending" });
      break;
    case "q":
      process.exit(0);
      break;
  }
}

function handleGridKeys(key: string): void {
  switch (key) {
    case "up":
      videoGrid.moveUp();
      break;
    case "down":
      videoGrid.moveDown();
      break;
    case "left":
      videoGrid.moveLeft();
      break;
    case "right":
      videoGrid.moveRight();
      break;
    case "return":
      const selectedVideo = videoGrid.getSelectedItem();
      if (selectedVideo) {
        playSelectedVideo(selectedVideo);
      }
      break;
    case "s":
      currentState = AppState.SEARCH;
      searchInterface.show(handleSearch, () => {
        currentState = AppState.GRID;
      });
      break;
    case "q":
      currentState = AppState.SEARCH;
      break;
  }
}

function handlePlayingKeys(key: string): void {
  switch (key) {
    case "c":
      videoPlayer.toggleDisplayMode();
      break;
    case "q":
      videoPlayer.cleanup();
      currentState = AppState.GRID;
      break;
    case "escape":
      videoPlayer.cleanup();
      currentState = AppState.GRID;
      break;
  }
}

async function handleSearch(options: SearchOptions): Promise<void> {
  isLoading = true;
  loadingMessage = `🔍 Searching for "${options.query}"...`;

  try {
    let result;

    if (options.type === "trending") {
      result = await youtubeBrowser.getTrendingVideos(20);
    } else {
      result = await youtubeBrowser.searchVideos(options.query, 20);
    }

    videoGrid.setItems(result.videos);
    currentState = AppState.GRID;
    isLoading = false;
  } catch (error) {
    console.error("Search failed:", error);
    isLoading = false;
    loadingMessage = `❌ Search failed: ${
      error instanceof Error ? error.message : String(error)
    }`;
    setTimeout(() => {
      currentState = AppState.SEARCH;
    }, 3000);
  }
}

async function playSelectedVideo(video: YouTubeVideoPreview): Promise<void> {
  isLoading = true;
  loadingMessage = `📺 Loading "${video.title}"...`;
  currentState = AppState.PLAYING;

  try {
    console.log("🎬 Loading video:", video.title);
    console.log("📋 URL:", video.url);

    // Download YouTube video
    const videoPath = await youtubeDownloader.downloadVideo(video.url, "best");
    console.log("🎯 Downloaded to:", videoPath);

    console.log("🔄 Extracting video frames and audio track...");

    // Load video with full canvas size
    await videoPlayer.loadVideo(videoPath, canvas.width, canvas.height);

    console.log(`✅ Loaded ${videoPlayer.totalFrames} frames`);
    console.log("🔊 Audio extraction completed");
    console.log("🎬 Starting playback...");

    isLoading = false;

    // Auto-start playback
    videoPlayer.play();
  } catch (error) {
    console.error("Failed to play video:", error);
    isLoading = false;
    currentState = AppState.GRID;

    // Show error briefly
    loadingMessage = `❌ Failed to play video: ${
      error instanceof Error ? error.message : String(error)
    }`;
    setTimeout(() => {
      loadingMessage = "";
    }, 3000);
  }
}

const animate = (): void => {
  canvas.clear();

  if (isLoading && loadingMessage) {
    // Show loading screen
    canvas.text(
      canvas.center.x - Math.floor(loadingMessage.length / 2),
      canvas.center.y,
      loadingMessage,
      "cyan"
    );
  } else {
    // Render current state
    switch (currentState) {
      case AppState.SEARCH:
        renderSearchScreen();
        break;
      case AppState.GRID:
        videoGrid.render();
        break;
      case AppState.PLAYING:
        videoPlayer.render();
        break;
    }
  }

  // Search interface always renders on top if active
  if (searchInterface.isActive) {
    searchInterface.render();
  }

  terminal.partialWrite(canvas.frame());
  setTimeout(() => animate(), Math.round(1000 / settings.fps));
};

function renderSearchScreen(): void {
  canvas.text(
    canvas.center.x - 15,
    canvas.center.y - 6,
    "🎬 YouTube Video Browser",
    "cyan"
  );
  canvas.text(
    canvas.center.x - 12,
    canvas.center.y - 3,
    "Press 's' to search videos",
    "yellow"
  );
  canvas.text(
    canvas.center.x - 12,
    canvas.center.y - 2,
    "Press 't' for trending videos",
    "yellow"
  );
  canvas.text(
    canvas.center.x - 8,
    canvas.center.y - 1,
    "Press 'q' to quit",
    "yellow"
  );

  canvas.text(
    canvas.center.x - 20,
    canvas.center.y + 2,
    "💡 Make sure yt-dlp and ffmpeg are installed!",
    "green"
  );
}

// Initialize
terminal.hideCursor();

console.log("🎥 Enhanced YouTube Video Browser");
console.log("📺 Browse and play YouTube videos in terminal");
console.log("🔍 Search, browse trending, and enjoy!");

// Start animation loop
animate();

// Cleanup on process termination
process.on("SIGINT", () => {
  console.log("\n🛑 Stopping video browser...");
  videoPlayer.cleanup();
  youtubeDownloader.cleanup();
  process.exit(0);
});

process.on("SIGTERM", () => {
  videoPlayer.cleanup();
  youtubeDownloader.cleanup();
  process.exit(0);
});
