# Map Engine

A minimal web map engine built from scratch with TypeScript and Canvas. This project demonstrates the core concepts behind how mapping libraries like Leaflet and Mapbox work.

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:5173` in your browser. You'll see a map centered on Dhaka with a marker.

**Controls:**
- **Pan**: Click and drag
- **Zoom**: Scroll wheel (zooms toward cursor position)

**Attribution:**

The map displays `© OpenStreetMap contributors` by default (required by OSM).

```typescript
// Custom attribution
new Map({
  container: canvas,
  attribution: {
    text: '© MyCompany | © OpenStreetMap',
    position: 'bottom-left'  // 'bottom-right' | 'top-left' | 'top-right'
  }
});

// Disable attribution (not recommended)
new Map({ container: canvas, attribution: false });

// Modify at runtime
map.getAttribution()?.setText('Updated attribution');
```

**Markers:**

Add points of interest to the map:

```typescript
// Add a marker
const marker = map.addMarker({
  position: { lng: 90.4125, lat: 23.8103 },  // Dhaka
  label: 'Dhaka',
  color: '#e74c3c',      // Optional: marker color
  radius: 8,             // Optional: marker size
});

// Update marker
marker.setPosition({ lng: 90.5, lat: 23.9 });
marker.setLabel('New Label');
marker.setVisible(false);

// Remove marker
map.removeMarker(marker);

// Get all markers
const markers = map.getMarkers();

// Clear all markers
map.clearMarkers();
```

---

## How It Works

### The Core Problem

Earth is a 3D sphere. Your screen is a 2D flat surface. We need to:

1. **Project** spherical coordinates (latitude/longitude) onto a flat plane
2. **Divide** the world into tiles for efficient loading
3. **Render** only the visible portion to the screen
4. **Handle** user interactions (pan, zoom)

---

## Step 1: The Mercator Projection

We use the **Web Mercator** projection (EPSG:3857), the standard for web maps.

### Longitude to X (Linear)

Longitude lines are evenly spaced around the Earth, so the conversion is simple:

```
x = (longitude + 180) / 360
```

This maps longitude (-180° to +180°) to x (0 to 1).

### Latitude to Y (Non-Linear)

Latitude is more complex because:
- Longitude lines **converge** toward the poles
- To preserve angles (shapes), we must **stretch** the Y-axis near the poles
- The stretch factor at latitude φ is `1/cos(φ)`

The accumulated stretch from equator to latitude φ:

```
y = ln(tan(π/4 + φ/2))
```

Normalized to 0-1 range:

```
y = (1 - ln(tan(π/4 + φ×π/360)) / π) / 2
```

**Why this formula?**

1. Longitude circles shrink by `cos(φ)` as you approach poles
2. To keep angles correct, Y must stretch by `1/cos(φ) = sec(φ)`
3. Integrating `sec(φ)` gives `ln(tan(π/4 + φ/2))`

See [src/core/Projection.ts](src/core/Projection.ts) for the implementation.

---

## Step 2: The Tile System

Instead of loading one massive image of the world, maps use **tiles** — small square images (256×256 pixels).

### Zoom Levels

| Zoom | Grid Size | Total Tiles | Coverage per Tile |
|------|-----------|-------------|-------------------|
| 0    | 1×1       | 1           | Entire world      |
| 1    | 2×2       | 4           | Quarter world     |
| 2    | 4×4       | 16          | ...               |
| 10   | 1024×1024 | 1,048,576   | City blocks       |
| 19   | 524288²   | 274 billion | Individual buildings |

At zoom level `z`, the world is divided into `2^z × 2^z` tiles.

### Tile Coordinates

To find which tile contains a point:

```
tileX = floor(x × 2^zoom)
tileY = floor(y × 2^zoom)
```

Where `x` and `y` are the normalized 0-1 coordinates from Step 1.

### Tile URLs

Tiles are fetched from a tile server using the pattern:

```
https://tile.openstreetmap.org/{z}/{x}/{y}.png
```

Example: Zoom 10, tile (301, 393) → `/10/301/393.png`

See [src/core/TileLayer.ts](src/core/TileLayer.ts) for the implementation.

---

## Step 3: Coordinate Transformations

The engine constantly converts between coordinate systems:

```
┌─────────────────────────────────────────────────────────────┐
│                                                             │
│   Geographic          Normalized           Pixel            │
│   (lat, lng)    →     (0-1, 0-1)     →    (x, y)           │
│                                                             │
│   "Dhaka is at        "That's at          "At zoom 10,     │
│    23.8°N, 90.4°E"     (0.75, 0.38)"       that's pixel     │
│                                            (196608, 99942)" │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### Full Pipeline

