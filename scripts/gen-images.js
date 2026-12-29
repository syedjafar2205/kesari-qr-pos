// Generates 12 cohesive, warm, editorial SVG dish illustrations in public/images/
// (Uses PNG filenames avoided; updates db seed references cleanly to .svg too!)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', 'public', 'images');
fs.mkdirSync(OUT, { recursive: true });

const card = (bg, accent, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">
  <defs>
    <radialGradient id="g" cx="35%" cy="30%" r="80%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0.18"/>
    </radialGradient>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="8" stdDeviation="7" flood-color="#5C2A0B" flood-opacity="0.16"/>
    </filter>
  </defs>
  <rect width="240" height="240" rx="28" fill="${bg}"/>
  <rect width="240" height="240" rx="28" fill="url(#g)"/>
  <circle cx="195" cy="48" r="42" fill="${accent}" opacity="0.08"/>
  <circle cx="42" cy="198" r="36" fill="${accent}" opacity="0.07"/>
  ${inner}
</svg>`;

const items = {
  'masala-chai.svg': card('#FFF0E2', '#E06014', `
    <g filter="url(#sh)">
      <ellipse cx="120" cy="176" rx="68" ry="18" fill="#D9A066"/>
      <ellipse cx="120" cy="173" rx="64" ry="14" fill="#F2C894"/>
      <path d="M78 96 L88 164 C90 174 150 174 152 164 L162 96 Z" fill="#C9733C"/>
      <path d="M78 96 L83 128 C100 135 140 135 157 128 L162 96 Z" fill="#D88750"/>
      <ellipse cx="120" cy="96" rx="42" ry="12" fill="#8C481E"/>
      <ellipse cx="120" cy="97" rx="36" ry="9" fill="#C98A54"/>
      <ellipse cx="114" cy="96" rx="18" ry="4" fill="#E3B381" opacity="0.65"/>
    </g>
    <path d="M102 74 C96 62 108 56 102 44" stroke="#F26B1D" stroke-width="5" stroke-linecap="round" fill="none" opacity="0.6"/>
    <path d="M122 68 C116 55 129 48 122 36" stroke="#F26B1D" stroke-width="5" stroke-linecap="round" fill="none" opacity="0.75"/>
    <path d="M142 74 C136 62 148 56 142 46" stroke="#F26B1D" stroke-width="5" stroke-linecap="round" fill="none" opacity="0.5"/>
    <ellipse cx="66" cy="184" rx="10" ry="6" fill="#6E8F3E" transform="rotate(-22 66 184)"/>
    <ellipse cx="176" cy="182" rx="9" ry="5" fill="#7D4C25" transform="rotate(18 176 182)"/>
  `),
  'paneer-tikka-roll.svg': card('#ECF7EE', '#1E8A4C', `
    <g filter="url(#sh)">
      <ellipse cx="120" cy="176" rx="78" ry="16" fill="#E8DCC8"/>
      <ellipse cx="120" cy="172" rx="76" ry="13" fill="#FFFDF9"/>
      <g transform="rotate(-22 108 126)">
        <rect x="44" y="96" width="122" height="58" rx="28" fill="#E2A45A"/>
        <rect x="44" y="96" width="122" height="24" rx="12" fill="#EDC07E" opacity="0.55"/>
        <ellipse cx="164" cy="125" rx="15" ry="27" fill="#C97C36"/>
        <rect x="155" y="106" width="16" height="16" rx="4" fill="#D94B1E"/>
        <rect x="158" y="124" width="14" height="14" rx="4" fill="#E66227"/>
        <circle cx="168" cy="116" r="5" fill="#32A852"/>
        <circle cx="160" cy="136" r="5" fill="#B63C6D"/>
        <rect x="44" y="114" width="52" height="40" rx="14" fill="#FFFFFF" opacity="0.92"/>
      </g>
    </g>
    <circle cx="172" cy="166" r="16" fill="#2E9D57"/>
    <circle cx="172" cy="166" r="11" fill="#6ED07E"/>
    <path d="M58 64 C66 56 76 62 72 72 C64 76 54 72 58 64 Z" fill="#2E9D57" opacity="0.85"/>
  `),
  'tomato-shorba.svg': card('#FFF1EC', '#D64526', `
    <g filter="url(#sh)">
      <ellipse cx="120" cy="168" rx="68" ry="18" fill="#D9CFC3"/>
      <path d="M52 108 C52 174 188 174 188 108 Z" fill="#FFFDF9"/>
      <ellipse cx="120" cy="108" rx="68" ry="22" fill="#EFE4D6"/>
      <ellipse cx="120" cy="109" rx="59" ry="17" fill="#DC4422"/>
      <path d="M88 109 C104 98 134 118 152 105" stroke="#FFF6E8" stroke-width="5" stroke-linecap="round" fill="none"/>
      <rect x="106" y="101" width="11" height="9" rx="2" fill="#F1C27D" transform="rotate(14 111 105)"/>
      <rect x="128" y="106" width="10" height="8" rx="2" fill="#E6B067" transform="rotate(-12 133 110)"/>
      <circle cx="121" cy="96" r="5" fill="#2D8A4E"/>
      <circle cx="114" cy="99" r="4" fill="#3BA45E"/>
    </g>
    <path d="M104 72 C98 60 110 54 104 42" stroke="#DC4422" stroke-width="4.5" stroke-linecap="round" fill="none" opacity="0.55"/>
    <path d="M132 70 C126 58 138 52 132 40" stroke="#DC4422" stroke-width="4.5" stroke-linecap="round" fill="none" opacity="0.65"/>
  `),
  'veg-thali.svg': card('#EEF3FF', '#2B5B9E', `
    <g filter="url(#sh)">
      <circle cx="120" cy="126" r="82" fill="#C99848"/>
      <circle cx="120" cy="126" r="73" fill="#E8C27A"/>
      <circle cx="120" cy="126" r="68" fill="#F5DDA6"/>
      <circle cx="92" cy="94" r="21" fill="#A67432"/>
      <circle cx="92" cy="94" r="17" fill="#6E331A"/>
      <circle cx="142" cy="92" r="21" fill="#A67432"/>
      <circle cx="142" cy="92" r="17" fill="#E87A2B"/>
      <circle cx="164" cy="134" r="18" fill="#A67432"/>
      <circle cx="164" cy="134" r="14" fill="#FBF8F3"/>
      <ellipse cx="96" cy="148" rx="28" ry="20" fill="#FFFDF7"/>
      <circle cx="104" cy="142" r="2.2" fill="#8C5B2E"/><circle cx="90" cy="151" r="2" fill="#8C5B2E"/>
      <path d="M108 118 C126 106 146 116 144 134 C128 144 106 138 108 118 Z" fill="#F2CD91"/>
      <path d="M116 121 C124 117 132 121 134 128" stroke="#A66A2E" stroke-width="2.5" stroke-linecap="round" fill="none"/>
    </g>
    <circle cx="142" cy="92" r="3.5" fill="#FFF4DE"/>
    <circle cx="92" cy="94" r="3" fill="#E6BE8A"/>
  `),
  'sweet-lassi.svg': card('#FFF9E2', '#D49A1A', `
    <g filter="url(#sh)">
      <path d="M84 58 L92 184 C93 192 147 192 148 184 L156 58 Z" fill="#FFF8E9" stroke="#E8DAC0" stroke-width="3"/>
      <path d="M88 78 L94 180 C95 186 145 186 146 180 L152 78 Z" fill="#FFEFCC"/>
      <ellipse cx="120" cy="78" rx="33" ry="9" fill="#FFFFFF"/>
      <circle cx="108" cy="76" r="2.5" fill="#529E48"/>
      <circle cx="120" cy="79" r="2.5" fill="#D94B72"/>
      <circle cx="131" cy="76" r="2.5" fill="#529E48"/>
      <circle cx="116" cy="74" r="2" fill="#E87A14"/>
      <line x1="138" y1="30" x2="124" y2="112" stroke="#F26B1D" stroke-width="6" stroke-linecap="round"/>
    </g>
    <ellipse cx="120" cy="192" rx="46" ry="8" fill="#D8B982" opacity="0.5"/>
  `),
  'malai-kulfi.svg': card('#FBF2E6', '#A6632E', `
    <g filter="url(#sh)">
      <ellipse cx="120" cy="176" rx="76" ry="18" fill="#2A313D"/>
      <g transform="rotate(-14 96 122)">
        <rect x="92" y="138" width="9" height="40" rx="4" fill="#C99762"/>
        <path d="M78 72 C78 58 114 58 114 72 L119 144 C119 150 73 150 73 144 Z" fill="#FFF3DA"/>
        <circle cx="90" cy="92" r="3" fill="#6AA84F"/>
        <circle cx="104" cy="106" r="2.5" fill="#E87A14"/>
      </g>
      <g transform="rotate(14 144 126)">
        <rect x="139" y="140" width="9" height="40" rx="4" fill="#C99762"/>
        <path d="M126 74 C126 60 162 60 162 74 L167 146 C167 152 121 152 121 146 Z" fill="#FDEBC6"/>
        <circle cx="144" cy="96" r="3" fill="#6AA84F"/>
        <circle cx="136" cy="118" r="2.5" fill="#C9733C"/>
      </g>
    </g>
  `),
  'samosa-chaat.svg': card('#FFF2E6', '#D95B16', `
    <g filter="url(#sh)">
      <ellipse cx="120" cy="154" rx="78" ry="26" fill="#FFFFFF"/>
      <ellipse cx="120" cy="152" rx="68" ry="21" fill="#F4E5D2"/>
      <polygon points="82,148 118,80 148,148" fill="#D98A36"/>
      <polygon points="104,152 138,94 166,152" fill="#E5A24C"/>
      <path d="M90 132 C108 122 132 136 154 124" stroke="#FFFDF9" stroke-width="9" stroke-linecap="round" fill="none"/>
      <path d="M96 138 C114 128 134 142 152 132" stroke="#2D9B50" stroke-width="4" stroke-linecap="round" fill="none"/>
      <path d="M92 142 C110 134 128 148 148 138" stroke="#7A2A1C" stroke-width="3.5" stroke-linecap="round" fill="none"/>
      <circle cx="110" cy="144" r="3.5" fill="#D9264E"/><circle cx="132" cy="142" r="3.5" fill="#D9264E"/>
      <circle cx="122" cy="126" r="3" fill="#D9264E"/><circle cx="142" cy="146" r="3" fill="#F5C13D"/>
    </g>
  `),
  'butter-chicken.svg': card('#FFEFE8', '#C8431C', `
    <g filter="url(#sh)">
      <path d="M56 106 L64 166 C66 184 174 184 176 166 L184 106 Z" fill="#C46B38"/>
      <path d="M56 106 L61 130 C92 140 148 140 179 130 L184 106 Z" fill="#B25928"/>
      <ellipse cx="120" cy="106" rx="64" ry="20" fill="#8C431C"/>
      <ellipse cx="120" cy="107" rx="56" ry="15" fill="#D94E1F"/>
      <ellipse cx="104" cy="105" rx="14" ry="8" fill="#B83914"/>
      <ellipse cx="138" cy="110" rx="13" ry="7" fill="#B83914"/>
      <path d="M88 109 C108 94 136 122 154 104" stroke="#FFF6E8" stroke-width="4.5" stroke-linecap="round" fill="none"/>
      <circle cx="122" cy="98" r="4.5" fill="#2E9D57"/>
    </g>
    <ellipse cx="64" cy="108" rx="9" ry="5" fill="#9E5225"/>
    <ellipse cx="176" cy="108" rx="9" ry="5" fill="#9E5225"/>
  `),
  'cold-coffee.svg': card('#F3ECE6', '#6F4229', `
    <g filter="url(#sh)">
      <path d="M86 58 L93 186 C94 194 146 194 147 186 L154 58 Z" fill="#FFFFFF" stroke="#DDD2C8" stroke-width="3"/>
      <path d="M90 92 L95 182 C96 188 144 188 145 182 L150 92 Z" fill="#8C5939"/>
      <ellipse cx="120" cy="92" rx="31" ry="8" fill="#B68562"/>
      <path d="M90 74 C90 54 150 54 150 74 C150 88 90 88 90 74 Z" fill="#FFF8EE"/>
      <path d="M100 66 C112 76 128 60 140 72" stroke="#5C321A" stroke-width="3.5" stroke-linecap="round" fill="none"/>
      <line x1="132" y1="28" x2="122" y2="128" stroke="#1E293B" stroke-width="5.5" stroke-linecap="round"/>
    </g>
  `),
  'veg-biryani.svg': card('#FFF4E4', '#CC7A14', `
    <g filter="url(#sh)">
      <path d="M52 120 C52 184 188 184 188 120 Z" fill="#FFFFFF"/>
      <ellipse cx="120" cy="120" rx="68" ry="22" fill="#EDE4D5"/>
      <path d="M62 118 C72 80 168 80 178 118 C164 134 76 134 62 118 Z" fill="#F4C96B"/>
      <path d="M84 114 C96 102 116 108 124 98" stroke="#FFF9EB" stroke-width="6" stroke-linecap="round" fill="none"/>
      <path d="M126 118 C138 106 154 114 162 106" stroke="#E0721B" stroke-width="5" stroke-linecap="round" fill="none"/>
      <circle cx="100" cy="118" r="5" fill="#46964B"/>
      <circle cx="138" cy="116" r="4.5" fill="#6E3B1A"/>
      <circle cx="118" cy="108" r="4.5" fill="#6E3B1A"/>
      <path d="M114 90 C122 80 132 86 128 96 C120 100 112 96 114 90 Z" fill="#2E9D57"/>
    </g>
  `),
  'gulab-jamun.svg': card('#FFF0EE', '#A83232', `
    <g filter="url(#sh)">
      <path d="M54 114 C54 176 186 176 186 114 Z" fill="#B86B43"/>
      <ellipse cx="120" cy="114" rx="66" ry="20" fill="#8C4828"/>
      <ellipse cx="120" cy="115" rx="58" ry="15" fill="#DF9646"/>
      <circle cx="100" cy="112" r="24" fill="#6D2818"/>
      <circle cx="94" cy="104" r="7" fill="#9E472D" opacity="0.7"/>
      <circle cx="142" cy="116" r="24" fill="#612214"/>
      <circle cx="136" cy="107" r="7" fill="#9E472D" opacity="0.65"/>
      <circle cx="102" cy="94" r="2.6" fill="#52A34C"/>
      <circle cx="144" cy="98" r="2.6" fill="#52A34C"/>
      <circle cx="120" cy="122" r="2.4" fill="#F2D188"/>
    </g>
  `),
  'crispy-fries.svg': card('#FFF5E6', '#E04E18', `
    <g filter="url(#sh)">
      <g fill="#F4B63F" stroke="#D98B1E" stroke-width="1.5">
        <rect x="80" y="64" width="13" height="82" rx="5" transform="rotate(-14 86 105)"/>
        <rect x="98" y="54" width="13" height="88" rx="5" transform="rotate(-6 104 98)"/>
        <rect x="116" y="52" width="13" height="90" rx="5" transform="rotate(4 122 97)"/>
        <rect x="134" y="60" width="13" height="86" rx="5" transform="rotate(12 140 103)"/>
        <rect x="148" y="72" width="12" height="76" rx="5" transform="rotate(20 154 110)"/>
      </g>
      <path d="M68 112 L80 184 L160 184 L172 112 Z" fill="#1F2937"/>
      <path d="M72 128 L168 128 M76 146 L164 146 M79 164 L161 164" stroke="#475569" stroke-width="3"/>
      <circle cx="108" cy="74" r="2" fill="#DC2626"/><circle cx="126" cy="68" r="2" fill="#DC2626"/><circle cx="138" cy="82" r="2" fill="#DC2626"/>
    </g>
  `),
};

for (const [file, svg] of Object.entries(items)) {
  fs.writeFileSync(path.join(OUT, file), svg, 'utf8');
}
console.log(`Generated ${Object.keys(items).length} dish illustrations in ${OUT}`);
