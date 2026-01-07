import {
  lngLatToPixel,
  pixelToLngLat,
  type LngLat,
  type Point,
} from './Projection.ts';
import { TileLayer } from './TileLayer.ts';
import { Attribution, type AttributionOptions } from './Attribution.ts';
import { Marker, type MarkerOptions } from './Marker.ts';

export interface MapOptions {
  container: HTMLCanvasElement;
  center?: LngLat;
  zoom?: number;
  minZoom?: number;
  maxZoom?: number;
  attribution?: AttributionOptions | false;
}

/**
 * Main Map class
 *
 * Coordinates the projection math, tile loading, and user interactions.
 */
export class Map {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private tileLayer: TileLayer;
  private attribution: Attribution | null;
  private markers: Marker[] = [];

  // Map state
  private center: LngLat;
  private zoom: number;
  private minZoom: number;
  private maxZoom: number;

  // Interaction state
  private isDragging = false;
  private dragStart: Point = { x: 0, y: 0 };
  private dragStartCenter: Point = { x: 0, y: 0 };

  // Render state
  private needsRender = true;
  private rafId: number | null = null;

  // Animation state
  private targetZoom: number;
  private isAnimating = false;
  private zoomAnchor: Point = { x: 0, y: 0 }; // Mouse position during zoom
  private zoomAnchorLngLat: LngLat = { lng: 0, lat: 0 }; // LngLat to keep anchored
  private readonly ZOOM_ANIMATION_SPEED = 0.15; // Easing factor (0-1)
  private readonly ZOOM_SNAP_THRESHOLD = 0.001; // Snap when this close to target

  constructor(options: MapOptions) {
    this.canvas = options.container;
    this.ctx = this.canvas.getContext('2d')!;

    // Initialize map state
    this.center = options.center ?? { lng: 0, lat: 0 };
    this.zoom = options.zoom ?? 2;
    this.targetZoom = this.zoom;
    this.minZoom = options.minZoom ?? 0;
    this.maxZoom = options.maxZoom ?? 19;

    // Create tile layer with callback to trigger re-render when tiles load
    this.tileLayer = new TileLayer(undefined, () => {
      this.requestRender();
    });

    // Create attribution (unless explicitly disabled)
    this.attribution = options.attribution === false
      ? null
      : new Attribution(options.attribution);

    // Set up canvas
    this.resize();
    window.addEventListener('resize', () => this.resize());

    // Set up interactions
    this.setupInteractions();

    // Start render loop
    this.startRenderLoop();
  }

  /**
   * Resize canvas to fill container
   */
  private resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();

    this.canvas.width = rect.width * dpr;
    this.canvas.height = rect.height * dpr;

