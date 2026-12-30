// The standby illustration doubles as a positioning guide.
const mint = '#5bf2c7',
  violet = '#b399ff'
const left =
  'M197 492 L194 434 C188 394 161 377 151 338 L129 266 L88 189 C78 166 102 157 114 176 L166 251 Q173 257 170 244 L133 135 C126 108 155 102 163 124 L204 227 Q211 240 209 224 L194 104 C191 73 225 74 228 99 L248 225 Q251 238 254 225 L272 128 C278 98 307 106 304 132 L288 256 C286 280 298 285 316 271 L352 240 C380 219 402 242 386 258 Q352 295 336 329 Q319 363 291 389 Q274 410 277 435 L282 492'
const right =
  'M614 502 L614 450 Q616 423 589 392 Q566 363 554 328 Q544 301 511 270 C490 248 510 224 538 243 L580 277 Q600 289 595 263 L566 147 C558 114 593 107 602 138 L637 244 Q638 216 661 217 Q677 216 686 239 Q698 218 719 235 L730 255 Q746 241 761 259 L782 301 Q797 342 773 392 Q758 423 758 451 L766 502'
function wire(color, shape, nodes, groups, creases, id) {
  const line = (chain) => chain.map((i) => nodes[i].join(',')).join(' ')
  return `<g stroke="${color}" fill="none" stroke-linejoin="round" stroke-linecap="round" mask="url(#fade)">
 <defs><clipPath id="${id}"><path d="${shape}Z"/></clipPath></defs>
 <path d="${shape}" stroke-opacity=".67" stroke-width="1.65" fill="${color}" fill-opacity=".07"/>
 <g clip-path="url(#${id})">
 <path d="${shape}" stroke-width="14" opacity=".12" filter="url(#blur)"/>
 <rect width="900" height="510" fill="url(#mesh)" stroke="none" opacity=".44"/>
 <path d="${creases}" stroke-opacity=".36" stroke-width="1.45"/>
 <g opacity=".13" stroke-width="1.2">${nodes.map(([x, y], i) => (i > 0 ? `<path d="M${nodes[0]} L${x} ${y}"/>` : '')).join('')}</g>
 </g>
 ${groups.map((g) => `<polyline points="${line(g)}" stroke-width="2.5" opacity=".87"/>`).join('')}
 ${nodes
   .map(([x, y], i) => {
     let tip = i % 4 === 0 && i !== 0,
       r = tip ? 6 : i === 0 ? 7 : 4.6
     return `<g transform="translate(${x},${y})"><circle r="${r + 5}" fill="${color}" fill-opacity=".11" stroke-opacity="${tip ? '.53' : '.18'}"/><circle r="${r}" fill="${color}" stroke="#fff" stroke-opacity=".65"/>${tip ? '<circle r="2.5" fill="white" stroke="none"/>' : ''}</g>`
   })
   .join('')}</g>`
}
const groups = [
  [0, 1, 2, 3, 4],
  [0, 5, 6, 7, 8],
  [5, 9, 13, 17, 0],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
  [0, 9],
  [0, 13],
]
const leftNodes = [
  [234, 414],
  [269, 366],
  [306, 316],
  [338, 277],
  [375, 248],
  [268, 258],
  [279, 202],
  [284, 164],
  [288, 126],
  [228, 244],
  [221, 187],
  [216, 147],
  [211, 100],
  [191, 256],
  [173, 204],
  [160, 166],
  [148, 130],
  [151, 276],
  [132, 237],
  [115, 207],
  [101, 181],
]
const rightNodes = [
  [688, 425],
  [630, 369],
  [589, 315],
  [553, 278],
  [516, 254],
  [620, 269],
  [603, 211],
  [593, 176],
  [584, 141],
  [665, 253],
  [681, 285],
  [675, 312],
  [664, 328],
  [711, 264],
  [725, 297],
  [718, 322],
  [706, 335],
  [748, 280],
  [762, 311],
  [755, 335],
  [743, 345],
]
export const guide = `<svg viewBox="0 0 900 540" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<defs>
 <pattern id="mesh" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(20)"><path d="M0 0H10V10H0Z M0 0L10 10" stroke="#cbf4ff" stroke-width=".5" opacity=".46"/></pattern>
 <filter id="blur" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="9"/></filter>
 <linearGradient id="fader" x2="0" y2="1"><stop offset=".77" stop-color="white"/><stop offset="1"/></linearGradient>
 <mask id="fade" maskUnits="userSpaceOnUse" x="0" y="0" width="900" height="510"><rect width="900" height="500" fill="url(#fader)"/></mask>
</defs>
${wire(mint, left, leftNodes, groups, 'M150 304 Q197 324 222 366 M284 288 Q242 305 254 379 M195 424 Q233 439 276 426 M185 271 Q198 278 212 273 M246 265 L250 248', 'left')}
${wire(violet, right, rightNodes, groups, 'M637 244 L652 289 Q627 319 653 337 Q677 351 690 320 M687 241 L700 291 Q678 333 703 346 Q724 357 735 328 M730 255 L741 299 Q723 337 740 354 Q765 365 778 332 M602 302 Q645 327 653 377 M615 440 Q698 456 758 440', 'right')}
${[4, 8, 12, 16, 20]
  .map((i, j) => {
    const [x, y] = leftNodes[i]
    return `<g transform="translate(${x},${y - 47})" fill="${mint}"><path d="M0 19V32" stroke="${mint}" opacity=".58" stroke-dasharray="3 3"/><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#15322f" stroke="${mint}" stroke-opacity=".55"/><text text-anchor="middle" y="6" font-size="18" font-weight="650">${'QWERD'[j]}</text></g>`
  })
  .join('')}
<g transform="translate(584 141)" fill="none" stroke="${violet}">
<circle r="47" opacity=".4" stroke-dasharray="4 5"/>
<circle r="32" stroke-width="2" opacity=".92"/>
<circle r="32" stroke-width="12" filter="url(#blur)" opacity=".3"/>
<path d="M-60 0H-20 M20 0H60 M0 -60V-20 M0 20V60" stroke-width="2.2"/>
</g>
</svg>`