**Screen → Geographic** (for click handling):
```
Screen Position (300, 200)
    ↓ add viewport offset
Pixel Position (196608, 99942)
    ↓ divide by (256 × 2^zoom)
Normalized (0.75, 0.38)
    ↓ inverse Mercator
Geographic (23.8°N, 90.4°E)
```

**Geographic → Screen** (for rendering):
```
Geographic (23.8°N, 90.4°E)
    ↓ Mercator projection
Normalized (0.75, 0.38)
    ↓ multiply by (256 × 2^zoom)
Pixel Position (196608, 99942)
    ↓ subtract viewport offset
Screen Position (300, 200)
```

---

## Step 4: Rendering

The render loop:

1. **Calculate visible tiles** based on viewport bounds
2. **Load tiles** that aren't cached
3. **Draw tiles** at their screen positions
4. **Request re-render** when new tiles finish loading

```
┌─────────────────────────────────────────┐
│              Canvas (viewport)          │
│  ┌─────┬─────┬─────┬─────┬─────┐        │
│  │ tile│ tile│ tile│ tile│ tile│        │
│  ├─────┼─────┼─────┼─────┼─────┤        │
│  │ tile│ tile│ tile│ tile│ tile│        │
│  ├─────┼─────┼─────┼─────┼─────┤        │
│  │ tile│ tile│  ●  │ tile│ tile│ center │
│  ├─────┼─────┼─────┼─────┼─────┤        │
│  │ tile│ tile│ tile│ tile│ tile│        │
│  └─────┴─────┴─────┴─────┴─────┘        │
└─────────────────────────────────────────┘
```

See [src/core/Map.ts](src/core/Map.ts) for the implementation.

---

## Step 5: Interactions

### Panning (Drag)

1. On `mousedown`: Record start position and current center (in pixels)
2. On `mousemove`: Calculate drag delta, update center
3. On `mouseup`: Stop dragging

```
newCenter = startCenter - dragDelta
```

We subtract because dragging right should move the map left (revealing content to the right).

### Zooming (Scroll)

Zoom is **animated** for a smooth, fluid experience:

1. Get the geographic position under the mouse (anchor point)
2. Set `targetZoom` to the destination zoom level
3. Each frame, ease `zoom` toward `targetZoom`: `zoom += (target - zoom) * 0.15`
4. Scale tiles by `2^(displayZoom - tileZoom)` for fractional zoom levels
5. Continuously adjust center so the anchor stays fixed under the mouse

```
Before zoom:  Mouse is over New York, zoom = 5
Animation:    zoom smoothly transitions 5.0 → 5.15 → 5.28 → ... → 6.0
              Tiles from zoom 5 are scaled up during transition
After zoom:   New York is still under the mouse, zoom = 6
```

---

## Architecture

