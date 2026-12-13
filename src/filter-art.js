// Hand-drawn SVG props for the face filter tray. These are intentionally
// material studies, not emoji: every piece is built from gradients, bevels,
// stitches and catchlights so it reads as an object under the same soft key
// light as the camera. Each SVG is used twice — inline for the picker and as
// an image for canvas compositing — so ids are namespaced per prop.

const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

// ---- Eyewear -------------------------------------------------------------

const WAYFARER = svg(240, 88, `
<defs>
  <linearGradient id="wf-lens" x1="0" y1="0" x2="0.3" y2="1">
    <stop offset="0" stop-color="#39434f"/><stop offset=".52" stop-color="#1c2229"/><stop offset="1" stop-color="#0b0d11"/>
  </linearGradient>
  <linearGradient id="wf-frame" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#2a2d31"/><stop offset=".5" stop-color="#111214"/><stop offset="1" stop-color="#050506"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round" stroke-linecap="round">
  <path d="M18 36 L5 32" fill="none" stroke="#0b0c0e" stroke-width="7"/>
  <path d="M222 36 L235 32" fill="none" stroke="#0b0c0e" stroke-width="7"/>
  <path d="M108 34 Q120 28 132 34" fill="none" stroke="#0b0c0e" stroke-width="7"/>
  <rect x="16" y="17" width="88" height="50" rx="12" fill="url(#wf-lens)" stroke="#08090b" stroke-width="7"/>
  <rect x="136" y="17" width="88" height="50" rx="12" fill="url(#wf-lens)" stroke="#08090b" stroke-width="7"/>
  <rect x="22" y="23" width="76" height="38" rx="8" fill="none" stroke="#6f7b88" stroke-width="1.4" opacity=".5"/>
  <rect x="142" y="23" width="76" height="38" rx="8" fill="none" stroke="#6f7b88" stroke-width="1.4" opacity=".5"/>
  <path d="M30 59 L51 27" fill="none" stroke="#ffffff" stroke-width="8" opacity=".12"/>
  <path d="M150 59 L171 27" fill="none" stroke="#ffffff" stroke-width="8" opacity=".12"/>
  <path d="M38 57 L55 32" fill="none" stroke="#cfe4f4" stroke-width="2" opacity=".35"/>
  <path d="M158 57 L175 32" fill="none" stroke="#cfe4f4" stroke-width="2" opacity=".35"/>
  <circle cx="106" cy="35" r="3" fill="#aeb6bf"/><circle cx="134" cy="35" r="3" fill="#aeb6bf"/>
  <path d="M88 30 Q100 24 108 30" fill="none" stroke="#3c4249" stroke-width="2" opacity=".7"/>
  <path d="M132 30 Q140 24 152 30" fill="none" stroke="#3c4249" stroke-width="2" opacity=".7"/>
</g>
`);

const AVIATOR = svg(240, 88, `
<defs>
  <linearGradient id="av-lens" x1="0" y1="0" x2="0.2" y2="1">
    <stop offset="0" stop-color="#9b7a45" stop-opacity=".82"/>
    <stop offset=".48" stop-color="#5d4a31" stop-opacity=".9"/>
    <stop offset="1" stop-color="#171a16" stop-opacity=".95"/>
  </linearGradient>
  <linearGradient id="av-gold" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#f0d38d"/><stop offset=".45" stop-color="#b88f43"/><stop offset="1" stop-color="#6f5324"/>
  </linearGradient>
</defs>
<g stroke-linecap="round" stroke-linejoin="round">
  <path d="M18 38 L4 34M222 38 L236 34" fill="none" stroke="url(#av-gold)" stroke-width="3.5"/>
  <path d="M98 30 Q120 24 142 30M96 38 Q120 34 144 38" fill="none" stroke="url(#av-gold)" stroke-width="3.5"/>
  <path d="M22 26 Q58 15 94 25 Q102 48 80 68 Q58 81 38 68 Q17 49 22 26Z" fill="url(#av-lens)" stroke="url(#av-gold)" stroke-width="3.6"/>
  <path d="M218 26 Q182 15 146 25 Q138 48 160 68 Q182 81 202 68 Q223 49 218 26Z" fill="url(#av-lens)" stroke="url(#av-gold)" stroke-width="3.6"/>
  <path d="M31 61 Q40 70 55 72" fill="none" stroke="#e8c98a" stroke-width="1.5" opacity=".55"/>
  <path d="M209 61 Q200 70 185 72" fill="none" stroke="#e8c98a" stroke-width="1.5" opacity=".55"/>
  <path d="M40 34 Q61 24 82 34" fill="none" stroke="#fff2c9" stroke-width="2" opacity=".28"/>
  <path d="M158 34 Q179 24 200 34" fill="none" stroke="#fff2c9" stroke-width="2" opacity=".28"/>
  <path d="M90 41 Q96 48 92 53" fill="none" stroke="#d9b56b" stroke-width="2.2"/>
  <path d="M150 41 Q144 48 148 53" fill="none" stroke="#d9b56b" stroke-width="2.2"/>
  <circle cx="96" cy="32" r="2" fill="#f4dd9e"/><circle cx="144" cy="32" r="2" fill="#f4dd9e"/>
</g>
`);

const ROUND_WIRE = svg(240, 84, `
<defs>
  <linearGradient id="rw-gold" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#e7ca86"/><stop offset=".55" stop-color="#b1873d"/><stop offset="1" stop-color="#765723"/>
  </linearGradient>
</defs>
<g fill="none" stroke="url(#rw-gold)" stroke-linecap="round">
  <path d="M16 38 L4 35M224 38 L236 35" stroke-width="2.6"/>
  <path d="M92 40 Q104 31 120 34 Q136 31 148 40" stroke-width="2.6"/>
  <circle cx="58" cy="45" r="32" stroke-width="3.4" fill="#d9e7ea" fill-opacity=".08"/>
  <circle cx="182" cy="45" r="32" stroke-width="3.4" fill="#d9e7ea" fill-opacity=".08"/>
  <path d="M35 55 Q42 66 55 68" stroke-width="1.3" opacity=".55"/>
  <path d="M205 55 Q198 66 185 68" stroke-width="1.3" opacity=".55"/>
  <path d="M40 33 Q49 26 59 25" stroke="#fff6d7" stroke-width="1.8" opacity=".55"/>
  <path d="M164 33 Q173 26 183 25" stroke="#fff6d7" stroke-width="1.8" opacity=".55"/>
  <circle cx="89" cy="42" r="2.4" fill="#c9a45a" stroke="none"/>
  <circle cx="151" cy="42" r="2.4" fill="#c9a45a" stroke="none"/>
</g>
`);