    this.ctx.scale(dpr, dpr);
    this.requestRender();
  }

  /**
   * Request a render on next animation frame
   */
  private requestRender(): void {
    this.needsRender = true;
  }

  /**
   * Start the render loop
   */
  private startRenderLoop(): void {
    const loop = () => {
      // Update zoom animation
      if (this.isAnimating) {
        this.updateZoomAnimation();
      }

      if (this.needsRender) {
        this.render();
        this.needsRender = false;
      }
      this.rafId = requestAnimationFrame(loop);
    };
    loop();
  }

  /**
   * Update zoom animation each frame
   */
  private updateZoomAnimation(): void {
    const diff = this.targetZoom - this.zoom;

    // Snap to target if close enough
    if (Math.abs(diff) < this.ZOOM_SNAP_THRESHOLD) {
      this.zoom = this.targetZoom;
      this.isAnimating = false;
    } else {
      // Ease toward target
      this.zoom += diff * this.ZOOM_ANIMATION_SPEED;
    }

    // Keep the anchor point fixed during zoom animation
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;

    // Get where the anchor lng/lat is now at the current zoom
    const anchorPixel = lngLatToPixel(this.zoomAnchorLngLat, this.zoom);

    // Adjust center so anchor stays at the same screen position
    const newCenterPixel: Point = {
      x: anchorPixel.x - (this.zoomAnchor.x - width / 2),
      y: anchorPixel.y - (this.zoomAnchor.y - height / 2),
    };
    this.center = pixelToLngLat(newCenterPixel, this.zoom);

    // Clamp latitude
    this.center.lat = Math.max(-85, Math.min(85, this.center.lat));

    this.requestRender();
  }

  /**
   * Render the map
   */
  private render(): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;

    // Clear canvas
    this.ctx.fillStyle = '#1a1a2e';
    this.ctx.fillRect(0, 0, width, height);

    // Use integer zoom for tiles (tile servers don't accept fractional zoom)
    const tileZoom = Math.floor(this.zoom);

    // Get center in pixel coordinates at the tile zoom level
    const centerPixel = lngLatToPixel(this.center, tileZoom);

    // Render tile layer (pass both tileZoom and displayZoom for smooth scaling)
    this.tileLayer.render(this.ctx, centerPixel, tileZoom, this.zoom, width, height);

    // Draw crosshair at center (for debugging)
    this.drawCrosshair(width, height);

    // Draw debug info
    this.drawDebugInfo(width, height);

    // Draw markers
    for (const marker of this.markers) {
      marker.render(this.ctx, centerPixel, this.zoom, width, height);
    }

    // Draw attribution (on top of everything)
    this.attribution?.render(this.ctx, width, height);
  }

  /**
   * Draw crosshair at center
   */
  private drawCrosshair(width: number, height: number): void {
    const cx = width / 2;
    const cy = height / 2;

    this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    this.ctx.lineWidth = 1;

    this.ctx.beginPath();
    this.ctx.moveTo(cx - 10, cy);
    this.ctx.lineTo(cx + 10, cy);
    this.ctx.moveTo(cx, cy - 10);
    this.ctx.lineTo(cx, cy + 10);
    this.ctx.stroke();
  }

  /**
   * Draw debug information
   */
  private drawDebugInfo(_width: number, _height: number): void {
    this.ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    this.ctx.font = '12px monospace';

    const info = [
      `Center: ${this.center.lat.toFixed(4)}, ${this.center.lng.toFixed(4)}`,
      `Zoom: ${this.zoom.toFixed(2)}`,
    ];

    info.forEach((text, i) => {
      this.ctx.fillText(text, 10, 20 + i * 16);
    });
  }

  /**
   * Set up mouse/touch interactions
   */
  private setupInteractions(): void {
    // Mouse events for panning
    this.canvas.addEventListener('mousedown', (e) => this.onDragStart(e));
    this.canvas.addEventListener('mousemove', (e) => this.onDragMove(e));
    this.canvas.addEventListener('mouseup', () => this.onDragEnd());
    this.canvas.addEventListener('mouseleave', () => this.onDragEnd());

    // Wheel event for zooming
    this.canvas.addEventListener('wheel', (e) => this.onWheel(e));

    // Prevent context menu on right-click
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /**
   * Handle drag start
   */
  private onDragStart(e: MouseEvent): void {
    this.isDragging = true;
    this.dragStart = { x: e.clientX, y: e.clientY };
    this.dragStartCenter = lngLatToPixel(this.center, this.zoom);
  }

  /**
   * Handle drag move
   */
  private onDragMove(e: MouseEvent): void {
    if (!this.isDragging) return;

    // Calculate how far we've dragged in pixels
    const dx = e.clientX - this.dragStart.x;
    const dy = e.clientY - this.dragStart.y;

    // Update center (subtract because dragging right should move map left)
    const newCenterPixel: Point = {
      x: this.dragStartCenter.x - dx,
      y: this.dragStartCenter.y - dy,
    };

    // Convert back to lng/lat
    this.center = pixelToLngLat(newCenterPixel, this.zoom);

    // Clamp latitude to valid range
    this.center.lat = Math.max(-85, Math.min(85, this.center.lat));

    // Wrap longitude
    while (this.center.lng < -180) this.center.lng += 360;
    while (this.center.lng > 180) this.center.lng -= 360;

    this.requestRender();
  }

  /**
   * Handle drag end
   */
  private onDragEnd(): void {
    this.isDragging = false;
  }

  /**
   * Handle mouse wheel for zooming
   */
  private onWheel(e: WheelEvent): void {
    e.preventDefault();

    // Get mouse position relative to canvas
    const rect = this.canvas.getBoundingClientRect();
    this.zoomAnchor = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };

    // Calculate zoom delta (step by 1 for integer zoom levels)
    const zoomDelta = e.deltaY > 0 ? -1 : 1;
    const newTargetZoom = Math.max(
      this.minZoom,
      Math.min(this.maxZoom, this.targetZoom + zoomDelta)
    );

    if (newTargetZoom === this.targetZoom) return;

    // Store the lng/lat under the mouse to keep it anchored during animation
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const centerPixel = lngLatToPixel(this.center, this.zoom);

    const mousePixel: Point = {
      x: centerPixel.x + (this.zoomAnchor.x - width / 2),
      y: centerPixel.y + (this.zoomAnchor.y - height / 2),
    };
    this.zoomAnchorLngLat = pixelToLngLat(mousePixel, this.zoom);

    // Set target zoom (animation will happen in render loop)
    this.targetZoom = newTargetZoom;
    this.isAnimating = true;
    this.requestRender();
  }

  /**
   * Set map center
   */
  setCenter(center: LngLat): void {
    this.center = center;
    this.requestRender();
  }

  /**
   * Set zoom level (instant, no animation)
   */
  setZoom(zoom: number): void {
    this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, zoom));
    this.targetZoom = this.zoom;
    this.isAnimating = false;
    this.requestRender();
  }

  /**
   * Animate zoom to a target level
   */
  zoomTo(zoom: number): void {
    this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, zoom));
    // Use center as anchor for programmatic zoom
    this.zoomAnchor = {
      x: this.canvas.clientWidth / 2,
      y: this.canvas.clientHeight / 2,
    };
    this.zoomAnchorLngLat = { ...this.center };
    this.isAnimating = true;
    this.requestRender();
  }

  /**
   * Get current center
   */
  getCenter(): LngLat {
    return { ...this.center };
  }

  /**
   * Get current zoom
   */
  getZoom(): number {
    return this.zoom;
  }

  /**
   * Get attribution control (for customization)
   */
  getAttribution(): Attribution | null {
    return this.attribution;
  }

  /**
   * Add a marker to the map
   */
  addMarker(options: MarkerOptions): Marker {
    const marker = new Marker(options, () => this.requestRender());
    this.markers.push(marker);
    this.requestRender();
    return marker;
  }

  /**
   * Remove a marker from the map
   */
  removeMarker(marker: Marker): boolean {
    const index = this.markers.indexOf(marker);
    if (index !== -1) {
      this.markers.splice(index, 1);
      this.requestRender();
      return true;
    }
    return false;
  }

  /**
   * Get all markers
   */
  getMarkers(): Marker[] {
    return [...this.markers];
  }

  /**
   * Remove all markers
   */
  clearMarkers(): void {
    this.markers = [];
    this.requestRender();
  }

  /**
   * Clean up resources
   */
  destroy(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
    }
  }
}
