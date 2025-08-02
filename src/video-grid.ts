import { Canvas } from "./canvas.js";
import { Color } from "./color.js";
import { YouTubeVideoPreview } from "./youtube-browser.js";

export interface GridItem extends YouTubeVideoPreview {
  selected?: boolean;
}

export class VideoGrid {
  #canvas: Canvas;
  #items: GridItem[] = [];
  #selectedIndex: number = 0;
  #scrollOffset: number = 0;
  #itemsPerRow: number = 2;
  #itemHeight: number = 8;
  #itemWidth: number;
  #maxVisibleRows: number;

  constructor(canvas: Canvas) {
    this.#canvas = canvas;
    this.#itemWidth = Math.floor(canvas.width / this.#itemsPerRow) - 4;
    this.#maxVisibleRows = Math.floor(canvas.height / this.#itemHeight) - 2;
  }

  setItems(items: YouTubeVideoPreview[]): void {
    this.#items = items.map((item, index) => ({
      ...item,
      selected: index === this.#selectedIndex,
    }));
    this.#updateSelection();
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

    // Title (truncated)
    const maxTitleLength = Math.floor(this.#itemWidth / 2) - 2;
    const truncatedTitle =
      item.title.length > maxTitleLength
        ? item.title.substring(0, maxTitleLength - 3) + "..."
        : item.title;

    this.#canvas.text(x + 2, y + 1, truncatedTitle, textColor);

    // Duration
    this.#canvas.text(x + 2, y + 2, `⏱️  ${item.duration}`, "green");

    // Uploader
    const maxUploaderLength = Math.floor(this.#itemWidth / 2) - 2;
    const truncatedUploader =
      item.uploader.length > maxUploaderLength
        ? item.uploader.substring(0, maxUploaderLength - 3) + "..."
        : item.uploader;

    this.#canvas.text(x + 2, y + 3, `👤 ${truncatedUploader}`, "magenta");

    // Views (if available)
    if (item.view_count) {
      const viewsText = this.#formatViews(item.view_count);
      this.#canvas.text(x + 2, y + 4, `👁️  ${viewsText}`, "default");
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
