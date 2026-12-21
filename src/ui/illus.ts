/** Simple inline SVG setup diagrams. */
export const floorSetupSvg = `
<svg viewBox="0 0 360 170" class="illus" xmlns="http://www.w3.org/2000/svg">
  <rect width="360" height="170" fill="#1b2433"/>
  <rect y="132" width="360" height="38" fill="#a8743f"/>
  <g transform="translate(46 96) rotate(-18)">
    <rect x="0" y="0" width="22" height="40" rx="4" fill="#0b0f17" stroke="#ff7a1a" stroke-width="2"/>
    <circle cx="11" cy="5" r="2" fill="#4dd2ff"/>
  </g>
  <rect x="58" y="120" width="26" height="12" rx="3" fill="#2a8"/>
  <text x="40" y="160" fill="#fff" font-size="11" font-weight="700">front camera</text>
  <path d="M75 108 L250 40 M75 108 L250 132" stroke="#4dd2ff" stroke-width="1.5" stroke-dasharray="5 5" fill="none"/>
  <g transform="translate(250 34)" stroke="#fff" stroke-width="6" stroke-linecap="round" fill="none">
    <circle cx="10" cy="6" r="8" fill="#fff" stroke="none"/>
    <path d="M10 16 L10 52 M10 22 L-8 40 M10 22 L32 28 M10 52 L0 72 L4 96 M10 52 L22 72 L18 96"/>
  </g>
  <circle cx="-2" cy="0" r="0"/>
  <circle cx="246" cy="118" r="9" fill="#e0641c"/>
  <path d="M120 150 L230 150" stroke="#ffd84d" stroke-width="2" marker-end="url(#a)" marker-start="url(#a)"/>
  <defs><marker id="a" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10z" fill="#ffd84d"/></marker></defs>
  <text x="150" y="146" fill="#ffd84d" font-size="11" font-weight="800">6–9 ft</text>
</svg>`;

export const tripodSetupSvg = `
<svg viewBox="0 0 360 180" class="illus" xmlns="http://www.w3.org/2000/svg">
  <rect width="360" height="180" fill="#1b2433"/>
  <rect y="146" width="360" height="34" fill="#a8743f"/>
  <g stroke="#bbb" stroke-width="2"><path d="M40 146 L52 78 L64 146 M52 78 L52 146"/></g>
  <rect x="43" y="62" width="18" height="16" rx="3" fill="#0b0f17" stroke="#ff7a1a" stroke-width="2"/>
  <text x="18" y="172" fill="#fff" font-size="11" font-weight="700">~5 ft high, rear camera</text>
  <path d="M62 70 L330 20 M62 70 L330 150" stroke="#4dd2ff" stroke-width="1.5" stroke-dasharray="5 5" fill="none"/>
  <rect x="316" y="18" width="6" height="128" fill="#666"/>
  <rect x="292" y="22" width="30" height="34" fill="#eef" stroke="#d33" stroke-width="1.5"/>
  <ellipse cx="288" cy="50" rx="12" ry="3" fill="none" stroke="#ff5a1a" stroke-width="2.5"/>
  <path d="M278 50 L282 64 M288 50 L288 66 M298 50 L294 64" stroke="#fff" stroke-width="1"/>
  <g transform="translate(180 66)" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none">
    <circle cx="8" cy="0" r="7" fill="#fff" stroke="none"/>
    <path d="M8 9 L8 40 M8 14 L18 -8 M8 14 L22 -4 M8 40 L0 58 L2 78 M8 40 L16 58 L14 78"/>
  </g>
  <circle cx="202" cy="52" r="6" fill="#e0641c"/>
  <path d="M206 46 Q250 0 286 44" stroke="#ffd84d" stroke-width="2" stroke-dasharray="3 4" fill="none"/>
</svg>`;
