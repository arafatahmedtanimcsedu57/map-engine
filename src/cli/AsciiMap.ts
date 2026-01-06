import type { BoundingBox, LngLat } from '../data/types.ts';
import { COLORS } from '../render/CharGrid.ts';
import { RasterToAscii } from '../render/RasterToAscii.ts';

/**
 * Calculate bounding box from center, zoom, and terminal dimensions
 */
function calculateBounds(center: LngLat, zoom: number, cols: number, rows: number): BoundingBox {
  // Approximate degrees per character at different zoom levels
  const degreesPerTile = 360 / Math.pow(2, zoom);
  const charsPerTile = 8;
  const degreesPerChar = degreesPerTile / charsPerTile;

  const width = cols * degreesPerChar;
  const height = rows * degreesPerChar * 0.5; // Adjust for Mercator stretch

  return {
    minLng: center.lng - width / 2,
    maxLng: center.lng + width / 2,
    minLat: center.lat - height / 2,
    maxLat: center.lat + height / 2,
  };
}

/**
 * ASCII Map renderer using raster tiles
 */
export class AsciiMap {
  private renderer: RasterToAscii;
  private center: LngLat;
  private zoom: number;
  private cols: number;
  private rows: number;

  constructor(options: { center?: LngLat; zoom?: number; cols?: number; rows?: number } = {}) {
    this.renderer = new RasterToAscii();
    this.center = options.center ?? { lat: 23.8103, lng: 90.4125 }; // Dhaka
    this.zoom = options.zoom ?? 12;
    this.cols = options.cols ?? 80;
    this.rows = options.rows ?? 24;
  }

  /**
   * Render the map and return ASCII string
   */
  async render(): Promise<string> {
    const bounds = calculateBounds(this.center, this.zoom, this.cols, this.rows);

    // Fetch and render raster tiles
    console.error('Fetching map tiles...');
    const grid = await this.renderer.render(bounds, this.zoom, this.cols, this.rows);

    // Convert grid to string
    const lines: string[] = [];
    for (const row of grid) {
      lines.push(row.join(''));
    }
    const mapContent = lines.join('\n');

    // Render header and footer
    const header = this.renderHeader();
    const footer = this.renderFooter();

    return `${header}\n${mapContent}\n${footer}`;
  }

  /**
   * Render header bar
   */
  private renderHeader(): string {
    const title = 'ASCII MAP';
    const coords = `${this.center.lat.toFixed(4)}°N, ${this.center.lng.toFixed(4)}°E`;
    const zoomInfo = `Zoom: ${this.zoom}`;

    const line = '─'.repeat(this.cols);
    const info = ` ${title} │ ${coords} │ ${zoomInfo} `;
    const padding = ' '.repeat(Math.max(0, this.cols - info.length - 2));

    return (
      `${COLORS.brightWhite}┌${line}┐${COLORS.reset}\n` +
      `${COLORS.brightWhite}│${COLORS.bold}${info}${COLORS.reset}${padding}${COLORS.brightWhite}│${COLORS.reset}\n` +
      `${COLORS.brightWhite}├${line}┤${COLORS.reset}`
    );
  }

  /**
   * Render footer bar
   */
  private renderFooter(): string {
    const line = '─'.repeat(this.cols);
    const help = ' [h/j/k/l] Pan  [+/-] Zoom  [q] Quit ';
    const padding = ' '.repeat(Math.max(0, this.cols - help.length - 2));

    return (
      `${COLORS.brightWhite}├${line}┤${COLORS.reset}\n` +
      `${COLORS.brightWhite}│${COLORS.dim}${help}${padding}${COLORS.brightWhite}│${COLORS.reset}\n` +
      `${COLORS.brightWhite}└${line}┘${COLORS.reset}`
    );
  }

  /**
   * Pan the map
   */
  pan(direction: 'up' | 'down' | 'left' | 'right', amount: number = 0.1): void {
    const bounds = calculateBounds(this.center, this.zoom, this.cols, this.rows);
    const width = bounds.maxLng - bounds.minLng;
    const height = bounds.maxLat - bounds.minLat;

    switch (direction) {
      case 'up':
        this.center.lat += height * amount;
        break;
      case 'down':
        this.center.lat -= height * amount;
        break;
      case 'left':
        this.center.lng -= width * amount;
        break;
      case 'right':
        this.center.lng += width * amount;
        break;
    }

    // Clamp latitude
    this.center.lat = Math.max(-85, Math.min(85, this.center.lat));

    // Wrap longitude
    while (this.center.lng < -180) this.center.lng += 360;
    while (this.center.lng > 180) this.center.lng -= 360;
  }

  /**
   * Zoom the map
   */
  setZoom(delta: number): void {
    this.zoom = Math.max(1, Math.min(18, this.zoom + delta));
  }

  /**
   * Set center
   */
  setCenter(center: LngLat): void {
    this.center = center;
  }

  /**
   * Get current state
   */
  getState(): { center: LngLat; zoom: number } {
    return { center: { ...this.center }, zoom: this.zoom };
  }
}