```
src/
├── core/
│   ├── Projection.ts   # Coordinate math
│   │   ├── lngLatToPixel()    - Geographic → Pixel
│   │   ├── pixelToLngLat()    - Pixel → Geographic
│   │   ├── lngLatToTile()     - Geographic → Tile
│   │   └── latToY() / lngToX() - Mercator formulas
│   │
│   ├── TileLayer.ts    # Tile management
│   │   ├── loadTile()         - Fetch & cache tiles
│   │   ├── getVisibleTiles()  - Calculate visible tile range
│   │   └── render()           - Draw tiles to canvas
│   │
│   ├── Attribution.ts  # Attribution overlay
│   │   ├── render()           - Draw attribution text
│   │   ├── setText()          - Update attribution text
│   │   ├── setVisible()       - Show/hide attribution
│   │   └── setPosition()      - Change corner position
│   │
│   ├── Marker.ts       # Map markers
│   │   ├── render()           - Draw marker on canvas
│   │   ├── setPosition()      - Update marker location
│   │   ├── setLabel()         - Set marker label
│   │   ├── setVisible()       - Show/hide marker
│   │   └── containsPoint()    - Hit detection
│   │
│   └── Map.ts          # Main orchestrator
│       ├── render()           - Main render loop
│       ├── updateZoomAnimation() - Smooth zoom easing
│       ├── onDragStart/Move/End() - Pan handling
│       ├── onWheel()          - Zoom handling (sets targetZoom)
│       ├── zoomTo()           - Programmatic animated zoom
│       ├── getAttribution()   - Access attribution control
│       ├── addMarker()        - Add marker to map
│       ├── removeMarker()     - Remove marker from map
│       └── clearMarkers()     - Remove all markers
│
└── main.ts             # Entry point
```

---

## Function Call Diagrams

### Initialization Flow

```
main.ts
    │
    └── new Map(options)
            │
            ├── this.resize()
            │       └── requestRender()
            │
            ├── this.setupInteractions()
            │       ├── addEventListener('mousedown', onDragStart)
            │       ├── addEventListener('mousemove', onDragMove)
            │       ├── addEventListener('mouseup', onDragEnd)
            │       └── addEventListener('wheel', onWheel)
            │
            └── this.startRenderLoop()
                    └── requestAnimationFrame(loop)
                            └── render() ←──────────────────┐
                                    │                       │
                                    └── requestAnimationFrame(loop)
```

### Render Flow

```
startRenderLoop()
    │
    └── loop() (runs every frame via requestAnimationFrame)
            │
            ├── if (isAnimating)
            │       └── updateZoomAnimation()    # Smooth zoom easing
            │
            ├── if (needsRender)
            │       └── render()
            │
            └── requestAnimationFrame(loop)


render()
    │
    ├── ctx.fillRect()                    # Clear canvas
    │
    ├── tileZoom = Math.floor(zoom)       # Integer zoom for tiles
    │
    ├── lngLatToPixel(center, tileZoom)   # Get center in pixels
    │       │
    │       └── Projection.ts
    │               ├── lngLatToPoint()
    │               │       ├── lngToX(lng)      →  (lng + 180) / 360
    │               │       └── latToY(lat)      →  ln(tan(π/4 + φ/2))
    │               │
    │               └── point × (256 × 2^zoom)   →  pixel coordinates
    │
    ├── tileLayer.render(ctx, centerPixel, tileZoom, displayZoom, width, height)
    │       │                                      ↑
    │       │                        fractional zoom for smooth scaling
    │       │
    │       └── TileLayer.ts
    │               │
    │               ├── scale = 2^(displayZoom - tileZoom)
    │               ├── scaledTileSize = 256 * scale
    │               │
    │               ├── getVisibleTiles()
    │               │       │
    │               │       ├── Calculate viewport bounds in pixels
    │               │       ├── Convert to tile coordinates
    │               │       └── Return list of {x, y, z} tiles
    │               │
    │               └── for each tile:
    │                       │
    │                       ├── loadTile(tile)
    │                       │       │
    │                       │       ├── Check cache → return if exists
    │                       │       │
    │                       │       ├── Create new Image()
    │                       │       │
    │                       │       ├── image.src = getTileUrl(tile)
    │                       │       │       └── "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
    │                       │       │
    │                       │       └── onload → requestRender() ←─── triggers re-render
    │                       │
    │                       ├── tileToPixel(tile)
    │                       │       └── {x: tile.x × 256, y: tile.y × 256}
    │                       │
    │                       └── ctx.drawImage(image, screenX, screenY, scaledTileSize, scaledTileSize)
    │                                                                  ↑
    │                                                  tiles scaled for fractional zoom
    │
    ├── drawCrosshair()
    │
    ├── drawDebugInfo()
    │
    ├── for each marker:
    │       └── marker.render()        # Draw markers on map
    │
    └── attribution.render()           # Draw "© OpenStreetMap contributors"
```

