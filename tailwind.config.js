/** @type {import('tailwindcss').Config} */
// Charte graphique Time-out v2 (Time-out-Charte.pdf, voir CHARTE.md) : blanc et mauve.
// Mauve #7942BC (logo, boutons), Prune #301C45 (titres, texte), Brume #F6F0FC (cartes), Lilas #DEC8F7 (repères),
// texte secondaire #6B567E, filets #E9DDF5 ; police DM Sans (400 et 700).
// « indigo » et « zinc » sont redéfinis : toute l'application suit la charte sans renommer les classes.
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Primaire : 600 = #5B4CE6 (boutons, élément actif), 700 = #4839C8 (survol), 50 = #F1EFFD (fond doux).
        indigo: {
          50: '#F6F0FC', // Brume : fond doux, cartes
          100: '#EEE3FA',
          200: '#DEC8F7', // Lilas : repères et tracés
          300: '#C6A5EE',
          400: '#A97DE0',
          500: '#8F5ACF',
          600: '#7942BC', // Mauve : logo, boutons, élément actif
          700: '#65359F', // survol
          800: '#512A81',
          900: '#3F2164',
          950: '#301C45', // Prune
        },
        // Neutres froids : 50 = fond clair #F8F9FC, 900 = surface sombre #111827, 950 = fond sombre #0F1117.
        zinc: {
          50: '#FAF7FD',
          100: '#F4EEFA',
          200: '#E9DDF5', // filets de séparation
          300: '#D5C6E5',
          400: '#A391B6',
          500: '#6B567E', // texte secondaire
          600: '#55426A',
          700: '#3F2E54',
          800: '#2E1F40',
          900: '#301C45', // Prune : texte (clair) ; surfaces (sombre)
          950: '#1D1129',
        },
        primary: { DEFAULT: '#7942BC', dark: '#65359F', soft: '#F6F0FC' },
        brume: '#F6F0FC',
        lilas: '#DEC8F7',
        mauve: '#7942BC',
        prune: '#301C45',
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