const CAT_EYE = svg(240, 82, `
<defs>
  <linearGradient id="ce-lens" x1="0" y1="0" x2="0.4" y2="1">
    <stop offset="0" stop-color="#c99754" stop-opacity=".72"/>
    <stop offset=".55" stop-color="#7d512c" stop-opacity=".86"/>
    <stop offset="1" stop-color="#2a1a12" stop-opacity=".94"/>
  </linearGradient>
  <linearGradient id="ce-frame" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#343137"/><stop offset=".6" stop-color="#121114"/><stop offset="1" stop-color="#050506"/>
  </linearGradient>
</defs>
<g stroke-linecap="round" stroke-linejoin="round">
  <path d="M18 36 L5 33M222 36 L235 33" fill="none" stroke="#111114" stroke-width="5.5"/>
  <path d="M105 34 Q120 27 135 34" fill="none" stroke="#111114" stroke-width="5.5"/>
  <path d="M14 28 Q22 18 46 18 L96 22 Q103 48 86 66 Q56 76 32 60 Q12 46 14 28Z" fill="url(#ce-lens)" stroke="url(#ce-frame)" stroke-width="5.5"/>
  <path d="M226 28 Q218 18 194 18 L144 22 Q137 48 154 66 Q184 76 208 60 Q228 46 226 28Z" fill="url(#ce-lens)" stroke="url(#ce-frame)" stroke-width="5.5"/>
  <path d="M24 42 Q34 28 52 26" fill="none" stroke="#ffe1aa" stroke-width="2.2" opacity=".45"/>
  <path d="M216 42 Q206 28 188 26" fill="none" stroke="#ffe1aa" stroke-width="2.2" opacity=".45"/>
  <path d="M26 58 L43 68" fill="none" stroke="#f1d39b" stroke-width="1.4" opacity=".35"/>
  <path d="M214 58 L197 68" fill="none" stroke="#f1d39b" stroke-width="1.4" opacity=".35"/>
  <circle cx="18" cy="28" r="2.7" fill="#d8b063"/><circle cx="222" cy="28" r="2.7" fill="#d8b063"/>
  <circle cx="104" cy="32" r="2.2" fill="#d8b063"/><circle cx="136" cy="32" r="2.2" fill="#d8b063"/>
</g>
`);

const HEART_GLASSES = svg(240, 86, `
<defs>
  <linearGradient id="hg-lens" x1="0" y1="0" x2="0.35" y2="1">
    <stop offset="0" stop-color="#f6b8c4" stop-opacity=".55"/>
    <stop offset=".6" stop-color="#c86b83" stop-opacity=".38"/>
    <stop offset="1" stop-color="#7c3549" stop-opacity=".5"/>
  </linearGradient>
  <linearGradient id="hg-rose" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#f3c6bd"/><stop offset=".55" stop-color="#bd7a70"/><stop offset="1" stop-color="#7f443e"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round" stroke-linecap="round">
  <path d="M18 36 L4 32M222 36 L236 32" fill="none" stroke="url(#hg-rose)" stroke-width="3"/>
  <path d="M100 38 Q120 28 140 38" fill="none" stroke="url(#hg-rose)" stroke-width="3"/>
  <path d="M60 30 C50 14 24 18 24 38 C24 55 43 66 60 76 C77 66 96 55 96 38 C96 18 70 14 60 30Z" fill="url(#hg-lens)" stroke="url(#hg-rose)" stroke-width="3.2"/>
  <path d="M180 30 C170 14 144 18 144 38 C144 55 163 66 180 76 C197 66 216 55 216 38 C216 18 190 14 180 30Z" fill="url(#hg-lens)" stroke="url(#hg-rose)" stroke-width="3.2"/>
  <path d="M31 31 Q41 22 50 28" fill="none" stroke="#fff2ee" stroke-width="2" opacity=".55"/>
  <path d="M151 31 Q161 22 170 28" fill="none" stroke="#fff2ee" stroke-width="2" opacity=".55"/>
  <circle cx="97" cy="36" r="2" fill="#f4d4c8"/><circle cx="143" cy="36" r="2" fill="#f4d4c8"/>
</g>
`);

const STAR_GLASSES = svg(240, 88, `
<defs>
  <linearGradient id="sg-lens" x1="0" y1="0" x2="0.4" y2="1">
    <stop offset="0" stop-color="#3e3b44" stop-opacity=".9"/><stop offset="1" stop-color="#121216" stop-opacity=".95"/>
  </linearGradient>
  <linearGradient id="sg-gold" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#f5dc96"/><stop offset=".5" stop-color="#c39a45"/><stop offset="1" stop-color="#7f6128"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round" stroke-linecap="round">
  <path d="M18 38 L4 34M222 38 L236 34" fill="none" stroke="url(#sg-gold)" stroke-width="3"/>
  <path d="M94 40 Q120 29 146 40" fill="none" stroke="url(#sg-gold)" stroke-width="3"/>
  <path d="M60 12 L73 34 L98 38 L80 55 L84 80 L60 68 L36 80 L40 55 L22 38 L47 34 Z" fill="url(#sg-lens)" stroke="url(#sg-gold)" stroke-width="3.2"/>
  <path d="M180 12 L193 34 L218 38 L200 55 L204 80 L180 68 L156 80 L160 55 L142 38 L167 34 Z" fill="url(#sg-lens)" stroke="url(#sg-gold)" stroke-width="3.2"/>
  <path d="M42 38 L55 44" fill="none" stroke="#fff1bd" stroke-width="1.6" opacity=".45"/>
  <path d="M162 38 L175 44" fill="none" stroke="#fff1bd" stroke-width="1.6" opacity=".45"/>
  <circle cx="96" cy="37" r="2" fill="#f6e4ae"/><circle cx="144" cy="37" r="2" fill="#f6e4ae"/>
</g>
`);

const SKI_GOGGLE = svg(240, 84, `
<defs>
  <linearGradient id="sk-lens" x1="0" y1="0" x2="0.75" y2="1">
    <stop offset="0" stop-color="#73d6e8"/><stop offset=".28" stop-color="#3f7fb9"/><stop offset=".58" stop-color="#5d4a9a"/><stop offset=".82" stop-color="#b6689d"/><stop offset="1" stop-color="#34234f"/>
  </linearGradient>
  <linearGradient id="sk-frame" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#5f646b"/><stop offset=".45" stop-color="#24272b"/><stop offset="1" stop-color="#101114"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round" stroke-linecap="round">
  <path d="M8 34 L22 31M232 34 L218 31" fill="none" stroke="#1b1d20" stroke-width="9"/>
  <rect x="14" y="15" width="212" height="56" rx="26" fill="url(#sk-lens)" stroke="url(#sk-frame)" stroke-width="9"/>
  <path d="M28 22 Q120 10 212 22" fill="none" stroke="#d7e6ea" stroke-width="3" opacity=".3"/>
  <path d="M34 57 L92 25" fill="none" stroke="#ffffff" stroke-width="11" opacity=".16"/>
  <path d="M124 60 L180 28" fill="none" stroke="#ffffff" stroke-width="5" opacity=".12"/>
  <path d="M24 66 Q120 76 216 66" fill="none" stroke="#0a0b0d" stroke-width="4" opacity=".45"/>
  <path d="M20 21 Q120 7 220 21" fill="none" stroke="#b9c4c9" stroke-width="2" opacity=".45"/>
  <circle cx="56" cy="34" r="3" fill="#fff" opacity=".1"/><circle cx="186" cy="46" r="2.4" fill="#fff" opacity=".1"/>
</g>
`);

