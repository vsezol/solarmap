import { Canvas } from "./canvas.js";
import { Color } from "./color.js";
import { YouTubeVideoPreview } from "./youtube-browser.js";
import { ImageRenderer, ImageData } from "./image-renderer.js";

export interface GridItem extends YouTubeVideoPreview {
  selected?: boolean;
  thumbnailData?: ImageData;
}

export class VideoGrid {
  #canvas: Canvas;
  #imageRenderer: ImageRenderer;
  #items: GridItem[] = [];
  #selectedIndex: number = 0;
  #scrollOffset: number = 0;
  #itemsPerRow: number = 2;
  #itemHeight: number = 12;
  #itemWidth: number;
  #maxVisibleRows: number;
  #thumbnailWidth: number = 32;
  #thumbnailHeight: number = 24;
  #loadingThumbnails: Set<string> = new Set();

  constructor(canvas: Canvas, tempDir: string) {
    this.#canvas = canvas;
    this.#imageRenderer = new ImageRenderer(tempDir);
    this.#itemWidth = Math.floor(canvas.width / this.#itemsPerRow) - 4;
    this.#maxVisibleRows = Math.floor(canvas.height / this.#itemHeight) - 2;
  }

  async setItems(items: YouTubeVideoPreview[]): Promise<void> {
    this.#items = items.map((item, index) => ({
      ...item,
      selected: index === this.#selectedIndex,
    }));

    this.#updateSelection();

    // Start loading thumbnails for visible items
    this.#loadVisibleThumbnails();
  }

  getSelectedItem(): YouTubeVideoPreview | null {
    return this.#items[this.#selectedIndex] || null;
  }

  moveUp(): void {
    if (this.#selectedIndex >= this.#itemsPerRow) {
      this.#selectedIndex -= this.#itemsPerRow;
      this.#updateSelection();
      this.#updateScroll();
    }
  }

  moveDown(): void {
    if (this.#selectedIndex + this.#itemsPerRow < this.#items.length) {
      this.#selectedIndex += this.#itemsPerRow;
      this.#updateSelection();
      this.#updateScroll();
    }
  }

  moveLeft(): void {
    if (this.#selectedIndex % this.#itemsPerRow > 0) {
      this.#selectedIndex--;
      this.#updateSelection();
      this.#updateScroll();
    }
  }

  moveRight(): void {
    if (
      this.#selectedIndex % this.#itemsPerRow < this.#itemsPerRow - 1 &&
      this.#selectedIndex + 1 < this.#items.length
    ) {
      this.#selectedIndex++;
      this.#updateSelection();
      this.#updateScroll();
    }
  }

  #updateSelection(): void {
    this.#items.forEach((item, index) => {
      item.selected = index === this.#selectedIndex;
    });
  }

  #updateScroll(): void {
    const selectedRow = Math.floor(this.#selectedIndex / this.#itemsPerRow);

    if (selectedRow < this.#scrollOffset) {
      this.#scrollOffset = selectedRow;
    } else if (selectedRow >= this.#scrollOffset + this.#maxVisibleRows) {
      this.#scrollOffset = selectedRow - this.#maxVisibleRows + 1;
    }

    // Load thumbnails for newly visible items
    this.#loadVisibleThumbnails();
  }

  /**
   * Load thumbnails for currently visible items
   */
  async #loadVisibleThumbnails(): Promise<void> {
    const visibleItems = this.#getVisibleItems();

    for (const item of visibleItems) {
      if (
        !item.thumbnailData &&
        !this.#loadingThumbnails.has(item.id) &&
        item.thumbnail
      ) {
        this.#loadingThumbnails.add(item.id);
        console.log(`🔄 Loading thumbnail for "${item.title}": ${item.thumbnail}`);

        try {
          // Load thumbnail image
          const thumbnailData = await this.#imageRenderer.loadImage(
            item.thumbnail,
            this.#thumbnailWidth,
            this.#thumbnailHeight
          );

          // Find the item in the array and update it
          const itemIndex = this.#items.findIndex((i) => i.id === item.id);
          if (itemIndex !== -1) {
            this.#items[itemIndex].thumbnailData = thumbnailData;
          }
        } catch (error) {
          console.warn(`Failed to load thumbnail for ${item.title}:`, error);
        } finally {
          this.#loadingThumbnails.delete(item.id);
        }
      }
    }
  }

  render(): void {
    this.#canvas.clear();

    // Header
    this.#canvas.text(2, 2, "🎬 YouTube Video Browser", "cyan");
    this.#canvas.text(
      2,
      4,
      "Use arrow keys to navigate, Enter to select, 's' to search, 'q' to quit",
      "yellow"
    );

    // Grid
    const startY = 6;
    const visibleItems = this.#getVisibleItems();

    visibleItems.forEach((item, index) => {
      const row = Math.floor(index / this.#itemsPerRow);
      const col = index % this.#itemsPerRow;

      const x = 2 + col * (this.#itemWidth + 4);
      const y = startY + row * this.#itemHeight;

      this.#renderVideoItem(item, x, y);
    });

    // Scrollbar
    if (this.#items.length > this.#maxVisibleRows * this.#itemsPerRow) {
      this.#renderScrollbar();
    }

    // Status bar
    const statusY = this.#canvas.height - 2;
    const statusText = `${this.#selectedIndex + 1}/${
      this.#items.length
    } videos`;
    this.#canvas.text(2, statusY, statusText, "white");
  }

  #getVisibleItems(): GridItem[] {
    const startIndex = this.#scrollOffset * this.#itemsPerRow;
    const endIndex = startIndex + this.#maxVisibleRows * this.#itemsPerRow;
    return this.#items.slice(startIndex, endIndex);
  }

  #renderVideoItem(item: GridItem, x: number, y: number): void {
    const borderColor: Color = item.selected ? "cyan" : "white";
    const textColor: Color = item.selected ? "yellow" : "white";

    // Border
    this.#canvas.rect(
      x,
      y,
      x + this.#itemWidth,
      y + this.#itemHeight - 1,
      borderColor
    );

    // Background for selected item
    if (item.selected) {
      this.#canvas.bgRect(
        x + 1,
        y + 1,
        x + this.#itemWidth - 1,
        y + this.#itemHeight - 2,
        "blue"
      );
    }

    // Thumbnail area
    const thumbnailX = x + 2;
    const thumbnailY = y + 1;

    if (item.thumbnailData) {
      // Render actual thumbnail
      this.#imageRenderer.renderImage(
        this.#canvas,
        item.thumbnailData,
        thumbnailX,
        thumbnailY
      );
    } else {
      // Render placeholder
      this.#canvas.rect(
        thumbnailX,
        thumbnailY,
        thumbnailX + this.#thumbnailWidth - 1,
        thumbnailY + this.#thumbnailHeight - 1,
        "default"
      );

      // Loading indicator or placeholder
      if (this.#loadingThumbnails.has(item.id)) {
        this.#canvas.text(
          thumbnailX + 2,
          thumbnailY + Math.floor(this.#thumbnailHeight / 2),
          "Loading...",
          "yellow"
        );
      } else {
        this.#canvas.text(
          thumbnailX + Math.floor(this.#thumbnailWidth / 2) - 1,
          thumbnailY + Math.floor(this.#thumbnailHeight / 2),
          "🎬",
          "cyan"
        );
      }
    }

    // Text area (next to thumbnail)
    const textX = thumbnailX + this.#thumbnailWidth + 2;
    const textAreaWidth = this.#itemWidth - this.#thumbnailWidth - 6;

    // Title (truncated)
    const maxTitleLength = Math.floor(textAreaWidth / 2) - 2;
    const truncatedTitle =
      item.title.length > maxTitleLength
        ? item.title.substring(0, maxTitleLength - 3) + "..."
        : item.title;

    this.#canvas.text(textX, thumbnailY, truncatedTitle, textColor);

    // Duration
    this.#canvas.text(textX, thumbnailY + 2, `⏱️  ${item.duration}`, "green");

    // Uploader
    const maxUploaderLength = Math.floor(textAreaWidth / 2) - 2;
    const truncatedUploader =
      item.uploader.length > maxUploaderLength
        ? item.uploader.substring(0, maxUploaderLength - 3) + "..."
        : item.uploader;

    this.#canvas.text(
      textX,
      thumbnailY + 4,
      `👤 ${truncatedUploader}`,
      "magenta"
    );

    // Views (if available)
    if (item.view_count) {
      const viewsText = this.#formatViews(item.view_count);
      this.#canvas.text(textX, thumbnailY + 6, `👁️  ${viewsText}`, "default");
    }

    // Selection indicator
    if (item.selected) {
      this.#canvas.text(x + this.#itemWidth - 2, y + 1, "►", "yellow");
    }
  }

  #renderScrollbar(): void {
    const scrollbarX = this.#canvas.width - 2;
    const scrollbarHeight = this.#canvas.height - 8;
    const scrollbarY = 6;

    // Scrollbar track
    for (let i = 0; i < scrollbarHeight; i++) {
      this.#canvas.set(scrollbarX, scrollbarY + i, "default");
    }

    // Scrollbar thumb
    const totalRows = Math.ceil(this.#items.length / this.#itemsPerRow);
    const thumbHeight = Math.max(
      1,
      Math.floor((this.#maxVisibleRows / totalRows) * scrollbarHeight)
    );
    const thumbPosition = Math.floor(
      (this.#scrollOffset / (totalRows - this.#maxVisibleRows)) *
        (scrollbarHeight - thumbHeight)
    );

    for (let i = 0; i < thumbHeight; i++) {
      this.#canvas.set(scrollbarX, scrollbarY + thumbPosition + i, "cyan");
    }
  }

  #formatViews(views: number): string {
    if (views >= 1000000) {
      return `${(views / 1000000).toFixed(1)}M`;
    } else if (views >= 1000) {
      return `${(views / 1000).toFixed(1)}K`;
    }
    return views.toString();
  }
}
