// Faded, chrome, sepia — the "look" half of the scene drawer. These are CSS
// filters applied to a slot's camera image before it is cut out, so the grade
// travels with the person into the strip without touching the backdrop.
// Previews use the same string on a warm gradient so the tile reads honestly.

export const LOOKS = [
  {
    id: 'none',
    label: 'Natural',
    filter: 'none',
    preview: 'linear-gradient(135deg, #e2b98d 0%, #a8734f 55%, #5a3a28 100%)'
  },
  {
    id: 'noir',
    label: 'Noir',
    filter: 'grayscale(1) contrast(1.28) brightness(0.96)',
    preview: 'linear-gradient(135deg, #d8d4cc 0%, #8a8781 55%, #2b2a28 100%)'
  },
  {
    id: 'sepia',
    label: 'Sepia',
    filter: 'sepia(0.72) contrast(1.06) saturate(1.1) brightness(1.04)',
    preview: 'linear-gradient(135deg, #e8cfa4 0%, #b98a58 55%, #5c3d25 100%)'
  },
  {
    id: 'gold',
    label: 'Gold',
    filter: 'sepia(0.26) saturate(1.32) contrast(1.05) brightness(1.06)',
    preview: 'linear-gradient(135deg, #ffe0a0 0%, #d69b43 55%, #6b4314 100%)'
  },
  {
    id: 'faded',
    label: 'Faded',
    filter: 'contrast(0.88) saturate(0.72) brightness(1.1)',
    preview: 'linear-gradient(135deg, #efe4d2 0%, #c0a58f 55%, #7b6656 100%)'
  },
  {
    id: 'chrome',
    label: 'Chrome',
    filter: 'saturate(1.18) contrast(1.16) brightness(1.02) hue-rotate(-8deg)',
    preview: 'linear-gradient(135deg, #bfd4de 0%, #7e9aab 55%, #2f414b 100%)'
  },
  {
    id: 'rose',
    label: 'Rose',
    filter: 'sepia(0.16) saturate(1.28) hue-rotate(-14deg) brightness(1.05)',
    preview: 'linear-gradient(135deg, #f3cfc7 0%, #cf8f84 55%, #7a3f3c 100%)'
  },
  {
    id: 'moon',
    label: 'Moonlight',
    filter: 'saturate(0.82) hue-rotate(12deg) brightness(1.04) contrast(1.08)',
    preview: 'linear-gradient(135deg, #c8d6ef 0%, #7d92b4 55%, #30405c 100%)'
  }
];

export function getLookById(id) {
  return LOOKS.find((look) => look.id === id) || LOOKS[0];
}
