// MathJax's self-contained SVG build is served as a static file and loaded on demand.
import { copyFileSync, mkdirSync } from 'node:fs';

mkdirSync('public', { recursive: true });
copyFileSync('node_modules/mathjax/es5/tex-svg.js', 'public/mathjax-tex-svg.js');
