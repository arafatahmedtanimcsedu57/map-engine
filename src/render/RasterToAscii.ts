import sharp from 'sharp';
import type { BoundingBox } from '../data/types.ts';
import { COLORS } from './CharGrid.ts';

/**
 * Color classification result
 */
interface ColorClass {
  char: string;
  color: string;
}

/**
 * Convert RGB to HSL
 */
function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  r /= 255;
  g /= 255;
  b /= 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;

  if (max === min) {
    return { h: 0, s: 0, l };
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

  let h = 0;
  if (max === r) {
    h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  } else if (max === g) {
    h = ((b - r) / d + 2) / 6;
  } else {
    h = ((r - g) / d + 4) / 6;
  }

  return { h: h * 360, s, l };
}

/**
 * Simple classification for low zoom (just land/water/major features)
 */
function classifyPixelSimple(r: number, g: number, b: number): ColorClass {
  const { h, s, l } = rgbToHsl(r, g, b);

  // Water - blue hues with decent saturation
  if (h >= 180 && h <= 260 && s > 0.15 && l < 0.85) {
    return { char: '░', color: COLORS.blue };
  }

  // Very light (background/land)
  if (l > 0.9) {
    return { char: ' ', color: COLORS.reset };
  }

  // Green areas (forests, vegetation)
  if (h >= 60 && h <= 160 && s > 0.15) {
    return { char: '▒', color: COLORS.green };
  }

  // Urban/developed (tan, beige, pink areas)
  if (s > 0.1 && l > 0.6 && l < 0.9) {
    if (h >= 0 && h <= 60) {
      return { char: '░', color: COLORS.yellow };
    }
    if (h >= 300 || h <= 30) {
      return { char: '░', color: COLORS.red };
    }
  }

  // Default land
  if (l > 0.7) {
    return { char: '·', color: COLORS.white };
  }

  return { char: '░', color: COLORS.brightBlack };
}

/**
 * Detailed classification for high zoom
 */
function classifyPixelDetailed(r: number, g: number, b: number): ColorClass {
  const { h, s, l } = rgbToHsl(r, g, b);

  // Very dark (labels, boundaries)
  if (l < 0.2) {
    return { char: '█', color: COLORS.brightBlack };
  }

  // Very light (background)
  if (l > 0.92) {
    return { char: ' ', color: COLORS.reset };
  }

  // Water
  if (h >= 180 && h <= 260 && s > 0.2) {
    return { char: '≈', color: COLORS.blue };
  }

  // Vegetation
  if (h >= 70 && h <= 160 && s > 0.15) {
    if (l > 0.55) {
      return { char: '·', color: COLORS.green };
    }
    return { char: '♣', color: COLORS.green };
  }

  // Roads and paths (low saturation, light)
  if (s < 0.1) {
    if (l > 0.8) {
      return { char: '─', color: COLORS.white };
    }
    if (l > 0.5) {
      return { char: '·', color: COLORS.brightBlack };
    }
  }

  // Buildings/urban (tan, beige, orange)
  if (h >= 20 && h <= 50 && s > 0.15 && l > 0.5) {
    return { char: '▪', color: COLORS.yellow };
  }

  // Pink/red areas
  if ((h >= 330 || h <= 20) && s > 0.2) {
    return { char: '▪', color: COLORS.red };
  }

  // Default
  if (l > 0.6) {
    return { char: '·', color: COLORS.white };
  }

  return { char: '░', color: COLORS.brightBlack };
}

/**
 * Tile coordinates
 */
interface TileCoord {
  x: number;
  y: number;
  z: number;
}

/**
 * Convert lat/lng to tile coordinates
 */
function lngLatToTile(lng: number, lat: number, zoom: number): TileCoord {
  const x = Math.floor(((lng + 180) / 360) * Math.pow(2, zoom));
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * Math.pow(2, zoom)
  );
  return { x, y, z: zoom };
}

/**
 * Get tile URL
 */
function getTileUrl(tile: TileCoord): string {
  return `https://tile.openstreetmap.org/${tile.z}/${tile.x}/${tile.y}.png`;
}

/**
 * Fetch a tile image
 */
async function fetchTile(tile: TileCoord): Promise<Buffer | null> {
  try {
    const url = getTileUrl(tile);
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'AsciiMap/1.0 (Educational project)',
      },
    });

    if (!response.ok) {
      console.error(`Failed to fetch tile ${tile.z}/${tile.x}/${tile.y}: ${response.status}`);
      return null;
    }

    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch (error) {
    console.error(`Error fetching tile:`, error);
    return null;
  }
}

