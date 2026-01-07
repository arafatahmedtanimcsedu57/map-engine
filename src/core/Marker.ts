import { lngLatToPixel, type LngLat, type Point } from './Projection.ts';

/**
 * Marker styling options
 */
export interface MarkerOptions {
  /**
   * Geographic position of the marker
   */
  position: LngLat;

  /**
   * Marker fill color
   * Default: '#e74c3c' (red)
   */
  color?: string;

  /**
   * Marker border color
   * Default: '#fff'
   */
  borderColor?: string;

  /**
   * Marker radius in pixels
   * Default: 8
   */
  radius?: number;

  /**
   * Border width in pixels
   * Default: 2
   */
  borderWidth?: number;

  /**
   * Optional label text
   */
  label?: string;

  /**
   * Label offset from marker center
   * Default: { x: 0, y: -20 }
   */
  labelOffset?: Point;

  /**
   * Whether marker is visible
   * Default: true
   */
  visible?: boolean;

  /**
   * Custom data attached to the marker
   */
  data?: unknown;
}

/**
 * Marker class for displaying points on the map
 *
 * Renders as a circle with optional label at a geographic position.
 */
export class Marker {
  private position: LngLat;
  private color: string;
  private borderColor: string;
  private radius: number;
  private borderWidth: number;
  private label?: string;
  private labelOffset: Point;
  private visible: boolean;
  private data?: unknown;

  // Callback to request map re-render
  private onUpdate: () => void;

  constructor(options: MarkerOptions, onUpdate: () => void = () => {}) {
    this.position = options.position;
    this.color = options.color ?? '#e74c3c';
    this.borderColor = options.borderColor ?? '#fff';
    this.radius = options.radius ?? 8;
    this.borderWidth = options.borderWidth ?? 2;
    this.label = options.label;
    this.labelOffset = options.labelOffset ?? { x: 0, y: -20 };
    this.visible = options.visible ?? true;
    this.data = options.data;
    this.onUpdate = onUpdate;
  }

  /**
   * Render the marker on the canvas
   */
  render(
    ctx: CanvasRenderingContext2D,
    centerPixel: Point,
    zoom: number,
    viewportWidth: number,
    viewportHeight: number
  ): void {
    if (!this.visible) return;

    // Convert marker position to pixel coordinates
    const markerPixel = lngLatToPixel(this.position, zoom);

    // Calculate screen position relative to viewport center
    const screenX = markerPixel.x - centerPixel.x + viewportWidth / 2;
    const screenY = markerPixel.y - centerPixel.y + viewportHeight / 2;

    // Skip if marker is outside viewport (with padding for label)
    const padding = 50;
    if (
      screenX < -padding ||
      screenX > viewportWidth + padding ||
      screenY < -padding ||
      screenY > viewportHeight + padding
    ) {
      return;
    }

    ctx.save();

    // Draw marker circle
    ctx.beginPath();
    ctx.arc(screenX, screenY, this.radius, 0, Math.PI * 2);
    ctx.fillStyle = this.color;
    ctx.fill();

    // Draw border
    if (this.borderWidth > 0) {
      ctx.strokeStyle = this.borderColor;
      ctx.lineWidth = this.borderWidth;
      ctx.stroke();
    }

    // Draw drop shadow effect (pin point)
    ctx.beginPath();
    ctx.moveTo(screenX, screenY + this.radius);
    ctx.lineTo(screenX - 4, screenY + this.radius + 8);
    ctx.lineTo(screenX + 4, screenY + this.radius + 8);
    ctx.closePath();
    ctx.fillStyle = this.color;
    ctx.fill();

    // Draw label if provided
    if (this.label) {
      const labelX = screenX + this.labelOffset.x;
      const labelY = screenY + this.labelOffset.y;

      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';

      // Draw label background
      const metrics = ctx.measureText(this.label);
      const labelPadding = 4;
      const labelWidth = metrics.width + labelPadding * 2;
      const labelHeight = 16;

      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.fillRect(
        labelX - labelWidth / 2,
        labelY - labelHeight,
        labelWidth,
        labelHeight
      );

      // Draw label text
      ctx.fillStyle = '#fff';
      ctx.fillText(this.label, labelX, labelY - 2);
    }

    ctx.restore();
  }

  /**
   * Set marker position
   */
  setPosition(position: LngLat): void {
    this.position = position;
    this.onUpdate();
  }

  /**
   * Get marker position
   */
  getPosition(): LngLat {
    return { ...this.position };
  }

  /**
   * Set marker color
   */
  setColor(color: string): void {
    this.color = color;
    this.onUpdate();
  }

  /**
   * Set marker label
   */
  setLabel(label: string | undefined): void {
    this.label = label;
    this.onUpdate();
  }

  /**
   * Get marker label
   */
  getLabel(): string | undefined {
    return this.label;
  }

  /**
   * Show or hide marker
   */
  setVisible(visible: boolean): void {
    this.visible = visible;
    this.onUpdate();
  }

  /**
   * Check if marker is visible
   */
  isVisible(): boolean {
    return this.visible;
  }

  /**
   * Set custom data
   */
  setData(data: unknown): void {
    this.data = data;
  }

  /**
   * Get custom data
   */
  getData(): unknown {
    return this.data;
  }

  /**
   * Check if a screen point is within the marker bounds
   */
  containsPoint(
    screenPoint: Point,
    centerPixel: Point,
    zoom: number,
    viewportWidth: number,
    viewportHeight: number
  ): boolean {
    if (!this.visible) return false;

    const markerPixel = lngLatToPixel(this.position, zoom);
    const screenX = markerPixel.x - centerPixel.x + viewportWidth / 2;
    const screenY = markerPixel.y - centerPixel.y + viewportHeight / 2;

    const dx = screenPoint.x - screenX;
    const dy = screenPoint.y - screenY;
    const distance = Math.sqrt(dx * dx + dy * dy);

    // Include pin area in hit detection
    return distance <= this.radius + 4;
  }
}
