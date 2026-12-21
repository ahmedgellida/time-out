/** @type {import('tailwindcss').Config} */
// Couleurs de base (charte v1) : primaire #5B4CE6, gris froids. Police DM Sans et logo de la charte Time-out v2.
// « indigo » et « zinc » sont redéfinis : toute l'application suit la charte sans renommer les classes.
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Primaire : 600 = #5B4CE6 (boutons, élément actif), 700 = #4839C8 (survol), 50 = #F1EFFD (fond doux).
        indigo: {
          50: '#F1EFFD',
          100: '#E4E0FC',
          200: '#CBC4F8',
          300: '#AA9FF3',
          400: '#8A7DEE',
          500: '#6F61EA',
          600: '#5B4CE6',
          700: '#4839C8',
          800: '#3A2FA1',
          900: '#2F287F',
          950: '#1C184D',
        },
        // Neutres froids : 50 = fond clair #F8F9FC, 900 = surface sombre #111827, 950 = fond sombre #0F1117.
        zinc: {
          50: '#F8F9FC',
          100: '#F1F3F8',
          200: '#E3E6EE',
          300: '#CDD2DD',
          400: '#9CA3B2',
          500: '#6B7280',
          600: '#4B5563',
          700: '#374151',
          800: '#1F2937',
          900: '#111827',
          950: '#0F1117',
        },
        primary: { DEFAULT: '#5B4CE6', dark: '#4839C8', soft: '#F1EFFD' },
        success: '#10B981',
        warning: '#F59E0B',
        info: '#3B82F6',
      },
      borderRadius: {
        lg: '12px', // boutons, champs, éléments
        xl: '19px', // cartes (charte : 19 px)
        '2xl': '22px', // grandes cartes
      },
      fontFamily: {
        sans: ['DM Sans', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['DM Sans', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
