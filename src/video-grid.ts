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
  #itemsPerRow: number = 1;
  #itemHeight: number = 50;
  #itemWidth: number;
  #maxVisibleRows: number;
  #thumbnailWidth: number = 160;
  #thumbnailHeight: number = 120;
  #loadingThumbnails: Set<string> = new Set();

  constructor(canvas: Canvas, tempDir: string) {
    this.#canvas = canvas;
    this.#imageRenderer = new ImageRenderer(tempDir);
    this.#itemWidth = canvas.width - 4;
    this.#maxVisibleRows = 1; // Показываем только 1 видео за раз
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
    if (this.#selectedIndex > 0) {
      this.#selectedIndex--;
      this.#updateSelection();
      this.#updateScroll();
    }
  }

  moveDown(): void {
    if (this.#selectedIndex < this.#items.length - 1) {
      this.#selectedIndex++;
      this.#updateSelection();
      this.#updateScroll();
    }
  }

  moveLeft(): void {
    // Не используется в режиме одного видео
  }

  moveRight(): void {
    // Не используется в режиме одного видео
  }

  #updateSelection(): void {
    this.#items.forEach((item, index) => {
      item.selected = index === this.#selectedIndex;
    });
  }

  #updateScroll(): void {
    // Показываем только выбранное видео
    this.#scrollOffset = this.#selectedIndex;

    // Load thumbnail for current item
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
        console.log(
          `🔄 Loading thumbnail for "${item.title}": ${item.thumbnail}`
        );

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

    // Single video centered on screen
    const visibleItems = this.#getVisibleItems();

    if (visibleItems.length > 0) {
      const item = visibleItems[0];

      // Center the video item on screen
      const x = 2;
      const y = 6;

      this.#renderVideoItem(item, x, y);
    }

    // Status bar - показываем текущее видео
    const statusY = this.#canvas.height - 2;
    const statusText = `${this.#selectedIndex + 1}/${
      this.#items.length
    } videos - Use ↑↓ to navigate`;
    this.#canvas.text(2, statusY, statusText, "white");
  }

  #getVisibleItems(): GridItem[] {
    // Возвращаем только текущий выбранный элемент
    return this.#items.slice(this.#scrollOffset, this.#scrollOffset + 1);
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

      // Loading indicator for big thumbnails
      if (this.#loadingThumbnails.has(item.id)) {
        // Center loading text in big thumbnail area
        this.#canvas.text(
          thumbnailX + Math.floor(this.#thumbnailWidth / 2) - 6,
          thumbnailY + Math.floor(this.#thumbnailHeight / 2) - 3,
          "🔄 Loading Preview...",
          "yellow"
        );
        this.#canvas.text(
          thumbnailX + Math.floor(this.#thumbnailWidth / 2) - 10,
          thumbnailY + Math.floor(this.#thumbnailHeight / 2) - 1,
          "Large Preview Mode 160x120",
          "cyan"
        );
      } else {
        // Big placeholder
        this.#canvas.text(
          thumbnailX + Math.floor(this.#thumbnailWidth / 2) - 1,
          thumbnailY + Math.floor(this.#thumbnailHeight / 2) - 4,
          "🎬",
          "cyan"
        );
        this.#canvas.text(
          thumbnailX + Math.floor(this.#thumbnailWidth / 2) - 6,
          thumbnailY + Math.floor(this.#thumbnailHeight / 2) - 2,
          "BIG PLACEHOLDER",
          "default"
        );
        this.#canvas.text(
          thumbnailX + Math.floor(this.#thumbnailWidth / 2) - 5,
          thumbnailY + Math.floor(this.#thumbnailHeight / 2),
          "160x120 PIXELS",
          "yellow"
        );
        this.#canvas.text(
          thumbnailX + Math.floor(this.#thumbnailWidth / 2) - 5,
          thumbnailY + Math.floor(this.#thumbnailHeight / 2) + 2,
          "High Detail Mode",
          "green"
        );
      }
    }

    // Text area (next to big thumbnail)
    const textX = thumbnailX + this.#thumbnailWidth + 5;
    const textY = thumbnailY + 3;
    const textAreaWidth = this.#itemWidth - this.#thumbnailWidth - 10;

    // Title (with proper spacing for huge thumbnails)
    const maxTitleLength = Math.floor(textAreaWidth / 2);
    let title = item.title;

    // Split title into multiple lines if too long
    const titleLines: string[] = [];
    while (title.length > maxTitleLength && titleLines.length < 3) {
      const line = title.substring(0, maxTitleLength);
      const lastSpace = line.lastIndexOf(" ");
      if (lastSpace > maxTitleLength * 0.7) {
        titleLines.push(line.substring(0, lastSpace));
        title = title.substring(lastSpace + 1);
      } else {
        titleLines.push(line);
        title = title.substring(maxTitleLength);
      }
    }
    if (title.length > 0) {
      titleLines.push(
        title.length > maxTitleLength
          ? title.substring(0, maxTitleLength - 3) + "..."
          : title
      );
    }

    // Render title lines with good spacing
    titleLines.forEach((line, index) => {
      this.#canvas.text(textX, textY + index * 2, line, textColor);
    });

    const nextLineY = textY + titleLines.length * 2 + 2;

    // Duration
    this.#canvas.text(textX, nextLineY, `⏱️  ${item.duration}`, "green");

    // Uploader
    const maxUploaderLength = Math.floor(textAreaWidth / 2) - 4;
    const truncatedUploader =
      item.uploader.length > maxUploaderLength
        ? item.uploader.substring(0, maxUploaderLength - 3) + "..."
        : item.uploader;

    this.#canvas.text(
      textX,
      nextLineY + 2,
      `👤 ${truncatedUploader}`,
      "magenta"
    );

    // Views
    if (item.view_count) {
      const viewsText = this.#formatViews(item.view_count);
      this.#canvas.text(
        textX,
        nextLineY + 4,
        `👁️  ${viewsText} views`,
        "default"
      );
    }

    // Upload date
    if (item.upload_date) {
      const uploadDate = new Date(item.upload_date).toLocaleDateString();
      this.#canvas.text(textX, nextLineY + 6, `📅 ${uploadDate}`, "yellow");
    }

    // Instructions
    this.#canvas.text(textX, nextLineY + 8, "Press Enter to play ►", "cyan");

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
