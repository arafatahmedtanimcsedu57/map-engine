/**
 * Attribution control for displaying map data sources
 *
 * Required by most tile providers (OSM, MapTiler, etc.)
 * Renders a small text overlay in the corner of the map.
 */

export interface AttributionOptions {
  /**
   * Attribution text (supports basic HTML-like formatting)
   * Default: '© OpenStreetMap contributors'
   */
  text?: string;

  /**
   * Position of the attribution
   * Default: 'bottom-right'
   */
  position?: 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';

  /**
   * Whether to show the attribution
   * Default: true
   */
  show?: boolean;
}

export class Attribution {
  private text: string;
  private position: 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';
  private show: boolean;

  // Styling constants
  private readonly PADDING = 4;
  private readonly FONT_SIZE = 10;
  private readonly FONT = `${this.FONT_SIZE}px sans-serif`;
  private readonly BG_COLOR = 'rgba(255, 255, 255, 0.7)';
  private readonly TEXT_COLOR = '#333';

  constructor(options: AttributionOptions = {}) {
    this.text = options.text ?? '© OpenStreetMap contributors';
    this.position = options.position ?? 'bottom-right';
    this.show = options.show ?? true;
  }

  /**
   * Render the attribution overlay
   */
  render(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    if (!this.show || !this.text) return;

    ctx.save();

    // Measure text
    ctx.font = this.FONT;
    const metrics = ctx.measureText(this.text);
    const textWidth = metrics.width;
    const textHeight = this.FONT_SIZE;

    // Calculate background dimensions
    const bgWidth = textWidth + this.PADDING * 2;
    const bgHeight = textHeight + this.PADDING * 2;

    // Calculate position
    let x: number;
    let y: number;

    switch (this.position) {
      case 'bottom-left':
        x = 0;
        y = height - bgHeight;
        break;
      case 'bottom-right':
        x = width - bgWidth;
        y = height - bgHeight;
        break;
      case 'top-left':
        x = 0;
        y = 0;
        break;
      case 'top-right':
        x = width - bgWidth;
        y = 0;
        break;
    }

    // Draw background
    ctx.fillStyle = this.BG_COLOR;
    ctx.fillRect(x, y, bgWidth, bgHeight);

    // Draw text
    ctx.fillStyle = this.TEXT_COLOR;
    ctx.textBaseline = 'top';
    ctx.fillText(this.text, x + this.PADDING, y + this.PADDING);

    ctx.restore();
  }

  /**
   * Update attribution text
   */
  setText(text: string): void {
    this.text = text;
  }

  /**
   * Get current attribution text
   */
  getText(): string {
    return this.text;
  }

  /**
   * Show or hide the attribution
   */
  setVisible(visible: boolean): void {
    this.show = visible;
  }

  /**
   * Check if attribution is visible
   */
  isVisible(): boolean {
    return this.show;
  }

  /**
   * Set position
   */
  setPosition(position: 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right'): void {
    this.position = position;
  }
}
