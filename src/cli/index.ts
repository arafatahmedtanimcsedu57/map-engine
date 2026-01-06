import * as readline from 'readline';
import { AsciiMap } from './AsciiMap.ts';

/**
 * Clear terminal screen
 */
function clearScreen(): void {
  process.stdout.write('\x1b[2J\x1b[H');
}

/**
 * Hide cursor
 */
function hideCursor(): void {
  process.stdout.write('\x1b[?25l');
}

/**
 * Show cursor
 */
function showCursor(): void {
  process.stdout.write('\x1b[?25h');
}

/**
 * Main CLI application
 */
async function main(): Promise<void> {
  // Parse command line arguments
  const args = process.argv.slice(2);

  let lat = 23.8103; // Dhaka default
  let lng = 90.4125;
  let zoom = 12;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--lat' && args[i + 1]) {
      lat = parseFloat(args[i + 1]);
      i++;
    } else if (args[i] === '--lng' && args[i + 1]) {
      lng = parseFloat(args[i + 1]);
      i++;
    } else if (args[i] === '--zoom' && args[i + 1]) {
      zoom = parseInt(args[i + 1], 10);
      i++;
    } else if (args[i] === '--help' || args[i] === '-h') {
      console.log(`
ASCII Map - Terminal map viewer

Usage:
  npx tsx src/cli/index.ts [options]

Options:
  --lat <number>   Latitude (default: 23.8103)
  --lng <number>   Longitude (default: 90.4125)
  --zoom <number>  Zoom level 1-18 (default: 12)
  --help, -h       Show this help

Controls:
  h, ←   Pan left
  j, ↓   Pan down
  k, ↑   Pan up
  l, →   Pan right
  +, =   Zoom in
  -, _   Zoom out
  q      Quit

Examples:
  npx tsx src/cli/index.ts --lat 40.7128 --lng -74.006 --zoom 14  # New York
  npx tsx src/cli/index.ts --lat 51.5074 --lng -0.1278 --zoom 13  # London
  npx tsx src/cli/index.ts --lat 35.6762 --lng 139.6503 --zoom 12 # Tokyo
`);
      process.exit(0);
    }
  }

  // Get terminal size
  const cols = process.stdout.columns || 80;
  const rows = (process.stdout.rows || 24) - 6; // Leave room for header/footer

  // Create map
  const map = new AsciiMap({
    center: { lat, lng },
    zoom,
    cols: cols - 2, // Account for border
    rows,
  });

  // Set up raw mode for keyboard input
  if (process.stdin.isTTY) {
    readline.emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
  }

  // Render function
  async function render(): Promise<void> {
    try {
      clearScreen();
      const output = await map.render();
      console.log(output);
    } catch (error) {
      console.error('Render error:', error);
    }
  }

  // Handle keyboard input
  process.stdin.on('keypress', async (str, key) => {
    if (key.name === 'q' || (key.ctrl && key.name === 'c')) {
      showCursor();
      process.exit(0);
    }

    let needsRender = false;

    switch (key.name) {
      case 'h':
      case 'left':
        map.pan('left');
        needsRender = true;
        break;
      case 'j':
      case 'down':
        map.pan('down');
        needsRender = true;
        break;
      case 'k':
      case 'up':
        map.pan('up');
        needsRender = true;
        break;
      case 'l':
      case 'right':
        map.pan('right');
        needsRender = true;
        break;
    }

    // Handle + and - for zoom
    if (str === '+' || str === '=') {
      map.setZoom(1);
      needsRender = true;
    } else if (str === '-' || str === '_') {
      map.setZoom(-1);
      needsRender = true;
    }

    if (needsRender) {
      await render();
    }
  });

  // Initial render
  hideCursor();
  await render();

  // Keep process alive
  process.stdin.resume();
}

// Run
main().catch((error) => {
  console.error('Fatal error:', error);
  showCursor();
  process.exit(1);
});
