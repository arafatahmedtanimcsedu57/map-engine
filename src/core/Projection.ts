/**
 * Web Mercator Projection (EPSG:3857)
 *
 * Converts between:
 * - Geographic coordinates (lat/lng in degrees)
 * - Normalized coordinates (0-1 range, where [0,0] is top-left)
 * - Pixel coordinates (at a given zoom level)
 * - Tile coordinates (which tile contains a point)
 */

export interface LngLat {
  lng: number;
  lat: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface TileCoord {
  x: number;
  y: number;
  z: number;
}

// Tile size in pixels
export const TILE_SIZE = 256;

// Maximum latitude for Web Mercator (avoids infinity at poles)
const MAX_LAT = 85.0511287798;

/**
 * Clamp latitude to valid Mercator range
 */
function clampLat(lat: number): number {
  return Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
}

/**
 * Convert longitude to normalized X (0 to 1)
 *
 * Formula: x = (lng + 180) / 360
 *
 * This is linear because longitude lines are evenly spaced.
 */
export function lngToX(lng: number): number {
  return (lng + 180) / 360;
}

/**
 * Convert latitude to normalized Y (0 to 1)
 *
 * Formula: y = (1 - ln(tan(π/4 + φ/2)) / π) / 2
 *
 * This is non-linear because:
 * 1. Longitude lines converge at poles
 * 2. To preserve angles (conformality), we must stretch Y
 * 3. Stretch factor at latitude φ = sec(φ) = 1/cos(φ)
 * 4. Accumulated stretch = ∫sec(φ)dφ = ln(tan(π/4 + φ/2))
 */
export function latToY(lat: number): number {
  const clampedLat = clampLat(lat);
  const latRad = (clampedLat * Math.PI) / 180;

  // y = ln(tan(π/4 + φ/2))
  const mercatorY = Math.log(Math.tan(Math.PI / 4 + latRad / 2));

  // Normalize to 0-1 range (flip because Y increases downward in pixels)
  // mercatorY ranges from -π to +π, so we divide by π and adjust
  return (1 - mercatorY / Math.PI) / 2;
}

/**
 * Convert normalized X (0 to 1) back to longitude
 */
export function xToLng(x: number): number {
  return x * 360 - 180;
}

/**
 * Convert normalized Y (0 to 1) back to latitude
 *
 * Inverse of the Mercator formula:
 * lat = atan(sinh(π × (1 - 2y))) × 180/π
 */
export function yToLat(y: number): number {
  const mercatorY = (1 - 2 * y) * Math.PI;
  const latRad = Math.atan(Math.sinh(mercatorY));
  return (latRad * 180) / Math.PI;
}

/**
 * Convert lng/lat to normalized point (0-1 range)
 */
export function lngLatToPoint(lngLat: LngLat): Point {
  return {
    x: lngToX(lngLat.lng),
    y: latToY(lngLat.lat),
  };
}

/**
 * Convert normalized point to lng/lat
 */
export function pointToLngLat(point: Point): LngLat {
  return {
    lng: xToLng(point.x),
    lat: yToLat(point.y),
  };
}

/**
 * Convert lng/lat to pixel coordinates at a given zoom level
 *
 * At zoom z, the world is 256 × 2^z pixels wide and tall.
 */
export function lngLatToPixel(lngLat: LngLat, zoom: number): Point {
  const point = lngLatToPoint(lngLat);
  const scale = TILE_SIZE * Math.pow(2, zoom);
  return {
    x: point.x * scale,
    y: point.y * scale,
  };
}

/**
 * Convert pixel coordinates to lng/lat at a given zoom level
 */
export function pixelToLngLat(pixel: Point, zoom: number): LngLat {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  return pointToLngLat({
    x: pixel.x / scale,
    y: pixel.y / scale,
  });
}

/**
 * Convert lng/lat to tile coordinates at a given zoom level
 *
 * At zoom z, there are 2^z × 2^z tiles.
 */
export function lngLatToTile(lngLat: LngLat, zoom: number): TileCoord {
  const point = lngLatToPoint(lngLat);
  const numTiles = Math.pow(2, zoom);
  return {
    x: Math.floor(point.x * numTiles),
    y: Math.floor(point.y * numTiles),
    z: zoom,
  };
}

/**
 * Get the lng/lat of a tile's top-left corner
 */
export function tileToLngLat(tile: TileCoord): LngLat {
  const numTiles = Math.pow(2, tile.z);
  return pointToLngLat({
    x: tile.x / numTiles,
    y: tile.y / numTiles,
  });
}

/**
 * Get the pixel coordinates of a tile's top-left corner
 */
export function tileToPixel(tile: TileCoord): Point {
  return {
    x: tile.x * TILE_SIZE,
    y: tile.y * TILE_SIZE,
  };
}