const MATINEE_3D = svg(240, 74, `
<defs>
  <linearGradient id="md-card" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#f1eee4"/><stop offset=".7" stop-color="#d9d3c4"/><stop offset="1" stop-color="#b9b1a0"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round">
  <path d="M18 32 L4 28M222 32 L236 28" fill="none" stroke="#c7c0b1" stroke-width="5" stroke-linecap="round"/>
  <path d="M16 14 Q120 4 224 14 L220 60 Q120 68 20 60 Z" fill="url(#md-card)" stroke="#9f9787" stroke-width="2"/>
  <rect x="30" y="21" width="80" height="34" rx="4" fill="#c95454" fill-opacity=".82" stroke="#8f403d" stroke-width="2"/>
  <rect x="130" y="21" width="80" height="34" rx="4" fill="#4c95a3" fill-opacity=".82" stroke="#356a72" stroke-width="2"/>
  <path d="M112 25 Q120 21 128 25 L128 48 Q120 52 112 48 Z" fill="#c9c2b2" stroke="#9f9787" stroke-width="1.5"/>
  <path d="M42 50 L65 24" fill="none" stroke="#fff" stroke-width="5" opacity=".16"/>
  <path d="M142 50 L165 24" fill="none" stroke="#fff" stroke-width="5" opacity=".16"/>
  <path d="M16 14 Q120 4 224 14" fill="none" stroke="#fffdf6" stroke-width="1.4" opacity=".5"/>
  <path d="M26 58 Q120 65 214 58" fill="none" stroke="#8c8474" stroke-width="1" opacity=".45"/>
</g>
`);

const MONOCLE = svg(120, 120, `
<defs>
  <linearGradient id="mc-gold" x1="0" y1="0" x2="0.3" y2="1">
    <stop offset="0" stop-color="#f0d590"/><stop offset=".5" stop-color="#b68c42"/><stop offset="1" stop-color="#74521f"/>
  </linearGradient>
</defs>
<g fill="none" stroke-linecap="round">
  <circle cx="60" cy="56" r="40" fill="#cfe3ec" fill-opacity=".08" stroke="url(#mc-gold)" stroke-width="4.5"/>
  <circle cx="60" cy="56" r="35" stroke="#fff4ce" stroke-width="1.4" opacity=".45"/>
  <path d="M31 40 Q40 27 56 24" stroke="#ffffff" stroke-width="4" opacity=".38"/>
  <path d="M60 16 L60 6" stroke="#b68c42" stroke-width="3"/>
  <circle cx="60" cy="5" r="4" stroke="#b68c42" stroke-width="2.4"/>
  <path d="M91 84 Q104 96 98 110" stroke="#b68c42" stroke-width="2"/>
  <circle cx="96" cy="112" r="3" stroke="#b68c42" stroke-width="1.6"/>
  <path d="M92 82 Q106 94 101 108" stroke="#e8cb86" stroke-width="1" opacity=".5"/>
</g>
`);

// ---- Headwear ------------------------------------------------------------

const CAT_EARS = svg(240, 150, `
<defs>
  <linearGradient id="ct-fur" x1="0" y1="0" x2="0.5" y2="1">
    <stop offset="0" stop-color="#4a4650"/><stop offset=".45" stop-color="#242129"/><stop offset="1" stop-color="#0d0c10"/>
  </linearGradient>
  <linearGradient id="ct-inner" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#f0b9bc"/><stop offset="1" stop-color="#b96f7a"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round" stroke-linecap="round">
  <path d="M26 132 Q120 106 214 132" fill="none" stroke="#17151a" stroke-width="11"/>
  <path d="M26 132 Q120 106 214 132" fill="none" stroke="#4a4650" stroke-width="3" opacity=".55"/>
  <path d="M38 120 Q34 48 68 20 Q96 62 88 116 Z" fill="url(#ct-fur)" stroke="#08070a" stroke-width="3"/>
  <path d="M202 120 Q206 48 172 20 Q144 62 152 116 Z" fill="url(#ct-fur)" stroke="#08070a" stroke-width="3"/>
  <path d="M55 107 Q54 60 70 40 Q82 72 76 108 Z" fill="url(#ct-inner)" opacity=".9"/>
  <path d="M185 107 Q186 60 170 40 Q158 72 164 108 Z" fill="url(#ct-inner)" opacity=".9"/>
  <path d="M45 114 Q45 66 66 31" fill="none" stroke="#8f8a96" stroke-width="1.4" opacity=".38"/>
  <path d="M195 114 Q195 66 174 31" fill="none" stroke="#8f8a96" stroke-width="1.4" opacity=".38"/>
  <path d="M60 104 Q62 70 70 52" fill="none" stroke="#ffe2e2" stroke-width="1.2" opacity=".25"/>
  <path d="M180 104 Q178 70 170 52" fill="none" stroke="#ffe2e2" stroke-width="1.2" opacity=".25"/>
</g>
`);

const BUNNY_EARS = svg(240, 220, `
<defs>
  <linearGradient id="bn-fur" x1="0" y1="0" x2="0.6" y2="1">
    <stop offset="0" stop-color="#fffdf9"/><stop offset=".55" stop-color="#efe8de"/><stop offset="1" stop-color="#cfc5b8"/>
  </linearGradient>
  <linearGradient id="bn-inner" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#f6c9d4"/><stop offset="1" stop-color="#dc93a8"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round" stroke-linecap="round">
  <path d="M55 200 Q120 178 185 200" fill="none" stroke="#d8d0c5" stroke-width="10"/>
  <path d="M55 200 Q120 178 185 200" fill="none" stroke="#fffdf9" stroke-width="4" opacity=".7"/>
  <path d="M76 198 C34 166 34 54 56 22 C80 28 96 92 90 154 C88 176 84 192 76 198Z" fill="url(#bn-fur)" stroke="#c8beb1" stroke-width="2.4"/>
  <path d="M164 198 C206 166 206 54 184 22 C160 28 144 92 150 154 C152 176 156 192 164 198Z" fill="url(#bn-fur)" stroke="#c8beb1" stroke-width="2.4"/>
  <path d="M77 174 C54 144 52 72 63 42 C72 60 77 112 74 158 Z" fill="url(#bn-inner)" opacity=".92"/>
  <path d="M163 174 C186 144 188 72 177 42 C168 60 163 112 166 158 Z" fill="url(#bn-inner)" opacity=".92"/>
  <path d="M68 182 C58 142 58 78 64 49" fill="none" stroke="#fff" stroke-width="1.6" opacity=".6"/>
  <path d="M172 182 C182 142 182 78 176 49" fill="none" stroke="#fff" stroke-width="1.6" opacity=".6"/>
  <path d="M82 176 C74 140 72 94 74 68" fill="none" stroke="#b98d98" stroke-width="1" opacity=".35"/>
  <path d="M158 176 C166 140 168 94 166 68" fill="none" stroke="#b98d98" stroke-width="1" opacity=".35"/>
</g>
`);

