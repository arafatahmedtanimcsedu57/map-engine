import {
  lngLatToPixel,
  pixelToLngLat,
  type LngLat,
  type Point,
} from './Projection.ts';
import { TileLayer } from './TileLayer.ts';

export interface MapOptions {
  container: HTMLCanvasElement;
  center?: LngLat;
  zoom?: number;
  minZoom?: number;
  maxZoom?: number;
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

  constructor(options: MapOptions) {
    this.canvas = options.container;
    this.ctx = this.canvas.getContext('2d')!;

    // Initialize map state
    this.center = options.center ?? { lng: 0, lat: 0 };
    this.zoom = options.zoom ?? 2;
    this.minZoom = options.minZoom ?? 0;
    this.maxZoom = options.maxZoom ?? 19;

    // Create tile layer with callback to trigger re-render when tiles load
    this.tileLayer = new TileLayer(undefined, () => {
      this.requestRender();
    });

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
      if (this.needsRender) {
        this.render();
        this.needsRender = false;
      }
      this.rafId = requestAnimationFrame(loop);
    };
    loop();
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

    // Render tile layer
    this.tileLayer.render(this.ctx, centerPixel, tileZoom, width, height);

    // Draw crosshair at center (for debugging)
    this.drawCrosshair(width, height);

    // Draw debug info
    this.drawDebugInfo(width, height);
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
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    // Calculate zoom delta (step by 1 for integer zoom levels)
    const zoomDelta = e.deltaY > 0 ? -1 : 1;
    const newZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom + zoomDelta));

    if (newZoom === this.zoom) return;

    // Zoom toward mouse position
    // 1. Get the lng/lat under the mouse before zoom
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const centerPixel = lngLatToPixel(this.center, this.zoom);

    const mousePixel: Point = {
      x: centerPixel.x + (mouseX - width / 2),
      y: centerPixel.y + (mouseY - height / 2),
    };
    const mouseLngLat = pixelToLngLat(mousePixel, this.zoom);

    // 2. Update zoom (integer only)
    this.zoom = newZoom;

    // 3. Get the pixel position of that lng/lat at new zoom
    const newMousePixel = lngLatToPixel(mouseLngLat, this.zoom);

    // 4. Adjust center so the mouse position stays fixed
    const newCenterPixel: Point = {
      x: newMousePixel.x - (mouseX - width / 2),
      y: newMousePixel.y - (mouseY - height / 2),
    };
    this.center = pixelToLngLat(newCenterPixel, this.zoom);

    // Clamp latitude
    this.center.lat = Math.max(-85, Math.min(85, this.center.lat));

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
   * Set zoom level
   */
  setZoom(zoom: number): void {
    this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, zoom));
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
   * Clean up resources
   */
  destroy(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
    }
  }
}
