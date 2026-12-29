// Generates cohesive, warm, editorial SVG dish illustrations in public/images/
// Covers Kesari Cafe, Ember & Bun (Pizza & Burgers), and Nizam's Royal Biryani (Biryani & Tandoor).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', 'public', 'images');
fs.mkdirSync(OUT, { recursive: true });

const card = (bg, accent, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">
  <defs>
    <radialGradient id="g" cx="35%" cy="30%" r="80%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.58"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0.18"/>
    </radialGradient>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="8" stdDeviation="7" flood-color="#3E1E0B" flood-opacity="0.18"/>
    </filter>
  </defs>
  <rect width="240" height="240" rx="28" fill="${bg}"/>
  <rect width="240" height="240" rx="28" fill="url(#g)"/>
  <circle cx="195" cy="48" r="42" fill="${accent}" opacity="0.09"/>
  <circle cx="42" cy="198" r="36" fill="${accent}" opacity="0.08"/>
  ${inner}
</svg>`;

const items = {
  // === Kesari Cafe ===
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
  `),
  'tomato-shorba.svg': card('#FFF1EC', '#D64526', `
    <g filter="url(#sh)">
      <ellipse cx="120" cy="168" rx="68" ry="18" fill="#D9CFC3"/>
      <path d="M52 108 C52 174 188 174 188 108 Z" fill="#FFFDF9"/>
      <ellipse cx="120" cy="108" rx="68" ry="22" fill="#EFE4D6"/>
      <ellipse cx="120" cy="109" rx="59" ry="17" fill="#DC4422"/>
      <path d="M88 109 C104 98 134 118 152 105" stroke="#FFF6E8" stroke-width="5" stroke-linecap="round" fill="none"/>
      <rect x="106" y="101" width="11" height="9" rx="2" fill="#F1C27D" transform="rotate(14 111 105)"/>
      <circle cx="121" cy="96" r="5" fill="#2D8A4E"/>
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
      <path d="M108 118 C126 106 146 116 144 134 C128 144 106 138 108 118 Z" fill="#F2CD91"/>
    </g>
  `),
  'sweet-lassi.svg': card('#FFF9E2', '#D49A1A', `
    <g filter="url(#sh)">
      <path d="M84 58 L92 184 C93 192 147 192 148 184 L156 58 Z" fill="#FFF8E9" stroke="#E8DAC0" stroke-width="3"/>
      <path d="M88 78 L94 180 C95 186 145 186 146 180 L152 78 Z" fill="#FFEFCC"/>
      <ellipse cx="120" cy="78" rx="33" ry="9" fill="#FFFFFF"/>
      <circle cx="108" cy="76" r="2.5" fill="#529E48"/>
      <circle cx="120" cy="79" r="2.5" fill="#D94B72"/>
      <line x1="138" y1="30" x2="124" y2="112" stroke="#F26B1D" stroke-width="6" stroke-linecap="round"/>
    </g>
  `),
  'malai-kulfi.svg': card('#FBF2E6', '#A6632E', `
    <g filter="url(#sh)">
      <ellipse cx="120" cy="176" rx="76" ry="18" fill="#2A313D"/>
      <g transform="rotate(-14 96 122)">
        <rect x="92" y="138" width="9" height="40" rx="4" fill="#C99762"/>
        <path d="M78 72 C78 58 114 58 114 72 L119 144 C119 150 73 150 73 144 Z" fill="#FFF3DA"/>
        <circle cx="90" cy="92" r="3" fill="#6AA84F"/>
      </g>
      <g transform="rotate(14 144 126)">
        <rect x="139" y="140" width="9" height="40" rx="4" fill="#C99762"/>
        <path d="M126 74 C126 60 162 60 162 74 L167 146 C167 152 121 152 121 146 Z" fill="#FDEBC6"/>
        <circle cx="144" cy="96" r="3" fill="#6AA84F"/>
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
      <circle cx="110" cy="144" r="3.5" fill="#D9264E"/><circle cx="132" cy="142" r="3.5" fill="#D9264E"/>
    </g>
  `),
  'butter-chicken.svg': card('#FFEFE8', '#C8431C', `
    <g filter="url(#sh)">
      <path d="M56 106 L64 166 C66 184 174 184 176 166 L184 106 Z" fill="#C46B38"/>
      <ellipse cx="120" cy="106" rx="64" ry="20" fill="#8C431C"/>
      <ellipse cx="120" cy="107" rx="56" ry="15" fill="#D94E1F"/>
      <path d="M88 109 C108 94 136 122 154 104" stroke="#FFF6E8" stroke-width="4.5" stroke-linecap="round" fill="none"/>
      <circle cx="122" cy="98" r="4.5" fill="#2E9D57"/>
    </g>
  `),
  'cold-coffee.svg': card('#F3ECE6', '#6F4229', `
    <g filter="url(#sh)">
      <path d="M86 58 L93 186 C94 194 146 194 147 186 L154 58 Z" fill="#FFFFFF" stroke="#DDD2C8" stroke-width="3"/>
      <path d="M90 92 L95 182 C96 188 144 188 145 182 L150 92 Z" fill="#8C5939"/>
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
      <path d="M114 90 C122 80 132 86 128 96 C120 100 112 96 114 90 Z" fill="#2E9D57"/>
    </g>
  `),
  'gulab-jamun.svg': card('#FFF0EE', '#A83232', `
    <g filter="url(#sh)">
      <path d="M54 114 C54 176 186 176 186 114 Z" fill="#B86B43"/>
      <ellipse cx="120" cy="114" rx="66" ry="20" fill="#8C4828"/>
      <ellipse cx="120" cy="115" rx="58" ry="15" fill="#DF9646"/>
      <circle cx="100" cy="112" r="24" fill="#6D2818"/>
      <circle cx="142" cy="116" r="24" fill="#612214"/>
      <circle cx="94" cy="104" r="7" fill="#9E472D" opacity="0.7"/>
      <circle cx="136" cy="107" r="7" fill="#9E472D" opacity="0.65"/>
      <circle cx="102" cy="94" r="2.6" fill="#52A34C"/>
      <circle cx="144" cy="98" r="2.6" fill="#52A34C"/>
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
      <path d="M72 128 L168 128 M76 146 L164 146" stroke="#475569" stroke-width="3"/>
    </g>
  `),

  // === Ember & Bun (Pizza, Burgers, Fries & Shakes) ===
  'margherita-pizza.svg': card('#FFF1F2', '#E11D48', `
    <g filter="url(#sh)">
      <circle cx="120" cy="126" r="82" fill="#D9944B"/>
      <circle cx="120" cy="126" r="69" fill="#D63229"/>
      <circle cx="120" cy="126" r="62" fill="#FDE08B"/>
      <path d="M120 44 L120 208 M38 126 L202 126 M62 68 L178 184 M178 68 L62 184" stroke="#E0A948" stroke-width="1.5" opacity="0.45"/>
      <circle cx="96" cy="96" r="14" fill="#FFFDF5"/>
      <circle cx="148" cy="100" r="13" fill="#FFFDF5"/>
      <circle cx="102" cy="154" r="14" fill="#FFFDF5"/>
      <circle cx="150" cy="148" r="12" fill="#FFFDF5"/>
      <circle cx="122" cy="122" r="13" fill="#FFFDF5"/>
      <ellipse cx="94" cy="94" rx="7" ry="4" fill="#1E8A4C" transform="rotate(-30 94 94)"/>
      <ellipse cx="149" cy="102" rx="7" ry="4" fill="#1E8A4C" transform="rotate(24 149 102)"/>
      <ellipse cx="121" cy="124" rx="7" ry="4" fill="#1E8A4C" transform="rotate(-12 121 124)"/>
      <ellipse cx="104" cy="155" rx="6" ry="3.5" fill="#1E8A4C" transform="rotate(35 104 155)"/>
      <circle cx="80" cy="132" r="4" fill="#B91C1C"/>
      <circle cx="164" cy="126" r="4" fill="#B91C1C"/>
    </g>
  `),
  'pepperoni-pizza.svg': card('#FEE2E2', '#DC2626', `
    <g filter="url(#sh)">
      <circle cx="120" cy="126" r="82" fill="#C97E36"/>
      <circle cx="120" cy="126" r="69" fill="#B91C1C"/>
      <circle cx="120" cy="126" r="63" fill="#FBBF24"/>
      <circle cx="94" cy="94" r="13" fill="#991B1B"/>
      <circle cx="146" cy="96" r="13" fill="#991B1B"/>
      <circle cx="120" cy="126" r="14" fill="#991B1B"/>
      <circle cx="84" cy="142" r="12" fill="#991B1B"/>
      <circle cx="152" cy="146" r="13" fill="#991B1B"/>
      <circle cx="118" cy="166" r="12" fill="#991B1B"/>
      <circle cx="122" cy="82" r="11" fill="#991B1B"/>
      <circle cx="91" cy="91" r="2.5" fill="#FCA5A5"/><circle cx="149" cy="98" r="2.5" fill="#FCA5A5"/>
      <circle cx="117" cy="123" r="2.5" fill="#FCA5A5"/><circle cx="86" cy="144" r="2" fill="#FCA5A5"/>
      <circle cx="154" cy="142" r="2" fill="#FCA5A5"/>
    </g>
  `),
  'bbq-chicken-pizza.svg': card('#FEF3C7', '#D97706', `
    <g filter="url(#sh)">
      <circle cx="120" cy="126" r="82" fill="#C27835"/>
      <circle cx="120" cy="126" r="69" fill="#7C2D12"/>
      <circle cx="120" cy="126" r="63" fill="#F5C451"/>
      <rect x="86" y="88" width="18" height="13" rx="4" fill="#9A3412" transform="rotate(-12 95 94)"/>
      <rect x="134" y="88" width="18" height="13" rx="4" fill="#9A3412" transform="rotate(16 143 94)"/>
      <rect x="108" y="122" width="20" height="13" rx="4" fill="#9A3412" transform="rotate(-8 118 128)"/>
      <rect x="80" y="138" width="17" height="12" rx="4" fill="#9A3412" transform="rotate(18 88 144)"/>
      <rect x="138" y="136" width="19" height="12" rx="4" fill="#9A3412" transform="rotate(-22 147 142)"/>
      <path d="M98 110 C110 100 120 112 132 104" stroke="#7E22CE" stroke-width="4" stroke-linecap="round" fill="none"/>
      <path d="M98 158 C114 148 128 162 144 152" stroke="#7E22CE" stroke-width="4" stroke-linecap="round" fill="none"/>
      <circle cx="126" cy="96" r="4" fill="#16A34A"/><circle cx="96" cy="126" r="4" fill="#16A34A"/><circle cx="148" cy="122" r="4" fill="#16A34A"/>
    </g>
  `),
  'smash-burger.svg': card('#FFF7ED', '#EA580C', `
    <g filter="url(#sh)">
      <ellipse cx="120" cy="186" rx="72" ry="12" fill="#4B2810" opacity="0.16"/>
      <rect x="58" y="152" width="124" height="28" rx="14" fill="#D98B3E"/>
      <rect x="52" y="132" width="136" height="22" rx="9" fill="#5B2A14"/>
      <polygon points="56,132 184,132 172,148 152,135 128,150 96,135 72,148" fill="#FACC15"/>
      <rect x="52" y="114" width="136" height="20" rx="8" fill="#4A2010"/>
      <polygon points="56,114 184,114 166,129 140,118 114,130 82,118" fill="#FDE047"/>
      <path d="M50 108 C72 96 92 118 120 104 C148 92 172 116 190 106 L186 116 L54 116 Z" fill="#22C55E"/>
      <rect x="64" y="96" width="112" height="12" rx="6" fill="#DC2626"/>
      <path d="M56 100 C56 54 184 54 184 100 Z" fill="#E39748"/>
      <ellipse cx="96" cy="72" rx="3" ry="1.8" fill="#FEF3C7"/><ellipse cx="124" cy="66" rx="3" ry="1.8" fill="#FEF3C7"/>
      <ellipse cx="148" cy="76" rx="3" ry="1.8" fill="#FEF3C7"/><ellipse cx="110" cy="82" rx="3" ry="1.8" fill="#FEF3C7"/>
      <ellipse cx="136" cy="84" rx="3" ry="1.8" fill="#FEF3C7"/>
    </g>
  `),
  'crispy-chicken-burger.svg': card('#FEF2F2', '#E11D48', `
    <g filter="url(#sh)">
      <rect x="58" y="152" width="124" height="28" rx="14" fill="#D98B3E"/>
      <rect x="48" y="116" width="144" height="36" rx="16" fill="#C96F1C"/>
      <path d="M56 124 Q88 110 118 124 T182 122" stroke="#F59E0B" stroke-width="5" fill="none" stroke-linecap="round"/>
      <rect x="60" y="106" width="120" height="12" rx="6" fill="#FDE68A"/>
      <path d="M52 102 C74 90 96 112 122 98 C148 86 168 110 188 100 L184 109 L56 109 Z" fill="#16A34A"/>
      <path d="M56 96 C56 52 184 52 184 96 Z" fill="#E7A154"/>
      <ellipse cx="98" cy="69" rx="3" ry="1.8" fill="#FFFBEB"/><ellipse cx="128" cy="65" rx="3" ry="1.8" fill="#FFFBEB"/>
      <ellipse cx="150" cy="76" rx="3" ry="1.8" fill="#FFFBEB"/>
    </g>
  `),
  'loaded-fries.svg': card('#FFFBEB', '#CA8A04', `
    <g filter="url(#sh)">
      <path d="M46 130 L64 184 L176 184 L194 130 Z" fill="#1E293B"/>
      <g fill="#FBBF24" stroke="#D97706" stroke-width="1.5">
        <rect x="68" y="84" width="14" height="62" rx="5" transform="rotate(-24 75 115)"/>
        <rect x="92" y="68" width="14" height="72" rx="5" transform="rotate(-8 99 104)"/>
        <rect x="116" y="64" width="14" height="76" rx="5" transform="rotate(6 123 102)"/>
        <rect x="142" y="72" width="14" height="70" rx="5" transform="rotate(18 149 107)"/>
        <rect x="160" y="90" width="14" height="58" rx="5" transform="rotate(28 167 119)"/>
      </g>
      <path d="M62 118 Q84 140 106 116 T154 118 T182 126 L180 138 L62 138 Z" fill="#FDE047"/>
      <circle cx="96" cy="112" r="5" fill="#15803D"/>
      <circle cx="126" cy="106" r="5" fill="#DC2626"/>
      <circle cx="150" cy="116" r="5" fill="#15803D"/>
    </g>
  `),
  'oreo-shake.svg': card('#F1F5F9', '#475569', `
    <g filter="url(#sh)">
      <path d="M84 68 L92 188 C93 196 147 196 148 188 L156 68 Z" fill="#E2E8F0" stroke="#CBD5E1" stroke-width="3"/>
      <path d="M89 88 L95 184 C96 190 144 190 145 184 L151 88 Z" fill="#64748B"/>
      <path d="M86 78 C86 48 154 48 154 78 C154 90 86 90 86 78 Z" fill="#FFFFFF"/>
      <circle cx="136" cy="60" r="18" fill="#1E293B"/>
      <circle cx="136" cy="60" r="11" fill="#334155"/>
      <circle cx="102" cy="70" r="3" fill="#0F172A"/><circle cx="118" cy="76" r="3" fill="#0F172A"/><circle cx="112" cy="62" r="2.5" fill="#0F172A"/>
      <line x1="106" y1="24" x2="118" y2="114" stroke="#E11D48" stroke-width="6" stroke-linecap="round"/>
    </g>
  `),
  'garlic-bread.svg': card('#FFF7ED', '#EA580C', `
    <g filter="url(#sh)">
      <g transform="rotate(-14 96 126)">
        <rect x="44" y="96" width="108" height="44" rx="18" fill="#E39B45"/>
        <rect x="52" y="102" width="92" height="30" rx="12" fill="#FDE047"/>
        <circle cx="78" cy="116" r="3" fill="#16A34A"/><circle cx="102" cy="112" r="3" fill="#16A34A"/><circle cx="122" cy="120" r="3" fill="#16A34A"/>
      </g>
      <g transform="rotate(14 142 146)">
        <rect x="86" y="122" width="110" height="46" rx="18" fill="#D98B36"/>
        <rect x="94" y="128" width="94" height="32" rx="12" fill="#FACC15"/>
        <circle cx="118" cy="142" r="3.5" fill="#16A34A"/><circle cx="144" cy="138" r="3" fill="#16A34A"/><circle cx="164" cy="146" r="3.5" fill="#16A34A"/>
      </g>
    </g>
  `),
  'brownie-sundae.svg': card('#F5ECE7', '#5C2D16', `
    <g filter="url(#sh)">
      <path d="M52 132 L68 184 L172 184 L188 132 Z" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>
      <rect x="68" y="114" width="104" height="36" rx="8" fill="#451A03"/>
      <circle cx="120" cy="96" r="34" fill="#FFFBEB"/>
      <path d="M90 92 Q104 114 120 96 T150 98" stroke="#3B1504" stroke-width="6" fill="none" stroke-linecap="round"/>
      <circle cx="120" cy="62" r="8" fill="#DC2626"/>
    </g>
  `),
  'iced-peach-tea.svg': card('#FFF1E6', '#F97316', `
    <g filter="url(#sh)">
      <path d="M84 62 L92 186 C93 194 147 194 148 186 L156 62 Z" fill="#FFF7ED" stroke="#FED7AA" stroke-width="3"/>
      <path d="M89 88 L95 182 C96 188 144 188 145 182 L151 88 Z" fill="#FB923C"/>
      <rect x="98" y="102" width="18" height="18" rx="4" fill="#FFFFFF" opacity="0.55" transform="rotate(14 107 111)"/>
      <rect x="122" y="116" width="18" height="18" rx="4" fill="#FFFFFF" opacity="0.5" transform="rotate(-10 131 125)"/>
      <ellipse cx="146" cy="70" rx="14" ry="8" fill="#16A34A" transform="rotate(-32 146 70)"/>
      <line x1="132" y1="26" x2="118" y2="148" stroke="#9A3412" stroke-width="5.5" stroke-linecap="round"/>
    </g>
  `),

  // === Nizam's Royal Biryani (Dum Biryani, Tandoor & Kebabs) ===
  'chicken-dum-biryani.svg': card('#FEF3C7', '#B45309', `
    <g filter="url(#sh)">
      <path d="M48 124 C48 190 192 190 192 124 Z" fill="#B45309"/>
      <path d="M48 124 L56 146 C94 158 146 158 184 146 L192 124 Z" fill="#92400E"/>
      <ellipse cx="120" cy="122" rx="72" ry="22" fill="#78350F"/>
      <path d="M60 120 C72 72 168 72 180 120 C162 138 78 138 60 120 Z" fill="#FDE68A"/>
      <path d="M78 110 C96 96 116 106 132 92" stroke="#D97706" stroke-width="7" stroke-linecap="round" fill="none"/>
      <path d="M108 120 C128 106 148 118 164 104" stroke="#B45309" stroke-width="6" stroke-linecap="round" fill="none"/>
      <ellipse cx="94" cy="106" rx="16" ry="10" fill="#9A3412" transform="rotate(-18 94 106)"/>
      <ellipse cx="144" cy="112" rx="13" ry="18" fill="#FFFFFF"/>
      <ellipse cx="144" cy="114" rx="7" ry="9" fill="#F59E0B"/>
      <ellipse cx="118" cy="86" rx="8" ry="4.5" fill="#16A34A" transform="rotate(-22 118 86)"/>
    </g>
    <path d="M102 64 C96 52 108 46 102 36" stroke="#B45309" stroke-width="4.5" stroke-linecap="round" fill="none" opacity="0.6"/>
    <path d="M128 60 C122 48 134 42 128 32" stroke="#B45309" stroke-width="4.5" stroke-linecap="round" fill="none" opacity="0.7"/>
  `),
  'mutton-dum-biryani.svg': card('#FFF7ED', '#92400E', `
    <g filter="url(#sh)">
      <path d="M46 122 C46 190 194 190 194 122 Z" fill="#A16207"/>
      <ellipse cx="120" cy="120" rx="74" ry="22" fill="#713F12"/>
      <path d="M58 118 C72 68 168 68 182 118 C164 136 76 136 58 118 Z" fill="#FCD34D"/>
      <path d="M76 108 C98 92 122 112 146 92" stroke="#B45309" stroke-width="7" stroke-linecap="round" fill="none"/>
      <rect x="82" y="100" width="24" height="18" rx="6" fill="#7C2D12" transform="rotate(-14 94 109)"/>
      <rect x="128" y="96" width="24" height="18" rx="6" fill="#7C2D12" transform="rotate(14 140 105)"/>
      <circle cx="116" cy="116" r="4" fill="#92400E"/><circle cx="152" cy="118" r="3.5" fill="#16A34A"/>
      <path d="M114 82 C122 72 132 78 128 88 Z" fill="#16A34A"/>
    </g>
  `),
  'family-biryani-bucket.svg': card('#FEF2F2', '#B91C1C', `
    <g filter="url(#sh)">
      <path d="M62 84 L74 188 L166 188 L178 84 Z" fill="#991B1B"/>
      <rect x="64" y="120" width="112" height="32" fill="#FDE68A" opacity="0.92"/>
      <text x="120" y="142" text-anchor="middle" font-size="18" font-weight="800" fill="#7F1D1D" font-family="sans-serif">BUCKET</text>
      <ellipse cx="120" cy="84" rx="58" ry="18" fill="#F59E0B"/>
      <path d="M72 82 C88 46 152 46 168 82 Z" fill="#FDE68A"/>
      <circle cx="106" cy="68" r="8" fill="#B45309"/>
      <ellipse cx="136" cy="68" rx="8" ry="10" fill="#FFFFFF"/>
      <circle cx="136" cy="68" r="4" fill="#F59E0B"/>
    </g>
  `),
  'tandoori-chicken.svg': card('#FFEFE8', '#C2410C', `
    <g filter="url(#sh)">
      <ellipse cx="120" cy="168" rx="82" ry="22" fill="#1F2937"/>
      <g transform="rotate(-18 100 128)">
        <ellipse cx="92" cy="118" rx="34" ry="22" fill="#DC2626"/>
        <rect x="116" y="114" width="38" height="11" rx="5" fill="#C2410C"/>
        <circle cx="154" cy="119" r="8" fill="#FFFDF5"/>
        <path d="M74 114 L96 108 M78 126 L102 120" stroke="#7F1D1D" stroke-width="3.5" stroke-linecap="round"/>
      </g>
      <g transform="rotate(14 142 138)">
        <ellipse cx="138" cy="138" rx="32" ry="20" fill="#EA580C"/>
        <path d="M122 134 L144 128 M124 146 L146 140" stroke="#7C2D12" stroke-width="3.5" stroke-linecap="round"/>
      </g>
      <circle cx="62" cy="162" r="14" fill="#FACC15"/>
      <circle cx="176" cy="162" r="12" fill="#22C55E"/>
    </g>
  `),
  'chicken-tikka-kebab.svg': card('#FFF1EC', '#EA580C', `
    <g filter="url(#sh)">
      <line x1="42" y1="176" x2="196" y2="66" stroke="#475569" stroke-width="6" stroke-linecap="round"/>
      <rect x="64" y="138" width="28" height="24" rx="8" fill="#DC2626" transform="rotate(-35 78 150)"/>
      <rect x="92" y="118" width="28" height="24" rx="8" fill="#EA580C" transform="rotate(-35 106 130)"/>
      <rect x="120" y="98" width="28" height="24" rx="8" fill="#DC2626" transform="rotate(-35 134 110)"/>
      <rect x="148" y="78" width="26" height="22" rx="8" fill="#9A3412" transform="rotate(-35 161 89)"/>
      <circle cx="72" cy="148" r="3" fill="#450A0A"/><circle cx="130" cy="108" r="3" fill="#450A0A"/>
      <circle cx="176" cy="166" r="16" fill="#22C55E"/><circle cx="176" cy="166" r="10" fill="#86EFAC"/>
    </g>
  `),
  'mutton-seekh-kebab.svg': card('#FBF2E6', '#92400E', `
    <g filter="url(#sh)">
      <ellipse cx="120" cy="164" rx="80" ry="20" fill="#FFFFFF"/>
      <g transform="rotate(-12 118 118)">
        <rect x="52" y="98" width="136" height="24" rx="12" fill="#7C2D12"/>
        <path d="M72 98 L72 122 M96 98 L96 122 M122 98 L122 122 M148 98 L148 122" stroke="#451A03" stroke-width="3"/>
      </g>
      <g transform="rotate(-12 122 146)">
        <rect x="56" y="128" width="132" height="24" rx="12" fill="#9A3412"/>
        <path d="M78 128 L78 152 M104 128 L104 152 M130 128 L130 152 M156 128 L156 152" stroke="#451A03" stroke-width="3"/>
      </g>
      <circle cx="64" cy="162" r="13" fill="#22C55E"/>
    </g>
  `),
  'garlic-naan.svg': card('#FFFBEB', '#B45309', `
    <g filter="url(#sh)">
      <path d="M62 152 C46 102 108 54 156 76 C198 96 184 166 134 176 C94 184 72 176 62 152 Z" fill="#FDE68A"/>
      <path d="M74 146 C64 108 110 72 148 88 C178 102 168 152 128 162 Z" fill="#FEF3C7"/>
      <ellipse cx="114" cy="108" rx="12" ry="7" fill="#B45309" opacity="0.55" transform="rotate(-22 114 108)"/>
      <ellipse cx="144" cy="134" rx="11" ry="6" fill="#92400E" opacity="0.5" transform="rotate(14 144 134)"/>
      <circle cx="102" cy="130" r="3.5" fill="#15803D"/><circle cx="128" cy="116" r="3.5" fill="#15803D"/>
      <circle cx="118" cy="144" r="3" fill="#15803D"/><circle cx="146" cy="112" r="3" fill="#15803D"/>
    </g>
  `),
  'double-ka-meetha.svg': card('#FFF7ED', '#D97706', `
    <g filter="url(#sh)">
      <ellipse cx="120" cy="168" rx="74" ry="18" fill="#E5E7EB"/>
      <polygon points="72,158 120,86 168,158" fill="#B45309"/>
      <polygon points="88,162 136,92 180,162" fill="#D97706"/>
      <path d="M72 136 Q120 112 170 138" stroke="#FFFBEB" stroke-width="14" stroke-linecap="round" fill="none"/>
      <circle cx="106" cy="128" r="3.5" fill="#16A34A"/><circle cx="136" cy="132" r="3.5" fill="#E11D48"/><circle cx="122" cy="118" r="3" fill="#16A34A"/>
    </g>
  `),
  'mint-mojito.svg': card('#ECFDF5', '#059669', `
    <g filter="url(#sh)">
      <path d="M84 58 L92 186 C93 194 147 194 148 186 L156 58 Z" fill="#F0FDF4" stroke="#A7F3D0" stroke-width="3"/>
      <path d="M88 86 L95 182 C96 188 144 188 145 182 L152 86 Z" fill="#34D399" opacity="0.68"/>
      <circle cx="108" cy="148" r="14" fill="#FACC15"/>
      <ellipse cx="118" cy="96" rx="14" ry="7" fill="#059669" transform="rotate(-24 118 96)"/>
      <ellipse cx="136" cy="112" rx="12" ry="6" fill="#047857" transform="rotate(28 136 112)"/>
      <line x1="138" y1="24" x2="120" y2="148" stroke="#065F46" stroke-width="5.5" stroke-linecap="round"/>
    </g>
  `),
};

for (const [file, svg] of Object.entries(items)) {
  fs.writeFileSync(path.join(OUT, file), svg, 'utf8');
}
console.log(`Generated ${Object.keys(items).length} dish illustrations in ${OUT}`);