const BEAR_EARS = svg(240, 140, `
<defs>
  <linearGradient id="br-fur" x1="0" y1="0" x2="0.4" y2="1">
    <stop offset="0" stop-color="#a77a57"/><stop offset=".55" stop-color="#6d4a32"/><stop offset="1" stop-color="#352317"/>
  </linearGradient>
  <linearGradient id="br-inner" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#d8b08a"/><stop offset="1" stop-color="#9c6d4b"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round">
  <path d="M30 128 Q120 106 210 128" fill="none" stroke="#5b3d28" stroke-width="11" stroke-linecap="round"/>
  <circle cx="54" cy="58" r="38" fill="url(#br-fur)" stroke="#2b1d14" stroke-width="3"/>
  <circle cx="186" cy="58" r="38" fill="url(#br-fur)" stroke="#2b1d14" stroke-width="3"/>
  <circle cx="56" cy="60" r="23" fill="url(#br-inner)" opacity=".9"/>
  <circle cx="184" cy="60" r="23" fill="url(#br-inner)" opacity=".9"/>
  <path d="M28 45 Q34 27 50 23" fill="none" stroke="#d6b491" stroke-width="2" opacity=".4"/>
  <path d="M212 45 Q206 27 190 23" fill="none" stroke="#d6b491" stroke-width="2" opacity=".4"/>
  <path d="M40 71 Q48 78 57 79" fill="none" stroke="#f0d2b0" stroke-width="1.2" opacity=".3"/>
  <path d="M200 71 Q192 78 183 79" fill="none" stroke="#f0d2b0" stroke-width="1.2" opacity=".3"/>
</g>
`);

const CROWN = svg(240, 130, `
<defs>
  <linearGradient id="cr-gold" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#f8e4a4"/><stop offset=".35" stop-color="#d6ad54"/><stop offset=".7" stop-color="#a87a2e"/><stop offset="1" stop-color="#6e4a17"/>
  </linearGradient>
  <linearGradient id="cr-band" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#e8c878"/><stop offset="1" stop-color="#916522"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round" stroke-linecap="round">
  <path d="M28 108 L42 44 L78 72 L120 18 L162 72 L198 44 L212 108 Z" fill="url(#cr-gold)" stroke="#6f4b17" stroke-width="2.5"/>
  <rect x="26" y="100" width="188" height="20" rx="5" fill="url(#cr-band)" stroke="#6f4b17" stroke-width="2"/>
  <path d="M36 58 L46 96M204 58 L194 96M120 26 L120 96" fill="none" stroke="#fff2bd" stroke-width="2" opacity=".32"/>
  <path d="M50 92 Q120 84 190 92" fill="none" stroke="#fff4c8" stroke-width="1.5" opacity=".4"/>
  <circle cx="42" cy="46" r="5" fill="#d05555" stroke="#7f2b2b" stroke-width="1.4"/>
  <circle cx="120" cy="20" r="5.5" fill="#4d7fbd" stroke="#294a75" stroke-width="1.4"/>
  <circle cx="198" cy="46" r="5" fill="#5a9668" stroke="#2e5a39" stroke-width="1.4"/>
  <circle cx="74" cy="104" r="3" fill="#fff0b4"/><circle cx="96" cy="104" r="3" fill="#fff0b4"/>
  <circle cx="120" cy="104" r="3" fill="#fff0b4"/><circle cx="144" cy="104" r="3" fill="#fff0b4"/>
  <circle cx="166" cy="104" r="3" fill="#fff0b4"/>
  <path d="M52 74 L58 64" stroke="#fff8db" stroke-width="2" opacity=".5"/>
</g>
`);

const HALO = svg(240, 80, `
<defs>
  <radialGradient id="hl-glow" cx=".5" cy=".5" r=".5">
    <stop offset=".45" stop-color="#ffe9a6" stop-opacity=".34"/>
    <stop offset=".75" stop-color="#f5cf68" stop-opacity=".12"/>
    <stop offset="1" stop-color="#f5cf68" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="hl-gold" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fff0b4"/><stop offset=".5" stop-color="#d8ad4d"/><stop offset="1" stop-color="#8f6523"/>
  </linearGradient>
</defs>
<g>
  <ellipse cx="120" cy="44" rx="116" ry="34" fill="url(#hl-glow)"/>
  <ellipse cx="120" cy="44" rx="86" ry="18" fill="none" stroke="url(#hl-gold)" stroke-width="8"/>
  <ellipse cx="120" cy="44" rx="80" ry="14" fill="none" stroke="#fff4c2" stroke-width="2" opacity=".6"/>
  <path d="M38 44 Q120 28 202 44" fill="none" stroke="#fff9dd" stroke-width="2" opacity=".5"/>
  <circle cx="120" cy="24" r="2.2" fill="#fff6cc" opacity=".7"/>
</g>
`);