### Pan (Drag) Flow

```
mousedown event
    │
    └── onDragStart(e)
            │
            ├── isDragging = true
            ├── dragStart = {x: e.clientX, y: e.clientY}
            └── dragStartCenter = lngLatToPixel(center, zoom)


mousemove event
    │
    └── onDragMove(e)
            │
            ├── if (!isDragging) return
            │
            ├── dx = e.clientX - dragStart.x
            ├── dy = e.clientY - dragStart.y
            │
            ├── newCenterPixel = {
            │       x: dragStartCenter.x - dx,    # subtract: drag right → map goes left
            │       y: dragStartCenter.y - dy
            │   }
            │
            ├── center = pixelToLngLat(newCenterPixel, zoom)
            │       │
            │       └── Projection.ts
            │               ├── pixel / (256 × 2^zoom)  →  normalized point
            │               └── pointToLngLat()
            │                       ├── xToLng(x)  →  x × 360 - 180
            │                       └── yToLat(y)  →  atan(sinh(π × (1 - 2y)))
            │
            ├── Clamp latitude to ±85°
            ├── Wrap longitude to ±180°
            │
            └── requestRender()


mouseup event
    │
    └── onDragEnd()
            └── isDragging = false
```

### Zoom (Wheel) Flow

```
wheel event
    │
    └── onWheel(e)
            │
            ├── e.preventDefault()
            │
            ├── zoomAnchor = {x: mouseX, y: mouseY}   # Store mouse position
            │
            ├── zoomDelta = e.deltaY > 0 ? -1 : +1   # scroll down = zoom out
            ├── newTargetZoom = clamp(targetZoom + zoomDelta, minZoom, maxZoom)
            │
            ├── if (newTargetZoom === targetZoom) return
            │
            ├── Store anchor point as lng/lat (to keep fixed during animation)
            │       │
            │       ├── centerPixel = lngLatToPixel(center, zoom)
            │       ├── mousePixel = centerPixel + (zoomAnchor - viewport/2)
            │       └── zoomAnchorLngLat = pixelToLngLat(mousePixel, zoom)
            │
            ├── targetZoom = newTargetZoom
            ├── isAnimating = true
            │
            └── requestRender()


Animation Loop (runs every frame while isAnimating)
    │
    └── updateZoomAnimation()
            │
            ├── diff = targetZoom - zoom
            │
            ├── if (|diff| < 0.001)
            │       ├── zoom = targetZoom        # Snap to target
            │       └── isAnimating = false
            │   else
            │       └── zoom += diff * 0.15      # Ease toward target
            │
            ├── Keep anchor point fixed on screen:
            │       │
            │       ├── anchorPixel = lngLatToPixel(zoomAnchorLngLat, zoom)
            │       │
            │       ├── newCenterPixel = anchorPixel - (zoomAnchor - viewport/2)
            │       │
            │       └── center = pixelToLngLat(newCenterPixel, zoom)
            │
            └── requestRender()


Render (fractional zoom support)
    │
    ├── tileZoom = floor(zoom)           # Integer zoom for tile fetching
    │
    ├── scale = 2^(zoom - tileZoom)      # e.g., zoom=5.3 → scale=1.23
    │
    └── tileLayer.render(..., tileZoom, zoom, ...)
            │
            └── Draw tiles at scaledTileSize = 256 * scale
```

