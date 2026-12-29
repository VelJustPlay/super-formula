/** Inline Super Formula logo mark (SF on a red speed slash). */
export function logoSvg(className = '', idPrefix = 'sf-logo'): string {
  const p = idPrefix;
  return `<svg class="${className}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Super Formula logo">
  <defs>
    <linearGradient id="${p}-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#24344e"/>
      <stop offset="0.5" stop-color="#121b2b"/>
      <stop offset="1" stop-color="#070b12"/>
    </linearGradient>
    <linearGradient id="${p}-red" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#ff4a57"/>
      <stop offset="0.5" stop-color="#ff2d3f"/>
      <stop offset="1" stop-color="#b40617"/>
    </linearGradient>
    <clipPath id="${p}-tile"><rect x="0.5" y="0.5" width="63" height="63" rx="13.5"/></clipPath>
    <clipPath id="${p}-slash"><path d="M-8 51 72 13v12L-8 62Z"/></clipPath>
  </defs>
  <rect x="0.5" y="0.5" width="63" height="63" rx="13.5" fill="url(#${p}-bg)"/>
  <g clip-path="url(#${p}-tile)">
    <g clip-path="url(#${p}-slash)">
      <path d="M-8 51 72 13v12L-8 62Z" fill="url(#${p}-red)"/>
      <path d="M-8 51 72 13v2.4L-8 53.4Z" fill="#ffa6ad" opacity="0.7"/>
    </g>
    <path d="M51 15h8l-4 6h-8z" fill="#ff2d3f"/>
    <text x="34" y="42" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="900" font-size="31" fill="#ffffff" transform="skewX(-10)" letter-spacing="-1">SF</text>
  </g>
  <rect x="0.5" y="0.5" width="63" height="63" rx="13.5" fill="none" stroke="#4a5d7d" stroke-width="1.2"/>
</svg>`;
}