const TOP_HAT = svg(240, 190, `
<defs>
  <linearGradient id="th-felt" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#1b1a1d"/><stop offset=".28" stop-color="#3d3a40"/><stop offset=".55" stop-color="#141316"/><stop offset="1" stop-color="#060608"/>
  </linearGradient>
  <linearGradient id="th-brim" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#2f2c31"/><stop offset=".55" stop-color="#121114"/><stop offset="1" stop-color="#050506"/>
  </linearGradient>
  <linearGradient id="th-band" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#6f2f38"/><stop offset=".55" stop-color="#3c171d"/><stop offset="1" stop-color="#1d0a0d"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round">
  <ellipse cx="120" cy="168" rx="104" ry="18" fill="url(#th-brim)" stroke="#050506" stroke-width="2"/>
  <path d="M53 158 L60 30 Q60 20 72 20 L168 20 Q180 20 180 30 L187 158 Z" fill="url(#th-felt)" stroke="#050506" stroke-width="2"/>
  <ellipse cx="120" cy="21" rx="60" ry="10" fill="#242227" stroke="#08080a" stroke-width="1.4"/>
  <path d="M53 142 Q120 154 187 142" fill="none" stroke="#08080a" stroke-width="2" opacity=".6"/>
  <path d="M54 132 Q120 143 186 132 L184 152 Q120 163 56 152 Z" fill="url(#th-band)"/>
  <path d="M60 138 Q120 148 180 138" fill="none" stroke="#9d5b61" stroke-width="1.5" opacity=".35"/>
  <path d="M68 36 L64 132" fill="none" stroke="#6e6972" stroke-width="3" opacity=".28"/>
  <path d="M80 33 L77 124" fill="none" stroke="#b7b0b8" stroke-width="1" opacity=".16"/>
  <path d="M166 40 L169 130" fill="none" stroke="#000" stroke-width="4" opacity=".35"/>
  <ellipse cx="120" cy="168" rx="72" ry="9" fill="none" stroke="#4f4b52" stroke-width="1" opacity=".35"/>
</g>
`);

const FEDORA = svg(240, 150, `
<defs>
  <linearGradient id="fd-felt" x1="0" y1="0" x2="0.7" y2="1">
    <stop offset="0" stop-color="#55504a"/><stop offset=".4" stop-color="#2e2a26"/><stop offset="1" stop-color="#141210"/>
  </linearGradient>
  <linearGradient id="fd-brim" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#3c3731"/><stop offset=".5" stop-color="#211e1a"/><stop offset="1" stop-color="#0d0b09"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round">
  <ellipse cx="120" cy="130" rx="108" ry="20" fill="url(#fd-brim)" stroke="#0b0907" stroke-width="2"/>
  <path d="M66 128 L72 42 Q72 28 86 28 L154 28 Q168 28 168 42 L174 128 Z" fill="url(#fd-felt)" stroke="#0b0907" stroke-width="2"/>
  <path d="M86 28 Q102 48 120 36 Q138 48 154 28 Q146 22 120 22 Q94 22 86 28Z" fill="#1a1714"/>
  <path d="M84 35 Q102 52 120 40 Q138 52 156 35" fill="none" stroke="#6c645a" stroke-width="1.2" opacity=".4"/>
  <path d="M67 108 Q120 118 173 108 L174 126 Q120 136 66 126 Z" fill="#100d0a"/>
  <path d="M68 108 Q120 118 172 108" fill="none" stroke="#827768" stroke-width="1.4" opacity=".35"/>
  <rect x="108" y="109" width="24" height="17" rx="2" fill="none" stroke="#8d7a58" stroke-width="2"/>
  <path d="M80 40 L75 104" fill="none" stroke="#8b8276" stroke-width="2.4" opacity=".28"/>
  <path d="M160 44 L165 104" fill="none" stroke="#000" stroke-width="3" opacity=".32"/>
  <path d="M34 132 Q120 146 206 132" fill="none" stroke="#5d554b" stroke-width="1" opacity=".32"/>
</g>
`);

const COWBOY_HAT = svg(240, 170, `
<defs>
  <linearGradient id="cb-felt" x1="0" y1="0" x2="0.45" y2="1">
    <stop offset="0" stop-color="#d0a06a"/><stop offset=".45" stop-color="#9a6a3d"/><stop offset="1" stop-color="#4e321b"/>
  </linearGradient>
  <linearGradient id="cb-brim" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#b98551"/><stop offset=".55" stop-color="#7a4e29"/><stop offset="1" stop-color="#3b2513"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round">
  <path d="M12 140 Q54 116 120 118 Q186 116 228 140 Q186 162 120 162 Q54 162 12 140Z" fill="url(#cb-brim)" stroke="#3c2412" stroke-width="2"/>
  <path d="M60 130 L68 44 Q68 30 84 26 Q102 36 120 26 Q138 36 156 26 Q172 30 172 44 L180 130 Z" fill="url(#cb-felt)" stroke="#3c2412" stroke-width="2"/>
  <path d="M84 26 Q102 36 120 26 Q138 36 156 26 Q148 18 120 18 Q92 18 84 26Z" fill="#6e4625"/>
  <path d="M68 108 Q120 118 172 108 L174 126 Q120 136 66 126 Z" fill="#3a2412"/>
  <path d="M68 108 Q120 118 172 108" fill="none" stroke="#d2a46e" stroke-width="1.2" opacity=".35"/>
  <rect x="106" y="110" width="28" height="15" rx="3" fill="none" stroke="#c9a15f" stroke-width="2"/>
  <circle cx="120" cy="117" r="2.2" fill="#c9a15f"/>
  <path d="M78 42 L73 104" fill="none" stroke="#e2bd8f" stroke-width="2" opacity=".28"/>
  <path d="M162 46 L167 104" fill="none" stroke="#2b1a0c" stroke-width="3" opacity=".3"/>
  <path d="M20 139 Q60 124 120 126 Q180 124 220 139" fill="none" stroke="#e0b98b" stroke-width="1" stroke-dasharray="4 5" opacity=".45"/>
  <path d="M22 145 Q62 132 120 134 Q178 132 218 145" fill="none" stroke="#2b1a0c" stroke-width="1.2" opacity=".35"/>
</g>
`);

const BEANIE = svg(240, 150, `
<defs>
  <linearGradient id="be-knit" x1="0" y1="0" x2="0.5" y2="1">
    <stop offset="0" stop-color="#49617a"/><stop offset=".5" stop-color="#2b3d50"/><stop offset="1" stop-color="#15212c"/>
  </linearGradient>
  <linearGradient id="be-cuff" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#60788f"/><stop offset=".5" stop-color="#34495d"/><stop offset="1" stop-color="#1a2834"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round">
  <path d="M54 112 Q54 30 120 24 Q186 30 186 112 Z" fill="url(#be-knit)" stroke="#0e1720" stroke-width="2"/>
  <path d="M52 106 Q120 94 188 106 L188 138 Q120 148 52 138 Z" fill="url(#be-cuff)" stroke="#0e1720" stroke-width="2"/>
  <path d="M68 42 Q76 32 90 28M172 42 Q164 32 150 28" fill="none" stroke="#93a8ba" stroke-width="1.4" opacity=".3"/>
  <path d="M70 50 L66 102M86 42 L83 100M104 37 L102 98M120 35 L120 97M138 37 L140 98M156 42 L159 100M172 50 L176 102" fill="none" stroke="#0c141b" stroke-width="1.4" opacity=".28"/>
  <path d="M64 112 L62 134M80 110 L79 138M96 108 L96 140M112 107 L112 142M128 107 L128 142M144 108 L145 140M160 110 L162 138M176 112 L179 134" fill="none" stroke="#8ca2b4" stroke-width="1.1" opacity=".24"/>
  <path d="M118 34 L122 34 L124 46 L120 50 L116 46 Z" fill="#8a6a3e" stroke="#4d3820" stroke-width="1"/>
  <path d="M62 106 Q120 96 178 106" fill="none" stroke="#a7bfd1" stroke-width="1.2" opacity=".3"/>
  <path d="M120 24 Q154 26 174 50" fill="none" stroke="#8da3b5" stroke-width="1" opacity=".22"/>
</g>
`);