/**
 * RasterToAscii converts map tile images to ASCII art
 */
export class RasterToAscii {
  private tileCache: Map<string, Buffer> = new Map();

  /**
   * Render a bounding box to ASCII using raster tiles
   */
  async render(
    bounds: BoundingBox,
    zoom: number,
    cols: number,
    rows: number
  ): Promise<string[][]> {
    // Initialize output grid
    const grid: string[][] = [];
    for (let r = 0; r < rows; r++) {
      grid[r] = [];
      for (let c = 0; c < cols; c++) {
        grid[r][c] = ' ';
      }
    }

    // Calculate which tiles we need
    const topLeft = lngLatToTile(bounds.minLng, bounds.maxLat, zoom);
    const bottomRight = lngLatToTile(bounds.maxLng, bounds.minLat, zoom);

    // Fetch and process each tile
    const tilesToFetch: TileCoord[] = [];
    for (let ty = topLeft.y; ty <= bottomRight.y; ty++) {
      for (let tx = topLeft.x; tx <= bottomRight.x; tx++) {
        tilesToFetch.push({ x: tx, y: ty, z: zoom });
      }
    }

    console.error(`Fetching ${tilesToFetch.length} tiles...`);

    // Fetch tiles in parallel
    const tileBuffers = await Promise.all(
      tilesToFetch.map(async (tile) => {
        const key = `${tile.z}/${tile.x}/${tile.y}`;
        if (this.tileCache.has(key)) {
          return { tile, buffer: this.tileCache.get(key)! };
        }
        const buffer = await fetchTile(tile);
        if (buffer) {
          this.tileCache.set(key, buffer);
        }
        return { tile, buffer };
      })
    );

    // Create a composite image from all tiles
    const tilesWide = bottomRight.x - topLeft.x + 1;
    const tilesHigh = bottomRight.y - topLeft.y + 1;
    const compositeWidth = tilesWide * 256;
    const compositeHeight = tilesHigh * 256;

    // Prepare composite operations
    const composites: Array<{ input: Buffer; left: number; top: number }> = [];

    for (const { tile, buffer } of tileBuffers) {
      if (buffer) {
        const left = (tile.x - topLeft.x) * 256;
        const top = (tile.y - topLeft.y) * 256;
        composites.push({ input: buffer, left, top });
      }
    }

    if (composites.length === 0) {
      console.error('No tiles loaded');
      return grid;
    }

    // Choose classifier based on zoom level
    const classify = zoom >= 10 ? classifyPixelDetailed : classifyPixelSimple;

    try {
      // Create base image and composite tiles
      const baseImage = sharp({
        create: {
          width: compositeWidth,
          height: compositeHeight,
          channels: 3,
          background: { r: 240, g: 240, b: 240 },
        },
      });

      const composited = await baseImage.composite(composites).raw().toBuffer();

      // Calculate cell dimensions
      const cellWidth = compositeWidth / cols;
      const cellHeight = compositeHeight / rows;

      // Sample size depends on zoom - more samples at low zoom for smoothing
      const sampleSize = zoom < 8 ? 4 : zoom < 12 ? 3 : 2;

      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const cellStartX = Math.floor(col * cellWidth);
          const cellStartY = Math.floor(row * cellHeight);

          // Sample multiple pixels within the cell
          let totalR = 0, totalG = 0, totalB = 0;
          let sampleCount = 0;

          for (let sy = 0; sy < sampleSize; sy++) {
            for (let sx = 0; sx < sampleSize; sx++) {
              const pixelX = Math.min(
                compositeWidth - 1,
                cellStartX + Math.floor((sx + 0.5) * cellWidth / sampleSize)
              );
              const pixelY = Math.min(
                compositeHeight - 1,
                cellStartY + Math.floor((sy + 0.5) * cellHeight / sampleSize)
              );

              const idx = (pixelY * compositeWidth + pixelX) * 3;
              totalR += composited[idx] || 240;
              totalG += composited[idx + 1] || 240;
              totalB += composited[idx + 2] || 240;
              sampleCount++;
            }
          }

          // Average the samples
          const avgR = Math.round(totalR / sampleCount);
          const avgG = Math.round(totalG / sampleCount);
          const avgB = Math.round(totalB / sampleCount);

          const { char, color } = classify(avgR, avgG, avgB);
          grid[row][col] = `${color}${char}${COLORS.reset}`;
        }
      }
    } catch (error) {
      console.error('Error processing tiles:', error);
    }

    return grid;
  }

  /**
   * Clear tile cache
   */
  clearCache(): void {
    this.tileCache.clear();
  }
}