### Complete Data Flow

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                              USER INTERACTION                                 │
└──────────────────────────────────────────────────────────────────────────────┘
                    │                                │
                    ▼                                ▼
            ┌──────────────┐                 ┌──────────────┐
            │  Mouse Drag  │                 │ Mouse Wheel  │
            └──────────────┘                 └──────────────┘
                    │                                │
                    ▼                                ▼
            ┌──────────────┐                 ┌──────────────┐
            │ Update center│                 │ Update zoom  │
            │  (lng/lat)   │                 │ Update center│
            └──────────────┘                 └──────────────┘
                    │                                │
                    └───────────────┬────────────────┘
                                    ▼
                           ┌──────────────┐
                           │requestRender │
                           └──────────────┘
                                    │
                                    ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                               RENDER LOOP                                     │
└──────────────────────────────────────────────────────────────────────────────┘
                                    │
                    ┌───────────────┼───────────────┐
                    ▼               ▼               ▼
            ┌──────────────┐ ┌──────────────┐ ┌──────────────┐
            │   lngLat →   │ │  Calculate   │ │  tileToPixel │
            │    pixel     │ │visible tiles │ │   → screen   │
            └──────────────┘ └──────────────┘ └──────────────┘
                    │               │               │
                    ▼               ▼               ▼
            ┌──────────────────────────────────────────────────┐
            │              Projection.ts                        │
            │  ┌─────────────────────────────────────────────┐ │
            │  │  lngToX()     latToY()     xToLng()  yToLat()│ │
            │  └─────────────────────────────────────────────┘ │
            └──────────────────────────────────────────────────┘
                                    │
                                    ▼
            ┌──────────────────────────────────────────────────┐
            │              TileLayer.ts                         │
            │  ┌─────────────────────────────────────────────┐ │
            │  │  getVisibleTiles() → loadTile() → render()  │ │
            │  └─────────────────────────────────────────────┘ │
            └──────────────────────────────────────────────────┘
                                    │
                                    ▼
                    ┌───────────────┴───────────────┐
                    ▼                               ▼
            ┌──────────────┐                ┌──────────────┐
            │    Cache     │                │  Tile Server │
            │    (Map)     │                │   (HTTP)     │
            └──────────────┘                └──────────────┘
                    │                               │
                    └───────────────┬───────────────┘
                                    ▼
                           ┌──────────────┐
                           │ ctx.drawImage│
                           └──────────────┘
                                    │
                                    ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                               CANVAS OUTPUT                                   │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## Key Formulas Reference

| Operation | Formula |
|-----------|---------|
| Lng → X (0-1) | `(lng + 180) / 360` |
| Lat → Y (0-1) | `(1 - ln(tan(π/4 + lat×π/360)) / π) / 2` |
| X → Lng | `x × 360 - 180` |
| Y → Lat | `atan(sinh(π × (1 - 2y))) × 180/π` |
| Point → Tile | `floor(x × 2^z), floor(y × 2^z)` |
| Point → Pixel | `x × 256 × 2^z, y × 256 × 2^z` |
| Tiles at zoom z | `2^z × 2^z` |
| Pixels at zoom z | `256 × 2^z` |
| Zoom animation easing | `zoom += (targetZoom - zoom) × 0.15` |
| Fractional tile scale | `2^(displayZoom - tileZoom)` |

---

## Limitations

This is a minimal implementation for learning. Production map libraries also handle:

- [x] Smooth zoom animation (fractional zoom with tile scaling)
- [x] Markers and overlays
- [ ] Touch gestures (pinch zoom, two-finger pan)
- [ ] Tile loading priority (center tiles first)
- [ ] Lower-zoom fallback (show z-1 tiles while z loads)
- [ ] Vector tiles (data instead of images)
- [ ] GeoJSON rendering
- [ ] Retina/HiDPI support
- [ ] Rotation and pitch (3D)

---

## Resources

- [Slippy Map Tilenames](https://wiki.openstreetmap.org/wiki/Slippy_map_tilenames) - Tile coordinate math
- [Web Mercator Projection](https://en.wikipedia.org/wiki/Web_Mercator_projection) - Projection details
- [OpenStreetMap Tile Servers](https://wiki.openstreetmap.org/wiki/Tile_servers) - Free tile sources
- [OSM Attribution Guidelines](https://wiki.openstreetmap.org/wiki/Attribution) - Required attribution for OSM tiles

---

## License

MIT