const PARTY_HAT = svg(240, 210, `
<defs>
  <linearGradient id="ph-cream" x1="0" y1="0" x2="0.6" y2="1">
    <stop offset="0" stop-color="#fff3d8"/><stop offset=".55" stop-color="#e7cfa4"/><stop offset="1" stop-color="#b58e5a"/>
  </linearGradient>
  <linearGradient id="ph-coral" x1="0" y1="0" x2="0.6" y2="1">
    <stop offset="0" stop-color="#e98a7b"/><stop offset=".55" stop-color="#bb5a51"/><stop offset="1" stop-color="#79322e"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round">
  <path d="M120 18 L52 190 Q120 202 188 190 Z" fill="url(#ph-cream)" stroke="#8a6737" stroke-width="2"/>
  <path d="M100 28 L64 166 Q80 170 96 171 Z" fill="url(#ph-coral)" opacity=".9"/>
  <path d="M140 28 L176 166 Q160 170 144 171 Z" fill="url(#ph-coral)" opacity=".9"/>
  <path d="M84 118 L156 118 L150 140 L90 140 Z" fill="url(#ph-coral)" opacity=".92"/>
  <rect x="50" y="184" width="140" height="14" rx="5" fill="#c28f55" stroke="#7d5729" stroke-width="1.6"/>
  <path d="M66 188 Q120 194 174 188" fill="none" stroke="#f1d5a7" stroke-width="1.2" opacity=".45"/>
  <path d="M110 26 L104 184" fill="none" stroke="#fff8e7" stroke-width="2" opacity=".3"/>
  <circle cx="120" cy="16" r="13" fill="#e9b85e" stroke="#9e6f28" stroke-width="2"/>
  <path d="M112 12 Q120 8 128 12" fill="none" stroke="#fff0bf" stroke-width="2" opacity=".6"/>
</g>
`);

const FLOWER_CROWN = svg(240, 110, `
<defs>
  <linearGradient id="fc-vine" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#7d8360"/><stop offset="1" stop-color="#414a35"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round">
  <path d="M18 92 Q120 44 222 92" fill="none" stroke="url(#fc-vine)" stroke-width="6" stroke-linecap="round"/>
  <path d="M28 88 Q120 52 212 88" fill="none" stroke="#9da37c" stroke-width="1.4" opacity=".45"/>
  <g transform="translate(42 80) rotate(-18)">
    <ellipse cx="-12" cy="0" rx="9" ry="5" fill="#b8848c"/><ellipse cx="12" cy="0" rx="9" ry="5" fill="#b8848c"/>
    <ellipse cx="0" cy="-12" rx="5" ry="9" fill="#c8939b"/><ellipse cx="0" cy="12" rx="5" ry="9" fill="#a8757e"/>
    <circle cx="0" cy="0" r="5" fill="#e4c27e"/><circle cx="-1.5" cy="-1.5" r="1.4" fill="#fff0c8"/>
  </g>
  <g transform="translate(78 63) rotate(8)">
    <ellipse cx="-13" cy="0" rx="10" ry="5.5" fill="#d8cab4"/><ellipse cx="13" cy="0" rx="10" ry="5.5" fill="#d8cab4"/>
    <ellipse cx="0" cy="-13" rx="5.5" ry="10" fill="#e6d9c4"/><ellipse cx="0" cy="13" rx="5.5" ry="10" fill="#c8b99f"/>
    <circle cx="0" cy="0" r="5" fill="#b78d4d"/><circle cx="-1.5" cy="-1.5" r="1.4" fill="#fff3d4"/>
  </g>
  <g transform="translate(120 54)">
    <ellipse cx="-14" cy="0" rx="10" ry="6" fill="#a891b1"/><ellipse cx="14" cy="0" rx="10" ry="6" fill="#a891b1"/>
    <ellipse cx="0" cy="-14" rx="6" ry="10" fill="#bca7c4"/><ellipse cx="0" cy="14" rx="6" ry="10" fill="#937f9d"/>
    <circle cx="0" cy="0" r="5.4" fill="#d9b96c"/><circle cx="-1.4" cy="-1.4" r="1.5" fill="#fff4cf"/>
  </g>
  <g transform="translate(162 63) rotate(-6)">
    <ellipse cx="-13" cy="0" rx="10" ry="5.5" fill="#c79b7a"/><ellipse cx="13" cy="0" rx="10" ry="5.5" fill="#c79b7a"/>
    <ellipse cx="0" cy="-13" rx="5.5" ry="10" fill="#d7ad8c"/><ellipse cx="0" cy="13" rx="5.5" ry="10" fill="#b08463"/>
    <circle cx="0" cy="0" r="5" fill="#8f6732"/><circle cx="-1.5" cy="-1.5" r="1.4" fill="#ffe9bf"/>
  </g>
  <g transform="translate(198 80) rotate(16)">
    <ellipse cx="-11" cy="0" rx="8" ry="5" fill="#b8848c"/><ellipse cx="11" cy="0" rx="8" ry="5" fill="#b8848c"/>
    <ellipse cx="0" cy="-11" rx="5" ry="8" fill="#cf9ca4"/><ellipse cx="0" cy="11" rx="5" ry="8" fill="#a8757e"/>
    <circle cx="0" cy="0" r="4.6" fill="#dfba75"/><circle cx="-1.3" cy="-1.3" r="1.3" fill="#fff0c8"/>
  </g>
  <ellipse cx="58" cy="72" rx="10" ry="4.5" fill="#68734f" transform="rotate(-38 58 72)"/>
  <ellipse cx="94" cy="57" rx="10" ry="4.5" fill="#556043" transform="rotate(30 94 57)"/>
  <ellipse cx="146" cy="57" rx="10" ry="4.5" fill="#68734f" transform="rotate(-28 146 57)"/>
  <ellipse cx="182" cy="72" rx="10" ry="4.5" fill="#556043" transform="rotate(36 182 72)"/>
</g>
`);

