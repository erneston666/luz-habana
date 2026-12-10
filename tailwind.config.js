module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        app: 'var(--bg-app)',
        sidebar: 'var(--bg-sidebar)',
        surface: 'var(--surface)',
        subtle: 'var(--surface-subtle)',
        ink: 'var(--text)',
        secondary: 'var(--text-secondary)',
        muted: 'var(--text-muted)',
        border: 'var(--border)',
        ring: 'var(--border-strong)',
        primary: 'var(--primary)',
        'primary-soft': 'var(--primary-soft)',
        link: 'var(--link)',
      },
      fontFamily: {
        sans: ['Jakarta', 'system-ui'],
      },
      borderRadius: { sm: '8px', md: '12px', lg: '16px', xl: '20px' },
      boxShadow: {
        card: '0 0 0 1px rgba(22,27,48,.09), 0 1px 2px rgba(22,27,48,.03)',
        float: '0 8px 24px rgba(15,23,42,.08)',
      },
    },
  },
};
