import type { BoundingBox, FeatureType, LngLat } from '../data/types.ts';

/**
 * ANSI color codes for terminal output
 */
export const COLORS = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',

  // Foreground colors
  black: '\x1b[30m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',

  // Bright foreground
  brightBlack: '\x1b[90m',
  brightRed: '\x1b[91m',
  brightGreen: '\x1b[92m',
  brightYellow: '\x1b[93m',
  brightBlue: '\x1b[94m',
  brightMagenta: '\x1b[95m',
  brightCyan: '\x1b[96m',
  brightWhite: '\x1b[97m',

  // Background colors
  bgBlack: '\x1b[40m',
  bgBlue: '\x1b[44m',
  bgGreen: '\x1b[42m',
} as const;

/**
 * Character and color for each feature type
 */
export const FEATURE_STYLE: Record<FeatureType, { char: string; color: string }> = {
  water: { char: '≈', color: COLORS.blue },
  waterway: { char: '~', color: COLORS.blue },
  road_major: { char: '═', color: COLORS.brightWhite },
  road_minor: { char: '─', color: COLORS.white },
  road_path: { char: '·', color: COLORS.brightBlack },
  railway: { char: '┅', color: COLORS.brightBlack },
  building: { char: '█', color: COLORS.yellow },
  park: { char: '♣', color: COLORS.green },
  forest: { char: '♠', color: COLORS.green },
  residential: { char: '░', color: COLORS.brightBlack },
  commercial: { char: '▒', color: COLORS.yellow },
  industrial: { char: '▓', color: COLORS.brightBlack },
  label: { char: ' ', color: COLORS.brightWhite },
  place_city: { char: '●', color: COLORS.brightWhite },
  place_town: { char: '◉', color: COLORS.white },
  place_village: { char: '○', color: COLORS.brightBlack },
  empty: { char: ' ', color: COLORS.reset },
};

/**
 * Render priority (higher = drawn on top)
 */
export const FEATURE_PRIORITY: Record<FeatureType, number> = {
  empty: 0,
  residential: 1,
  commercial: 1,
  industrial: 1,
  forest: 2,
  park: 3,
  water: 4,
  waterway: 5,
  building: 6,
  road_path: 7,
  road_minor: 8,
  road_major: 9,
  railway: 10,
  place_village: 11,
  place_town: 12,
  place_city: 13,
  label: 14,
};

/**
 * A single cell in the character grid
 */
export interface Cell {
  char: string;
  color: string;
  feature: FeatureType;
  priority: number;
}

/**
 * 2D grid of characters for ASCII rendering
 *
 * Maps a geographic bounding box to a grid of terminal characters.
 * Each cell represents a small geographic area.
 */
export class CharGrid {
  readonly rows: number;
  readonly cols: number;
  readonly bounds: BoundingBox;
  private cells: Cell[][];

  // Precomputed for performance
  private cellWidth: number;
  private cellHeight: number;

  constructor(rows: number, cols: number, bounds: BoundingBox) {
    this.rows = rows;
    this.cols = cols;
    this.bounds = bounds;

    // Calculate the geographic size of each cell
    this.cellWidth = (bounds.maxLng - bounds.minLng) / cols;
    this.cellHeight = (bounds.maxLat - bounds.minLat) / rows;

    // Initialize empty grid
    this.cells = [];
    this.clear();
  }

  /**
   * Clear the grid to empty cells
   */
  clear(): void {
    this.cells = [];
    for (let row = 0; row < this.rows; row++) {
      this.cells[row] = [];
      for (let col = 0; col < this.cols; col++) {
        this.cells[row][col] = {
          char: ' ',
          color: COLORS.reset,
          feature: 'empty',
          priority: 0,
        };
      }
    }
  }

  /**
   * Convert geographic coordinates to grid coordinates
   */
  lngLatToGrid(lngLat: LngLat): { row: number; col: number } | null {
    const { lng, lat } = lngLat;

    // Check bounds
    if (
      lng < this.bounds.minLng ||
      lng > this.bounds.maxLng ||
      lat < this.bounds.minLat ||
      lat > this.bounds.maxLat
    ) {
      return null;
    }

    // Note: row 0 is top (max lat), row N is bottom (min lat)
    const col = Math.floor((lng - this.bounds.minLng) / this.cellWidth);
    const row = Math.floor((this.bounds.maxLat - lat) / this.cellHeight);

    // Clamp to valid range
    return {
      row: Math.max(0, Math.min(this.rows - 1, row)),
      col: Math.max(0, Math.min(this.cols - 1, col)),
    };
  }

  /**
   * Convert grid coordinates to geographic center of cell
   */
  gridToLngLat(row: number, col: number): LngLat {
    return {
      lng: this.bounds.minLng + (col + 0.5) * this.cellWidth,
      lat: this.bounds.maxLat - (row + 0.5) * this.cellHeight,
    };
  }

  /**
   * Get cell at position
   */
  getCell(row: number, col: number): Cell | null {
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) {
      return null;
    }
    return this.cells[row][col];
  }

  /**
   * Set cell if new feature has higher priority
   */
  setCell(row: number, col: number, feature: FeatureType, char?: string): boolean {
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) {
      return false;
    }

    const priority = FEATURE_PRIORITY[feature];
    const cell = this.cells[row][col];

    if (priority > cell.priority) {
      const style = FEATURE_STYLE[feature];
      cell.char = char ?? style.char;
      cell.color = style.color;
      cell.feature = feature;
      cell.priority = priority;
      return true;
    }

    return false;
  }

  /**
   * Place a text label at position
   */
  placeLabel(row: number, col: number, text: string, color: string = COLORS.brightWhite): void {
    const startCol = Math.max(0, col - Math.floor(text.length / 2));

    for (let i = 0; i < text.length; i++) {
      const c = startCol + i;
      if (c >= 0 && c < this.cols) {
        const cell = this.cells[row][c];
        // Labels have highest priority
        cell.char = text[i];
        cell.color = COLORS.bold + color;
        cell.feature = 'label';
        cell.priority = FEATURE_PRIORITY.label;
      }
    }
  }

  /**
   * Render grid to a string for terminal output
   */
  render(): string {
    const lines: string[] = [];

    for (let row = 0; row < this.rows; row++) {
      let line = '';
      let currentColor = '';

      for (let col = 0; col < this.cols; col++) {
        const cell = this.cells[row][col];

        // Only emit color code if it changed
        if (cell.color !== currentColor) {
          line += cell.color;
          currentColor = cell.color;
        }

        line += cell.char;
      }

      // Reset at end of line
      line += COLORS.reset;
      lines.push(line);
    }

    return lines.join('\n');
  }

  /**
   * Render grid to plain text (no colors)
   */
  renderPlain(): string {
    const lines: string[] = [];

    for (let row = 0; row < this.rows; row++) {
      let line = '';
      for (let col = 0; col < this.cols; col++) {
        line += this.cells[row][col].char;
      }
      lines.push(line);
    }

    return lines.join('\n');
  }
}