const HEADPHONES = svg(240, 150, `
<defs>
  <linearGradient id="hp-band" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#4e5259"/><stop offset=".5" stop-color="#22252a"/><stop offset="1" stop-color="#0c0d10"/>
  </linearGradient>
  <linearGradient id="hp-cup" x1="0" y1="0" x2="0.4" y2="1">
    <stop offset="0" stop-color="#3a3e45"/><stop offset=".55" stop-color="#181a1e"/><stop offset="1" stop-color="#08090b"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round" stroke-linecap="round">
  <path d="M38 116 Q38 28 120 28 Q202 28 202 116" fill="none" stroke="url(#hp-band)" stroke-width="17"/>
  <path d="M46 112 Q46 38 120 38 Q194 38 194 112" fill="none" stroke="#70747c" stroke-width="3" opacity=".3"/>
  <rect x="22" y="78" width="42" height="58" rx="18" fill="url(#hp-cup)" stroke="#08090b" stroke-width="2"/>
  <rect x="176" y="78" width="42" height="58" rx="18" fill="url(#hp-cup)" stroke="#08090b" stroke-width="2"/>
  <rect x="30" y="86" width="26" height="42" rx="12" fill="#101216" stroke="#4b4f57" stroke-width="1.4"/>
  <rect x="184" y="86" width="26" height="42" rx="12" fill="#101216" stroke="#4b4f57" stroke-width="1.4"/>
  <circle cx="43" cy="107" r="8" fill="none" stroke="#6b7079" stroke-width="1.6"/>
  <circle cx="197" cy="107" r="8" fill="none" stroke="#6b7079" stroke-width="1.6"/>
  <path d="M43 78 L43 68M197 78 L197 68" stroke="#8e949e" stroke-width="3"/>
  <path d="M54 92 Q60 84 68 86" fill="none" stroke="#d9dee5" stroke-width="1.2" opacity=".3"/>
  <path d="M172 92 Q178 84 186 86" fill="none" stroke="#d9dee5" stroke-width="1.2" opacity=".3"/>
  <path d="M74 42 Q98 32 120 32" fill="none" stroke="#aeb3bb" stroke-width="1.2" opacity=".25"/>
</g>
`);

const SANTA_HAT = svg(240, 200, `
<defs>
  <linearGradient id="sh-red" x1="0" y1="0" x2="0.45" y2="1">
    <stop offset="0" stop-color="#d95454"/><stop offset=".45" stop-color="#a72d33"/><stop offset="1" stop-color="#5e1419"/>
  </linearGradient>
  <linearGradient id="sh-fur" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fffdf6"/><stop offset=".55" stop-color="#eee6d8"/><stop offset="1" stop-color="#c9bfae"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round">
  <path d="M56 178 Q58 112 104 66 Q142 28 196 34 Q178 52 164 64 Q132 90 122 146 L188 150 Q190 166 184 184 Z" fill="url(#sh-red)" stroke="#571116" stroke-width="2"/>
  <path d="M56 168 Q120 154 190 168 Q192 184 184 194 Q120 202 58 194 Q50 184 56 168Z" fill="url(#sh-fur)" stroke="#b8ad9b" stroke-width="1.6"/>
  <path d="M72 170 Q120 160 174 170" fill="none" stroke="#fffaf0" stroke-width="1.5" opacity=".65"/>
  <circle cx="198" cy="30" r="21" fill="url(#sh-fur)" stroke="#b8ad9b" stroke-width="1.6"/>
  <path d="M82 160 Q92 110 122 76" fill="none" stroke="#f08a86" stroke-width="2" opacity=".28"/>
  <path d="M152 154 Q150 118 174 92" fill="none" stroke="#701b20" stroke-width="3" opacity=".22"/>
  <path d="M68 184 Q120 192 178 184" fill="none" stroke="#c7bcaa" stroke-width="1.2" opacity=".5"/>
</g>
`);

const ANTLERS = svg(240, 180, `
<defs>
  <linearGradient id="an-bone" x1="0" y1="0" x2="0.5" y2="1">
    <stop offset="0" stop-color="#c9a57a"/><stop offset=".55" stop-color="#93673f"/><stop offset="1" stop-color="#4f3520"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round" stroke-linecap="round">
  <path d="M44 166 Q120 146 196 166" fill="none" stroke="#4b3421" stroke-width="11"/>
  <path d="M60 158 C54 128 66 102 58 76 C52 56 60 38 76 24 C78 48 70 62 78 78 C86 94 82 120 92 142" fill="none" stroke="url(#an-bone)" stroke-width="9"/>
  <path d="M180 158 C186 128 174 102 182 76 C188 56 180 38 164 24 C162 48 170 62 162 78 C154 94 158 120 148 142" fill="none" stroke="url(#an-bone)" stroke-width="9"/>
  <path d="M62 106 C78 100 88 88 92 74 M66 72 C78 66 82 54 80 42" fill="none" stroke="url(#an-bone)" stroke-width="6"/>
  <path d="M178 106 C162 100 152 88 148 74 M174 72 C162 66 158 54 160 42" fill="none" stroke="url(#an-bone)" stroke-width="6"/>
  <path d="M71 144 C82 132 96 126 110 124 M169 144 C158 132 144 126 130 124" fill="none" stroke="#d3b08a" stroke-width="2" opacity=".3"/>
  <path d="M64 156 Q120 142 176 156" fill="none" stroke="#7d5a39" stroke-width="1.4" opacity=".45"/>
</g>
`);

// ---- Mouth ---------------------------------------------------------------

const HANDLEBAR = svg(240, 80, `
<defs>
  <linearGradient id="hb-hair" x1="0" y1="0" x2="0.4" y2="1">
    <stop offset="0" stop-color="#6b4a36"/><stop offset=".45" stop-color="#3a2418"/><stop offset="1" stop-color="#160d08"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round" stroke-linecap="round">
  <path d="M120 28 C102 22 82 26 64 38 C46 50 28 50 18 40 C11 33 13 22 21 17 C29 12 39 18 36 27 C34 33 26 34 21 29 C29 43 47 48 63 39 C80 30 101 27 120 33 C139 27 160 30 177 39 C193 48 211 43 219 29 C214 34 206 33 204 27 C201 18 211 12 219 17 C227 22 229 33 222 40 C212 50 194 50 176 38 C158 26 138 22 120 28 Z" fill="url(#hb-hair)" stroke="#140b07" stroke-width="1.4"/>
  <path d="M32 22 Q37 17 42 22" fill="none" stroke="#a97a5c" stroke-width="1" opacity=".45"/>
  <path d="M198 22 Q203 17 208 22" fill="none" stroke="#a97a5c" stroke-width="1" opacity=".45"/>
  <path d="M47 36 Q66 29 84 34 M156 34 Q174 29 193 36" fill="none" stroke="#9b6b4e" stroke-width="1" opacity=".32"/>
  <path d="M60 40 Q80 33 100 35 M140 35 Q160 33 180 40" fill="none" stroke="#160d08" stroke-width="1" opacity=".4"/>
  <path d="M28 40 Q38 45 48 43 M192 43 Q202 45 212 40" fill="none" stroke="#c08d6b" stroke-width=".9" opacity=".28"/>
</g>
`);

