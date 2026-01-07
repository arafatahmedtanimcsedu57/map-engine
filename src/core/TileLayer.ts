import { TILE_SIZE, tileToPixel, type Point, type TileCoord } from './Projection.ts';

/**
 * Tile loading states
 */
type TileState = 'loading' | 'loaded' | 'error';

interface CachedTile {
  image: HTMLImageElement;
  state: TileState;
}

/**
 * TileLayer handles:
 * - Determining which tiles are visible in the viewport
 * - Loading tiles from a tile server (OpenStreetMap by default)
 * - Caching loaded tiles to avoid re-fetching
 * - Rendering visible tiles to the canvas
 */
export class TileLayer {
  private cache: Map<string, CachedTile> = new Map();
  private urlTemplate: string;
  private onTileLoad: () => void;

  constructor(
    urlTemplate: string = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    onTileLoad: () => void = () => {}
  ) {
    this.urlTemplate = urlTemplate;
    this.onTileLoad = onTileLoad;
  }

  /**
   * Generate cache key for a tile
   */
  private getTileKey(tile: TileCoord): string {
    return `${tile.z}/${tile.x}/${tile.y}`;
  }

  /**
   * Generate tile URL from template
   */
  private getTileUrl(tile: TileCoord): string {
    return this.urlTemplate
      .replace('{z}', String(tile.z))
      .replace('{x}', String(tile.x))
      .replace('{y}', String(tile.y));
  }

  /**
   * Load a single tile (returns cached tile if available)
   */
  private loadTile(tile: TileCoord): CachedTile {
    const key = this.getTileKey(tile);

    // Return cached tile if exists
    if (this.cache.has(key)) {
      return this.cache.get(key)!;
    }

    // Create new tile
    const image = new Image();
    image.crossOrigin = 'anonymous';

    const cachedTile: CachedTile = {
      image,
      state: 'loading',
    };

    // Store in cache immediately (before load completes)
    this.cache.set(key, cachedTile);

    // Set up load handlers
    image.onload = () => {
      cachedTile.state = 'loaded';
      this.onTileLoad();
    };

    image.onerror = () => {
      cachedTile.state = 'error';
    };

    // Start loading
    image.src = this.getTileUrl(tile);

    return cachedTile;
  }

  /**
   * Calculate which tiles are visible in the viewport
   *
   * @param centerPixel - Center of viewport in pixel coordinates
   * @param zoom - Current zoom level
   * @param viewportWidth - Viewport width in pixels
   * @param viewportHeight - Viewport height in pixels
   */
  getVisibleTiles(
    centerPixel: Point,
    zoom: number,
    viewportWidth: number,
    viewportHeight: number
  ): TileCoord[] {
    const tiles: TileCoord[] = [];
    const numTiles = Math.pow(2, zoom);

    // Calculate viewport bounds in pixels
    const left = centerPixel.x - viewportWidth / 2;
    const right = centerPixel.x + viewportWidth / 2;
    const top = centerPixel.y - viewportHeight / 2;
    const bottom = centerPixel.y + viewportHeight / 2;

    // Convert to tile coordinates (with padding for smooth scrolling)
    const minTileX = Math.floor(left / TILE_SIZE) - 1;
    const maxTileX = Math.floor(right / TILE_SIZE) + 1;
    const minTileY = Math.floor(top / TILE_SIZE) - 1;
    const maxTileY = Math.floor(bottom / TILE_SIZE) + 1;

    // Generate tile list
    for (let x = minTileX; x <= maxTileX; x++) {
      for (let y = minTileY; y <= maxTileY; y++) {
        // Wrap X coordinate (allows continuous horizontal scrolling)
        const wrappedX = ((x % numTiles) + numTiles) % numTiles;

        // Skip tiles outside valid Y range
        if (y < 0 || y >= numTiles) continue;

        tiles.push({ x: wrappedX, y, z: zoom });
      }
    }

    return tiles;
  }

  /**
   * Render visible tiles to the canvas
   *
   * @param ctx - Canvas rendering context
   * @param centerPixel - Center of viewport in pixel coordinates (at tileZoom level)
   * @param tileZoom - Integer zoom level for fetching tiles
   * @param displayZoom - Fractional zoom level for scaling (for smooth zoom animation)
   * @param viewportWidth - Viewport width in pixels
   * @param viewportHeight - Viewport height in pixels
   */
  render(
    ctx: CanvasRenderingContext2D,
    centerPixel: Point,
    tileZoom: number,
    displayZoom: number,
    viewportWidth: number,
    viewportHeight: number
  ): void {
    const tiles = this.getVisibleTiles(centerPixel, tileZoom, viewportWidth, viewportHeight);
    const numTiles = Math.pow(2, tileZoom);

    // Calculate scale factor for fractional zoom
    // When displayZoom is 5.3 and tileZoom is 5, scale = 2^0.3 ≈ 1.23
    const scale = Math.pow(2, displayZoom - tileZoom);
    const scaledTileSize = TILE_SIZE * scale;

    // Calculate viewport offset (top-left corner in pixel coordinates)
    const offsetX = centerPixel.x - viewportWidth / 2;
    const offsetY = centerPixel.y - viewportHeight / 2;

    // Render each tile
    for (const tile of tiles) {
      const cachedTile = this.loadTile(tile);
      const tilePixel = tileToPixel(tile);

      // Handle horizontal wrapping
      // We need to calculate the actual screen position considering wrapping
      const worldWidth = numTiles * TILE_SIZE;
      let tileWorldX = tilePixel.x;

      // Wrap tile position to be near the viewport
      while (tileWorldX - offsetX < -TILE_SIZE) tileWorldX += worldWidth;
      while (tileWorldX - offsetX > viewportWidth) tileWorldX -= worldWidth;

      // Apply scale to screen position
      const screenX = (tileWorldX - offsetX) * scale;
      const screenY = (tilePixel.y - offsetY) * scale;

      // Only draw if tile is loaded
      if (cachedTile.state === 'loaded') {
        ctx.drawImage(cachedTile.image, screenX, screenY, scaledTileSize, scaledTileSize);
      } else {
        // Draw placeholder for loading tiles
        ctx.fillStyle = '#2a2a4a';
        ctx.fillRect(screenX, screenY, scaledTileSize, scaledTileSize);
        ctx.strokeStyle = '#3a3a5a';
        ctx.strokeRect(screenX, screenY, scaledTileSize, scaledTileSize);
      }
    }
  }

  /**
   * Clear the tile cache
   */
  clearCache(): void {
    this.cache.clear();
  }
}
