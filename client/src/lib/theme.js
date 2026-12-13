import { useTheme } from '../context/ThemeContext';

// Hex values that mirror the CSS variables in index.css.
// Use these where a CSS variable can't be used, such as Recharts props, SVG
// attributes and jsPDF. In components, use useChartColors() so charts follow the
// current theme; `colors` (light) stays the right choice for print/PDF output.
export const colors = {
  primary: '#2056C5', // blue: brand, primary actions, main data series
  primarySoft: '#C9DAF5',
  ink: '#171E2B',
  muted: '#575F6F',
  border: '#DDE2EA',
  grid: '#E9EDF3',
  surface: '#FFFFFF',
  success: '#3F6B52', // sage: in normal range
  warning: '#925C11', // amber: worth a closer look
  danger: '#B42318', // high risk, errors
};

// Dark theme mirrors. Lines and marks use the lighter "text" role of each color
// so they keep well over 3:1 against the dark card.
export const darkColors = {
  primary: '#6BAEFB', // blue accent (the --primary-text role in dark mode)
  primarySoft: '#1E3356',
  ink: '#EDEDEE',
  muted: '#A1A1AA',
  border: '#2C2C30',
  grid: '#232326',
  surface: '#18181B',
  success: '#66CC8F',
  warning: '#ECB451',
  danger: '#EC7979',
};

// Ordered palette for charts with several series. Use in this order.
export const chartSeries = ['#2056C5', '#3F6B52', '#9A6212', '#7A5FA8', '#4A8FA8'];
export const darkChartSeries = ['#6BAEFB', '#66CC8F', '#ECB451', '#4FC3C9', '#B7A2E0'];

// Map an assessment risk level to a theme color. Pass a palette to follow the theme.
export const riskColor = (level, palette = colors) =>
  level === 'pcos_positive' ? palette.danger : level === 'at_risk' ? palette.warning : palette.success;

// Colors for charts and SVGs that follow the current theme.
// Returns the palette plus { series, riskColor(level), isDark }.
export function useChartColors() {
  // resolvedTheme accounts for public pages, which are always light.
  const { resolvedTheme } = useTheme() || {};
  const isDark = resolvedTheme === 'dark';
  const palette = isDark ? darkColors : colors;
  return {
    ...palette,
    series: isDark ? darkChartSeries : chartSeries,
    riskColor: (level) => riskColor(level, palette),
    isDark,
  };
}