const CHEVRON = svg(240, 62, `
<defs>
  <linearGradient id="cv-hair" x1="0" y1="0" x2="0.5" y2="1">
    <stop offset="0" stop-color="#72513a"/><stop offset=".5" stop-color="#41291b"/><stop offset="1" stop-color="#1a0f09"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round" stroke-linecap="round">
  <path d="M120 16 C98 16 76 23 55 36 L20 52 C15 55 17 61 23 59 L62 46 C84 38 102 34 120 34 C138 34 156 38 178 46 L217 59 C223 61 225 55 220 52 L185 36 C164 23 142 16 120 16Z" fill="url(#cv-hair)" stroke="#160c06" stroke-width="1.2"/>
  <path d="M48 41 Q70 29 94 29 M146 29 Q170 29 192 41" fill="none" stroke="#a67a59" stroke-width="1" opacity=".4"/>
  <path d="M64 40 Q86 32 106 32 M134 32 Q154 32 176 40" fill="none" stroke="#170d07" stroke-width="1" opacity=".35"/>
  <path d="M34 51 Q40 54 48 52 M192 52 Q200 54 206 51" fill="none" stroke="#c39470" stroke-width=".9" opacity=".28"/>
</g>
`);

const WALRUS = svg(240, 90, `
<defs>
  <linearGradient id="wl-hair" x1="0" y1="0" x2="0.5" y2="1">
    <stop offset="0" stop-color="#6d6257"/><stop offset=".5" stop-color="#40372f"/><stop offset="1" stop-color="#1a1511"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round" stroke-linecap="round">
  <path d="M120 16 C96 15 70 23 50 39 C38 49 24 51 13 48 C10 61 22 73 40 76 C55 78 68 71 80 65 C92 79 106 86 120 86 C134 86 148 79 160 65 C172 71 185 78 200 76 C218 73 230 61 227 48 C216 51 202 49 190 39 C170 23 144 15 120 16Z" fill="url(#wl-hair)" stroke="#140f0b" stroke-width="1.4"/>
  <path d="M58 34 Q76 26 96 27 M144 27 Q164 26 182 34" fill="none" stroke="#b7a18c" stroke-width="1" opacity=".35"/>
  <path d="M50 40 Q70 32 90 34 M150 34 Q170 32 190 40" fill="none" stroke="#17110d" stroke-width="1" opacity=".4"/>
  <path d="M34 48 Q48 54 64 50 M176 50 Q192 54 206 48" fill="none" stroke="#c3ad96" stroke-width=".9" opacity=".28"/>
  <path d="M74 60 Q84 70 100 72 M166 60 Q156 70 140 72" fill="none" stroke="#0f0b08" stroke-width="1" opacity=".4"/>
  <path d="M92 76 Q104 82 120 82 Q136 82 148 76" fill="none" stroke="#cbb49d" stroke-width=".9" opacity=".25"/>
</g>
`);

const PENCIL = svg(240, 36, `
<defs>
  <linearGradient id="pc-hair" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#5a4232"/><stop offset=".55" stop-color="#2d1d13"/><stop offset="1" stop-color="#100a06"/>
  </linearGradient>
</defs>
<g stroke-linecap="round" stroke-linejoin="round">
  <path d="M120 9 C102 9 82 13 62 20 L28 30 C20 32 18 36 24 37 L52 33 C76 28 100 25 120 25 C140 25 164 28 188 33 L216 37 C222 36 220 32 212 30 L178 20 C158 13 138 9 120 9Z" fill="url(#pc-hair)" stroke="#0e0805" stroke-width="1.1"/>
  <path d="M62 25 Q90 16 120 16 M120 16 Q150 16 178 25" fill="none" stroke="#a1816b" stroke-width=".9" opacity=".35"/>
  <path d="M44 32 Q60 30 74 28 M166 28 Q180 30 196 32" fill="none" stroke="#0f0906" stroke-width="1" opacity=".4"/>
</g>
`);

const BOW_TIE = svg(240, 100, `
<defs>
  <linearGradient id="bt-silk" x1="0" y1="0" x2="0.4" y2="1">
    <stop offset="0" stop-color="#3b3f47"/><stop offset=".38" stop-color="#171a1f"/><stop offset="1" stop-color="#070809"/>
  </linearGradient>
  <linearGradient id="bt-knot" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#4b5059"/><stop offset="1" stop-color="#0d0f12"/>
  </linearGradient>
</defs>
<g stroke-linejoin="round" stroke-linecap="round">
  <path d="M116 50 L26 16 Q14 12 16 26 L18 74 Q20 88 32 84 Z" fill="url(#bt-silk)" stroke="#050607" stroke-width="1.6"/>
  <path d="M124 50 L214 16 Q226 12 224 26 L222 74 Q220 88 208 84 Z" fill="url(#bt-silk)" stroke="#050607" stroke-width="1.6"/>
  <path d="M68 34 L34 23 M68 66 L34 77 M172 34 L206 23 M172 66 L206 77" fill="none" stroke="#707780" stroke-width="1.2" opacity=".28"/>
  <rect x="106" y="38" width="28" height="24" rx="6" fill="url(#bt-knot)" stroke="#050607" stroke-width="1.4"/>
  <path d="M111 42 L111 58" fill="none" stroke="#8b929c" stroke-width="1" opacity=".3"/>
  <path d="M44 28 Q54 24 64 28" fill="none" stroke="#b9c0c9" stroke-width="1" opacity=".22"/>
  <path d="M176 28 Q186 24 196 28" fill="none" stroke="#b9c0c9" stroke-width="1" opacity=".22"/>
</g>
`);

export const FILTER_ART = {
  wayfarer: WAYFARER,
  aviator: AVIATOR,
  roundwire: ROUND_WIRE,
  cateye: CAT_EYE,
  heart: HEART_GLASSES,
  star: STAR_GLASSES,
  goggles: SKI_GOGGLE,
  matinee: MATINEE_3D,
  monocle: MONOCLE,
  catears: CAT_EARS,
  bunnyears: BUNNY_EARS,
  bearears: BEAR_EARS,
  crown: CROWN,
  halo: HALO,
  tophat: TOP_HAT,
  fedora: FEDORA,
  cowboy: COWBOY_HAT,
  beanie: BEANIE,
  party: PARTY_HAT,
  flowercrown: FLOWER_CROWN,
  headphones: HEADPHONES,
  santa: SANTA_HAT,
  antlers: ANTLERS,
  handlebar: HANDLEBAR,
  chevron: CHEVRON,
  walrus: WALRUS,
  pencil: PENCIL,
  bowtie: BOW_TIE
};
