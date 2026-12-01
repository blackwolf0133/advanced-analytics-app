// Ikon seti: index.html icindeki SVG sembolleri. Yalnizca gorunum; currentColor ile boyanir.
export const icon = (n, cls = '') => `<svg class="ic${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
