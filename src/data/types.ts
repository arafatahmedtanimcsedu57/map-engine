/**
 * Geographic bounding box
 */
export interface BoundingBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

/**
 * A point in geographic coordinates
 */
export interface LngLat {
  lng: number;
  lat: number;
}

/**
 * Feature types we render
 */
export type FeatureType =
  | 'water'
  | 'waterway'
  | 'road_major'
  | 'road_minor'
  | 'road_path'
  | 'railway'
  | 'building'
  | 'park'
  | 'forest'
  | 'residential'
  | 'commercial'
  | 'industrial'
  | 'label'
  | 'place_city'
  | 'place_town'
  | 'place_village'
  | 'empty';

/**
 * A geographic feature parsed from OSM
 */
export interface Feature {
  id: number;
  type: FeatureType;
  geometryType: 'point' | 'line' | 'polygon';
  geometry: LngLat[];
  name?: string;
  tags: Record<string, string>;
}

/**
 * Raw OSM element from Overpass API
 */
export interface OSMElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: Array<{ lat: number; lon: number }>;
  bounds?: {
    minlat: number;
    maxlat: number;
    minlon: number;
    maxlon: number;
  };
  members?: Array<{
    type: string;
    ref: number;
    role: string;
    geometry?: Array<{ lat: number; lon: number }>;
  }>;
}

/**
 * Overpass API response
 */
export interface OverpassResponse {
  version: number;
  generator: string;
  elements: OSMElement[];
}
