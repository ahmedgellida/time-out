// Police de la charte Time-out : DM Sans Regular (400) et Bold (700), intégrée à l'application
// (hors ligne, sans service externe). Licence SIL Open Font License 1.1 : src/assets/fonts/OFL.txt.
import regular from './assets/fonts/DMSans_400Regular.ttf?url';
import bold from './assets/fonts/DMSans_700Bold.ttf?url';

const face = (weight, src) => `@font-face{font-family:'DM Sans';font-style:normal;font-display:swap;font-weight:${weight};src:url(${src}) format('truetype');}`;

const style = document.createElement('style');
style.id = 'stepstime-fonts';
// 400 sert aussi pour 300-500, 700 pour 600-900 (le navigateur prend la graisse la plus proche).
style.textContent = face(400, regular) + face(700, bold);
document.head.appendChild(style);
