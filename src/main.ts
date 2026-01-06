import { Map } from './core/Map.ts';

// Get the canvas element
const canvas = document.getElementById('map') as HTMLCanvasElement;

// Create the map
const map = new Map({
  container: canvas,
  center: { lng: 90.4125, lat: 23.8103 }, // Dhaka, Bangladesh
  zoom: 10,
});

// Expose map to window for debugging
(window as unknown as { map: Map }).map = map;

console.log('Map Engine initialized');
console.log('Pan: Click and drag');
console.log('Zoom: Scroll wheel');
