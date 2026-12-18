/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        discord: {
          rail: '#1e1f22',
          sidebar: '#2b2d31',
          main: '#313338',
          input: '#383a40',
          hover: '#35373c',
          active: '#404249',
          panel: '#232428',
          blurple: '#5865f2',
          blurpleHover: '#4752c4',
          green: '#23a559',
          red: '#f23f42',
          yellow: '#f0b232',
          text: '#dbdee1',
          muted: '#949ba4'
        }
      }
    }
  },
  plugins: []
};
