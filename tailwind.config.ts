import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // 现代化暗黑主题 - 紫蓝渐变风格
        primary: {
          DEFAULT: '#8B5CF6', // 紫色
          hover: '#7C3AED',
          active: '#6D28D9',
          light: '#A78BFA',
        },
        secondary: {
          DEFAULT: '#EC4899', // 粉色
          hover: '#DB2777',
          light: '#F472B6',
        },
        accent: {
          DEFAULT: '#06B6D4', // 青色
          hover: '#0891B2',
          light: '#22D3EE',
        },
        success: '#10B981',
        warning: '#F59E0B',
        error: '#EF4444',
        text: {
          primary: '#F9FAFB',
          secondary: '#E5E7EB',
          tertiary: '#9CA3AF',
        },
        bg: {
          primary: '#0F0F1A', // 深色背景
          secondary: '#18181F', // 次级背景
          tertiary: '#1F1F2E', // 卡片背景
          card: '#1C1C2E', // 卡片背景
        },
        border: {
          DEFAULT: 'rgba(139, 92, 246, 0.2)',
          light: 'rgba(139, 92, 246, 0.3)',
        },
      },
      backgroundImage: {
        'gradient-brand': 'linear-gradient(135deg, #8B5CF6 0%, #EC4899 50%, #F59E0B 100%)',
        'gradient-purple': 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
        'gradient-blue': 'linear-gradient(135deg, #667eea 0%, #06B6D4 100%)',
        'gradient-dark': 'linear-gradient(to bottom, #0F0F1A 0%, #18181F 100%)',
        'gradient-radial': 'radial-gradient(ellipse at top right, rgba(139, 92, 246, 0.15) 0%, transparent 50%), radial-gradient(ellipse at bottom left, rgba(236, 72, 153, 0.1) 0%, transparent 50%)',
      },
      boxShadow: {
        'glow': '0 0 40px rgba(139, 92, 246, 0.3)',
        'glow-lg': '0 0 60px rgba(139, 92, 246, 0.4)',
        'card': '0 4px 24px rgba(0, 0, 0, 0.4)',
        'card-hover': '0 8px 32px rgba(139, 92, 246, 0.2)',
        'glass': '0 8px 32px 0 rgba(0, 0, 0, 0.37)',
        'glass-light': '0 8px 32px 0 rgba(31, 38, 135, 0.15)',
      },
      backdropBlur: {
        xs: '2px',
      },
    },
  },
  plugins: [],
}
export default config
